use glam::{Quat, Vec3};
use wasm_bindgen::prelude::*;
mod intersection;
mod prism;
mod scene;
mod sources;
use sources::Sources;
mod spectral;
mod tracing;
use scene::{Quad, Ray, Room};
const LEGACY: usize = 4096;
const CAP: usize = 2000 * spectral::BUDGET;
const STRIDE: usize = 10;
#[wasm_bindgen]
pub fn contract_version() -> u32 {
    9
}
#[wasm_bindgen]
pub fn vector_probe() -> f32 {
    Vec3::new(3., 4., 0.).length()
}
struct Object {
    origin: Vec3,
    rotation: Quat,
    rgb: [f32; 3],
}
// Scale before normalizing to avoid overflow and underflow in the squared norm.
fn scaled<const N: usize>(mut v: [f32; N]) -> Result<[f32; N], String> {
    let m = v.iter().fold(0f32, |m, x| m.max(x.abs()));
    if m == 0. || v.iter().any(|x| !x.is_finite()) {
        return Err("Expected a finite, nonzero vector".into());
    }
    for x in &mut v {
        *x /= m;
    }
    Ok(v)
}
#[wasm_bindgen]
pub struct Engine {
    prisms: Vec<prism::Prism>,
    work: spectral::Work,
    room: Room,
    mirrors: Vec<Quad>,
    source: Vec3,
    stats: tracing::Stats,
    objects: Vec<Object>,
    direction: Option<Vec3>,
    data: Box<[f32]>,
    active: usize,
    hits: Box<[f32]>,
    solar_mode: bool,
    manual_count: usize,
}
#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Engine {
        Engine {
            objects: vec![],
            prisms: Vec::new(),
            work: spectral::Work::new(),
            direction: None,
            room: Room::new(&[-3., -2., -0.1, 3., 2., 4.]).unwrap(),
            source: Vec3::Z * 2.,
            mirrors: vec![],
            stats: Default::default(),
            data: vec![0.; CAP * STRIDE].into_boxed_slice(),
            active: 0,
            hits: vec![0.; CAP * STRIDE].into_boxed_slice(),
            solar_mode: false,
            manual_count: 0,
        }
    }
    /// [opening width, opening height, rail width, depth], metres. Empty disables.
    pub fn set_frame(&mut self, a: &[f32]) -> Result<(), String> {
        self.room.frame = if a.is_empty() {
            None
        } else {
            Some(scene::Frame::new(a, &self.room)?)
        };
        Ok(())
    }
    pub fn set_room(&mut self, bounds: &[f32]) -> Result<(), String> {
        let mut room = Room::new(bounds)?;
        if self.room.frame.is_some_and(|f| !f.fits(&room)) {
            return Err("Room excludes frame".into());
        }
        room.frame = self.room.frame;
        if self.mirrors.iter().flat_map(|m| &m.triangles).any(|t| {
            ![t.a, t.a + t.u, t.a + t.v]
                .into_iter()
                .all(|p| room.contains(p))
        }) {
            return Err("Room excludes mirror".into());
        }
        self.validate_edit(&room, &self.mirrors, &self.prisms, self.source)?;
        self.room = room;
        Ok(())
    }
    pub fn set_source(&mut self, x: f32, y: f32, z: f32) -> Result<(), String> {
        let p = Vec3::new(x, y, z);
        if !p.is_finite() {
            return Err("Expected finite source".into());
        }
        self.validate_edit(&self.room, &self.mirrors, &self.prisms, p)?;
        self.source = p;
        Ok(())
    }
    pub fn set_mirrors(&mut self, input: &[f32]) -> Result<(), String> {
        let mirrors = self.room.mirrors(input)?;
        self.validate_edit(&self.room, &mirrors, &self.prisms, self.source)?;
        self.mirrors = mirrors;
        Ok(())
    }
    pub fn set_prisms(&mut self, input: &[f32]) -> Result<(), String> {
        // A single legacy record can omit the profile. Arrays always have stride 12.
        let stride = if input.len() == 11 { 11 } else { 12 };
        if input.len() % stride != 0 || input.len() / stride > 16 {
            return Err("Expected up to 16 prism records".into());
        }
        let mut next = input
            .chunks_exact(stride)
            .map(prism::Prism::new)
            .collect::<Result<Vec<_>, _>>()?;
        next.sort_by_key(|p| p.id);
        for (i, g) in next.iter().enumerate() {
            if next[..i].iter().any(|p| p.id == g.id || !p.separated(g)) {
                return Err("Prisms overlap, touch or share ID".into());
            }
        }
        self.validate_edit(&self.room, &self.mirrors, &next, self.source)?;
        self.prisms = next;
        Ok(())
    }
    /// Only affects edit-time manual lattice constraints, never trace validation.
    pub fn set_solar_mode(&mut self, enabled: bool) {
        self.solar_mode = enabled;
    }
    pub fn trace(&mut self, sources: f64, max_bounces: f64) -> Result<(), String> {
        let (n, b) = counts(sources, max_bounces)?;
        self.publish(self.manual(self.source, n), b)?;
        self.manual_count = n;
        Ok(())
    }
    /// Lens centre XYZ, signed X axis, clear diameter, focal length, LED gap and emitting diameter, in metres.
    pub fn trace_led(&mut self, input: &[f32], count: f64, limit: f64) -> Result<(), String> {
        let (n, b) = counts(count, limit)?;
        self.publish(Sources::led(input, n)?, b)
    }
    pub fn trace_aimed(
        &mut self,
        input: &[f32],
        directions: &[f32],
        count: f64,
        limit: f64,
    ) -> Result<(), String> {
        let (n, b) = counts(count, limit)?;
        self.publish(Sources::aimed(input, directions, n)?, b)
    }
    /// Aimed LEDs with an approximate 31-band white LED spectrum at first glass.
    /// At most 400 shared launches, rounded down to a whole number per lamp.
    pub fn trace_fine(
        &mut self,
        input: &[f32],
        directions: &[f32],
        count: f64,
        limit: f64,
    ) -> Result<(), String> {
        let (n, b) = counts(count, limit)?;
        if n > spectral::FINE_MAX {
            return Err("Fine LED mode supports at most 400 launches".into());
        }
        self.publish_with_spectrum(
            Sources::aimed(input, directions, n)?,
            b,
            Some(&spectral::white_led()),
        )
    }
    pub fn trace_solar(
        &mut self,
        window: &[f32],
        dx: f64,
        dy: f64,
        dz: f64,
        count: f64,
        limit: f64,
    ) -> Result<(), String> {
        let (n, b) = counts(count, limit)?;
        let sources = Sources::solar(
            &self.room,
            &self.mirrors,
            &self.prisms,
            window,
            glam::DVec3::new(dx, dy, dz),
            n,
        )?;
        self.publish(sources, b)
    }
    pub fn energy(&self) -> Vec<f64> {
        let mut out = Vec::with_capacity(7);
        out.push(self.stats.emitted);
        out.extend(self.stats.faces);
        out
    }
    pub fn hit_ptr_bytes(&self) -> usize {
        self.hits.as_ptr() as usize
    }
    pub fn hit_active_floats(&self) -> usize {
        self.stats.walls * STRIDE
    }
    pub fn hit_capacity(&self) -> usize {
        CAP
    }
    pub fn diagnostics(&self) -> Vec<f64> {
        let l = &self.stats.light;
        let mut out = Vec::with_capacity(27);
        out.extend([
            l.wall,
            l.back,
            l.absorption,
            l.cutoff,
            l.depth,
            l.budget,
            l.edge,
            l.entries as f64,
            l.exits as f64,
            l.tir as f64,
            l.dropped as f64,
            l.edges as f64,
            l.max_error,
        ]);
        out.extend(l.bands.iter().flatten());
        out
    }
    pub fn sources(&self) -> usize {
        self.stats.sources
    }
    pub fn segments(&self) -> usize {
        self.stats.segments
    }
    pub fn reflections(&self) -> usize {
        self.stats.reflections
    }
    pub fn walls(&self) -> usize {
        self.stats.walls
    }
    pub fn backs(&self) -> usize {
        self.stats.backs
    }
    pub fn cutoffs(&self) -> usize {
        self.stats.cutoffs
    }
    pub fn limits(&self) -> usize {
        self.stats.limits
    }
    pub fn set_objects(&mut self, input: &[f32]) -> Result<(), String> {
        if input.len() % 8 != 0 || input.iter().any(|x| !x.is_finite()) {
            return Err("Expected finite 8-float records".into());
        }
        let mut objects = Vec::new();
        for a in input.chunks_exact(8) {
            let rgb = match a[0] {
                1. => [1., 0., 0.],
                2. => [0., 0.65, 1.],
                _ => return Err("Unknown type".into()),
            };
            objects.push(Object {
                origin: Vec3::new(a[1], a[2], a[3]),
                rotation: Quat::from_array(scaled([a[4], a[5], a[6], a[7]])?).normalize(),
                rgb,
            });
        }
        self.objects = objects;
        Ok(())
    }
    pub fn set_direction(&mut self, x: f32, y: f32, z: f32) -> Result<(), String> {
        self.direction = Some(Vec3::from_array(scaled([x, y, z])?).normalize());
        Ok(())
    }
    pub fn generate(&mut self, count: f64) -> Result<(), String> {
        if !(0.0..=LEGACY as f64).contains(&count) || count.fract() != 0. {
            return Err("Invalid segment count".into());
        }
        let count = count as usize;
        let n = self.objects.len();
        if n == 0 && count != 0 {
            return Err("Missing object".into());
        }
        for (i, o) in self.objects.iter().take(count).enumerate() {
            let total = (count - 1 - i) / n + 1;
            let side = (total as f32).sqrt().ceil() as usize;
            let coord = |k: usize| {
                if side == 1 {
                    0.
                } else {
                    k as f32 / (side - 1) as f32 - 0.5
                }
            };
            for j in 0..total {
                let a = o.origin + o.rotation * Vec3::new(coord(j % side), coord(j / side), 0.);
                let b = a + self.direction.unwrap_or(Vec3::Z) * 2.;
                let [r, g, blue] = o.rgb;
                let k = (i + j * n) * STRIDE;
                self.data[k..k + STRIDE]
                    .copy_from_slice(&[a.x, a.y, a.z, b.x, b.y, b.z, r, g, blue, 0.5]);
            }
        }
        self.stats = Default::default();
        self.active = count * STRIDE;
        Ok(())
    }
    pub fn ptr_bytes(&self) -> usize {
        self.data.as_ptr() as usize
    }
    pub fn active_floats(&self) -> usize {
        self.active
    }
    pub fn capacity(&self) -> usize {
        CAP
    }
}
fn counts(n: f64, b: f64) -> Result<(usize, usize), String> {
    if !(0.0..=2000.).contains(&n)
        || n.fract() != 0.
        || !(0.0..=16.).contains(&b)
        || b.fract() != 0.
    {
        return Err("Invalid source or bounce count".into());
    }
    Ok((n as usize, b as usize))
}
impl Engine {
    fn manual(&self, p: Vec3, n: usize) -> Sources {
        Sources::manual(
            Ray {
                origin: p.as_dvec3(),
                direction: self.direction.unwrap_or(Vec3::NEG_Z).as_dvec3().normalize(),
                rgb: [1.; 3],
                intensity: 1.,
            },
            n,
        )
    }
    fn validate_edit(
        &self,
        room: &Room,
        mirrors: &[Quad],
        prisms: &[prism::Prism],
        source: Vec3,
    ) -> Result<(), String> {
        for g in prisms {
            g.validate(room, mirrors)?;
        }
        if !self.solar_mode {
            // As in v3, edits without glass constrain the centre, not the grid.
            let n = if !prisms.is_empty() {
                self.manual_count
            } else {
                0
            };
            self.manual(source, n).validate(room, prisms)?;
        }
        Ok(())
    }
    fn publish(&mut self, sources: Sources, limit: usize) -> Result<(), String> {
        self.publish_with_spectrum(sources, limit, None)
    }
    fn publish_with_spectrum(
        &mut self,
        sources: Sources,
        limit: usize,
        fine: Option<&[f64; spectral::FINE_BANDS]>,
    ) -> Result<(), String> {
        sources.validate(&self.room, &self.prisms)?;
        let (room, mirrors, prisms, work) =
            (&self.room, &self.mirrors, &self.prisms, &mut self.work);
        let mut run = |output| {
            if !prisms.is_empty() {
                spectral::Scene {
                    room,
                    mirrors,
                    prisms,
                    limit,
                    fine,
                    budget: if fine.is_some() {
                        spectral::FINE_BUDGET
                    } else {
                        spectral::BUDGET
                    },
                }
                .run(work, sources, output)
            } else {
                tracing::run(room, mirrors, sources, limit, output)
            }
        };
        // Replay only after the identical, immutable trace has validated both ranges.
        let weight = sources.weight;
        let stats = run(tracing::Output {
            buffers: None,
            weight,
        })?;
        if stats.walls > stats.segments
            || stats.segments > self.data.len() / STRIDE
            || stats.walls > self.hits.len() / STRIDE
        {
            return Err("Capacity exceeded".into());
        }
        let published = run(tracing::Output {
            buffers: Some((&mut self.data, &mut self.hits)),
            weight,
        })?;
        debug_assert_eq!(stats, published);
        self.active = stats.segments * STRIDE;
        self.stats = stats;
        Ok(())
    }
}
#[cfg(test)]
mod solar_tests;
#[cfg(test)]
mod tests {
    use super::*;
    const OBJ: [f32; 8] = [1., 0., 0., 0., 0., 0., 0., 1.];
    #[test]
    fn reference() {
        let mut e = Engine::new();
        e.set_objects(&OBJ).unwrap();
        e.set_direction(0., 0., -2.).unwrap();
        e.generate(1.).unwrap();
        assert_eq!(&e.data[..10], &[0., 0., 0., 0., 0., -2., 1., 0., 0., 0.5]);
    }
    #[test]
    fn validation() {
        let mut e = Engine::new();
        for x in [0., f32::NAN, f32::INFINITY] {
            assert!(e.set_direction(x, 0., 0.).is_err());
            let mut a = OBJ;
            a[7] = x;
            assert!(e.set_objects(&a).is_err());
        }
        assert!(e.set_objects(&OBJ[..7]).is_err());
        assert!(e.generate(1.).is_err());
        e.set_objects(&OBJ).unwrap();
        e.generate(4096.).unwrap();
        let old = e.data.clone();
        for n in [4097., -1., 0.5, f64::NAN] {
            assert!(e.generate(n).is_err());
            assert_eq!(e.active, LEGACY * 10);
            assert_eq!(old, e.data);
        }
    }
    #[test]
    fn transform_and_reuse() {
        let mut e = Engine::new();
        let ptr = e.ptr_bytes();
        e.set_objects(&[2., 1., 2., 3., 0., 0., 2., 0.]).unwrap();
        for n in [0, 2000, 1, 0, 4] {
            e.generate(n as f64).unwrap();
            assert_eq!(e.active, n * 10);
            assert_eq!(ptr, e.ptr_bytes());
        }
        assert_eq!(
            &e.data[..10],
            &[1.5, 2.5, 3., 1.5, 2.5, 5., 0., 0.65, 1., 0.5]
        );
    }
}

#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod glass_tests;

use glam::{Quat, Vec3};
use wasm_bindgen::prelude::*;
mod intersection;
mod prism;
mod scene;
mod spectral;
mod tracing;
use scene::{Quad, Ray, Room};
const LEGACY: usize = 4096;
const CAP: usize = 2000 * spectral::BUDGET;
const STRIDE: usize = 10;
#[wasm_bindgen]
pub fn contract_version() -> u32 {
    3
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
    prism: Option<prism::Prism>,
    work: spectral::Work,
    room: Room,
    mirrors: Vec<Quad>,
    source: Vec3,
    stats: tracing::Stats,
    objects: Vec<Object>,
    direction: Option<Vec3>,
    data: Box<[f32]>,
    active: usize,
}
#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Engine {
        Engine {
            objects: vec![],
            prism: None,
            work: spectral::Work::new(),
            direction: None,
            room: Room::new(&[-3., -2., -0.1, 3., 2., 4.]).unwrap(),
            source: Vec3::Z * 2.,
            mirrors: vec![],
            stats: Default::default(),
            data: vec![0.; CAP * STRIDE].into_boxed_slice(),
            active: 0,
        }
    }
    pub fn set_room(&mut self, bounds: &[f32]) -> Result<(), String> {
        let room = Room::new(bounds)?;
        if !room.contains(self.source.as_dvec3())
            || self.mirrors.iter().flat_map(|m| &m.triangles).any(|t| {
                ![t.a, t.a + t.u, t.a + t.v]
                    .into_iter()
                    .all(|p| room.contains(p))
            })
        {
            return Err("Room excludes source or mirror".into());
        }
        if let Some(p) = &self.prism {
            p.validate(&room, &self.mirrors, self.source.as_dvec3(), self.sources())?;
        }
        self.room = room;
        Ok(())
    }
    pub fn set_source(&mut self, x: f32, y: f32, z: f32) -> Result<(), String> {
        let p = Vec3::new(x, y, z);
        if !self.room.contains(p.as_dvec3()) {
            return Err("Source must be inside room".into());
        }
        if let Some(g) = &self.prism {
            g.validate(&self.room, &self.mirrors, p.as_dvec3(), self.sources())?;
        }
        self.source = p;
        Ok(())
    }
    pub fn set_mirrors(&mut self, input: &[f32]) -> Result<(), String> {
        let mirrors = self.room.mirrors(input)?;
        if let Some(p) = &self.prism {
            p.validate(&self.room, &mirrors, self.source.as_dvec3(), self.sources())?;
        }
        self.mirrors = mirrors;
        Ok(())
    }
    pub fn set_prisms(&mut self, input: &[f32]) -> Result<(), String> {
        self.prism = if input.is_empty() {
            None
        } else {
            let p = prism::Prism::new(input)?;
            p.validate(
                &self.room,
                &self.mirrors,
                self.source.as_dvec3(),
                self.sources(),
            )?;
            Some(p)
        };
        Ok(())
    }
    pub fn trace(&mut self, sources: f64, max_bounces: f64) -> Result<(), String> {
        if !(0.0..=2000.).contains(&sources)
            || sources.fract() != 0.
            || !(0.0..=16.).contains(&max_bounces)
            || max_bounces.fract() != 0.
        {
            return Err("Invalid source or bounce count".into());
        }
        let (n, b) = (sources as usize, max_bounces as usize);
        if n.checked_mul(if self.prism.is_some() {
            spectral::BUDGET
        } else {
            b + 1
        })
        .is_none_or(|k| k > CAP)
        {
            return Err("Capacity exceeded".into());
        }
        let ray = Ray {
            origin: self.source.as_dvec3(),
            direction: self.direction.unwrap_or(Vec3::NEG_Z).as_dvec3().normalize(),
            rgb: [1.; 3],
            intensity: 1.,
        };
        // Preflight the identical immutable scene so late geometry errors cannot partially publish.
        let stats = if let Some(prism) = &self.prism {
            prism.validate(&self.room, &self.mirrors, ray.origin, n)?;
            let scene = spectral::Scene {
                room: &self.room,
                mirrors: &self.mirrors,
                prism,
                limit: b,
                budget: spectral::BUDGET,
            };
            scene.run(&mut self.work, ray, n, |_, _| {})?;
            scene.run(&mut self.work, ray, n, |i, record| {
                self.data[i * STRIDE..(i + 1) * STRIDE].copy_from_slice(&record)
            })?
        } else {
            tracing::run(&self.room, &self.mirrors, ray, n, b, |_, _| {})?;
            tracing::run(&self.room, &self.mirrors, ray, n, b, |i, record| {
                self.data[i * STRIDE..(i + 1) * STRIDE].copy_from_slice(&record)
            })?
        };
        self.active = stats.segments * STRIDE;
        self.stats = stats;
        Ok(())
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

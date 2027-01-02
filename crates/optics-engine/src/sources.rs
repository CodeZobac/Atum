use crate::{prism::Prism, scene::*, tracing::offset};
use glam::DVec3 as V;

// The entire interval from the window to launch plus one intersection
// tolerance must be free of surfaces, even between sample centres.
const LAUNCH: f64 = 2e-5;
const CLEAR: f64 = 4e-5;

#[derive(Clone, Copy)]
struct Grid {
    width: f64,
    height: f64,
    rows: usize,
}
#[derive(Clone, Copy)]
struct Convex {
    rotation: glam::DQuat,
    radius: f64,
    curvature: f64,
    emitter_radius: f64,
    gap: f64,
}
impl Convex {
    fn sample(self, ray: &mut Ray, i: usize, count: usize) {
        // Equal-area disk and independent low-discrepancy emitter samples in YZ.
        let disk = |r: f64, turns: f64| {
            let (sin, cos) = (std::f64::consts::TAU * turns).sin_cos();
            V::new(0., cos * r, sin * r)
        };
        let j = i as f64;
        let aperture = if count == 1 {
            V::ZERO
        } else {
            disk(
                self.radius * ((j + 0.5) / count as f64).sqrt(),
                j * 0.381966011250105,
            )
        };
        let emitter = disk(
            self.emitter_radius * (j * 0.754877666).fract().sqrt(),
            j * 0.569840291,
        );
        let aperture = self.rotation * aperture;
        let emitter = self.rotation * emitter;
        ray.origin += aperture;
        // Thin positive lens: slope_out=(aperture-emitter)/gap - aperture/f.
        ray.direction =
            (ray.direction + aperture * self.curvature - emitter / self.gap).normalize();
    }
}
#[derive(Clone, Copy)]
pub struct Sources {
    ray: Ray,
    grid: Option<Grid>,
    lamps: [Option<(Ray, Convex)>; 8],
    modules: usize,
    pub count: usize,
    pub weight: f64,
}
impl Sources {
    pub fn manual(ray: Ray, count: usize) -> Self {
        Self {
            ray,
            grid: None,
            lamps: [None; 8],
            modules: 0,
            count,
            weight: 1.,
        }
    }
    pub fn led(input: &[f32], count: usize) -> Result<Self, String> {
        if input.is_empty() || input.len() % 8 != 0 || input.len() > 64 {
            return Err("Expected one to eight LED modules".into());
        }
        let modules = input.len() / 8;
        if count > 0 && count < modules {
            return Err("Use at least one ray per LED".into());
        }
        let mut lamps = [None; 8];
        for (i, input) in input.chunks_exact(8).enumerate() {
            lamps[i] = Some(Self::lamp(input)?);
        }
        // Equal power per module, never exceed the shared ray budget.
        let per = count / modules;
        Ok(Self {
            ray: lamps[0].unwrap().0,
            grid: None,
            lamps,
            modules,
            count: per * modules,
            weight: if per == 0 { 0. } else { 1. / per as f64 },
        })
    }
    pub fn aimed(input: &[f32], directions: &[f32], count: usize) -> Result<Self, String> {
        let mut src = Self::led(input, count)?;
        if directions.len() != 3 * src.modules {
            return Err("One direction per LED required".into());
        }
        for (lamp, xyz) in src
            .lamps
            .iter_mut()
            .flatten()
            .zip(directions.chunks_exact(3))
        {
            let (ray, lens) = lamp;
            let d = V::new(xyz[0] as f64, xyz[1] as f64, xyz[2] as f64)
                .try_normalize()
                .ok_or("Invalid LED direction")?;
            // Rotate the entire aperture and emitter, not just the central ray.
            lens.rotation = glam::DQuat::from_rotation_arc(ray.direction, d);
            ray.direction = d;
        }
        Ok(src)
    }
    fn lamp(input: &[f32]) -> Result<(Ray, Convex), String> {
        let &[x, y, z, axis, diameter, focal, gap, emitter] = input else {
            return Err("Expected 8 LED parameters".into());
        };
        if !input.iter().all(|x| x.is_finite())
            || !matches!(axis, -1. | 1.)
            || diameter <= 0.
            || focal <= 0.
            || gap <= 0.
            || emitter < 0.
            || emitter > diameter
            || diameter > focal.min(gap)
        {
            return Err("Invalid convex LED optics".into());
        }
        let ray = Ray {
            origin: V::new(x.into(), y.into(), z.into()),
            direction: V::X * f64::from(axis),
            rgb: [1.; 3],
            intensity: 1.,
        };
        let lens = Convex {
            rotation: glam::DQuat::IDENTITY,
            radius: f64::from(diameter) / 2.,
            curvature: 1. / f64::from(gap) - 1. / f64::from(focal),
            emitter_radius: f64::from(emitter) / 2.,
            gap: gap.into(),
        };
        Ok((ray, lens))
    }
    pub fn solar(
        room: &Room,
        mirrors: &[Quad],
        prisms: &[Prism],
        window: &[f32],
        d: V,
        count: usize,
    ) -> Result<Self, String> {
        let &[x, y, w, h] = window else {
            return Err("Expected four window coordinates".into());
        };
        if !window.iter().all(|x| x.is_finite()) || w <= 0. || h <= 0. {
            return Err("Expected finite window and positive dimensions".into());
        }
        if !d.is_finite() || d == V::ZERO {
            return Err("Expected finite nonzero solar direction".into());
        }
        let direction = (d / d.abs().max_element()).normalize();
        let center = V::new(x.into(), y.into(), room.max.z);
        let (width, height) = (w as f64, h as f64);
        let half = V::new(width, height, 0.) * 0.5;
        if (center - half).x >= center.x
            || (center + half).x <= center.x
            || (center - half).y >= center.y
            || (center + half).y <= center.y
        {
            return Err("Window dimensions lost at this coordinate scale".into());
        }
        let lo = center - half - V::splat(CLEAR);
        let hi = center + half + V::new(CLEAR, CLEAR, 0.);
        if !lo.cmpgt(room.min).all() || hi.x >= room.max.x || hi.y >= room.max.y || hi.z <= lo.z {
            return Err("Window needs clearance inside the wall outline".into());
        }
        if mirrors
            .iter()
            .flat_map(|m| &m.triangles)
            .chain(prisms.iter().flat_map(|p| &p.triangles))
            .any(|t| overlaps(t, lo, hi))
        {
            return Err("Optic inside window launch clearance".into());
        }
        let count = if direction.y >= 0. || -direction.z <= 1e-7 {
            0
        } else {
            count
        };
        let rows = if count == 0 {
            1
        } else {
            ((count as f64 * height / width).sqrt().round() as usize).clamp(1, count)
        };
        let weight = if count == 0 {
            0.
        } else {
            width * height * (-direction.z) / count as f64
        };
        if count > 0 && (!(weight as f32).is_finite() || weight as f32 == 0.) {
            return Err("Solar power out of range".into());
        }
        let ray = Ray {
            origin: center,
            direction,
            rgb: [1.; 3],
            intensity: 1.,
        };
        Ok(Self {
            ray,
            lamps: [None; 8],
            modules: 0,
            grid: Some(Grid {
                width,
                height,
                rows,
            }),
            count,
            weight,
        })
    }
    pub fn rays(self) -> impl Iterator<Item = Ray> {
        (0..self.count).map(move |i| {
            let mut ray = self.ray;
            if self.modules != 0 {
                let (source, lens) = self.lamps[i % self.modules].unwrap();
                ray = source;
                lens.sample(&mut ray, i / self.modules, self.count / self.modules)
            } else if let Some(Grid {
                width,
                height,
                rows,
            }) = self.grid
            {
                // First r rows have q+1 columns; each row spans cols/N of the height.
                let (q, r) = (self.count / rows, self.count % rows);
                let split = (q + 1) * r;
                let (col, cols) = if i < split {
                    (i % (q + 1), q + 1)
                } else {
                    ((i - split) % q, q)
                };
                let x = ((col as f64 + 0.5) / cols as f64 - 0.5) * width;
                let y = (((i - col) as f64 + 0.5 * cols as f64) / self.count as f64 - 0.5) * height;
                ray.origin += V::new(x, y, 0.);
                ray.origin += ray.direction * LAUNCH;
            } else {
                ray.origin += offset(i, self.count)
            }
            ray
        })
    }
    pub fn validate(self, room: &Room, prisms: &[Prism]) -> Result<(), String> {
        let valid = |p: V| room.contains(p) && prisms.iter().all(|g| g.outside(p));
        if self.grid.is_none() && !valid(self.ray.origin) {
            return Err("Source outside room or touching glass".into());
        }
        let mut previous = None;
        for ray in self.rays() {
            if !valid(ray.origin) {
                return Err("Source outside room or touching glass".into());
            }
            // Adjacent cells cannot collapse in the published beam buffer.
            if self.grid.is_some() {
                let point = ray.origin.as_vec3();
                if previous == Some(point) {
                    return Err("Window samples are indistinguishable".into());
                }
                previous = Some(point);
            }
        }
        Ok(())
    }
}
// Triangle vs axis-aligned launch box: face normals and edge cross products.
fn overlaps(t: &Triangle, lo: V, hi: V) -> bool {
    let center = (lo + hi) * 0.5;
    let half = (hi - lo) * 0.5;
    let a = t.a - center;
    let separated = |n: V| {
        let r = n.abs().dot(half);
        let p = [a, a + t.u, a + t.v].map(|v| n.dot(v));
        p.iter().all(|&x| x > r) || p.iter().all(|&x| x < -r)
    };
    !separated(t.u.cross(t.v))
        && !V::AXES.into_iter().any(|n| {
            separated(n)
                || [t.u, t.v, t.v - t.u]
                    .into_iter()
                    .any(|e| separated(n.cross(e)))
        })
}

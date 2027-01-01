use crate::{
    intersection::{nearest, Hit},
    prism::{NM, RGB},
    scene::*,
    sources::Sources,
    CAP, STRIDE,
};
use glam::DVec3 as V;
#[derive(Default, Debug, PartialEq)]
pub struct Stats {
    pub light: crate::spectral::Ledger,
    pub faces: [f64; 6],
    pub emitted: f64,
    pub sources: usize,
    pub segments: usize,
    pub reflections: usize,
    pub walls: usize,
    pub backs: usize,
    pub cutoffs: usize,
    pub limits: usize,
}
pub fn reflect(d: V, n: V) -> V {
    (d - 2. * d.dot(n) * n).normalize()
}
// Opposite pairs keep the centroid fixed even for incomplete grids.
pub fn offset(i: usize, count: usize) -> V {
    if i < count % 2 {
        return V::ZERO;
    }
    let j = i - count % 2;
    let k = j / 2;
    let pitch = 0.8 / 45.;
    let p = V::new((k % 45) as f64 - 22., (k / 45) as f64 + 0.5, 0.) * pitch;
    if j % 2 == 0 {
        p
    } else {
        -p
    }
}
pub struct Output<'a> {
    pub buffers: Option<(&'a mut [f32], &'a mut [f32])>,
    pub weight: f64,
}
impl Output<'_> {
    // Only a real wall intersection publishes a second record. Neither
    // pruning nor queue ordering ever sees the projected-area factor.
    pub fn leg(
        &mut self,
        s: &mut Stats,
        source: usize,
        ray: Ray,
        h: &Hit,
        band: Option<usize>,
        power: f64,
    ) -> Result<(), String> {
        let [x, y, z] = h.point.as_vec3().to_array();
        let [a, b, c] = ray.origin.as_vec3().to_array();
        let [r, g, blue] = band.map_or(ray.rgb, |j| RGB[j]);
        let intensity = (power * self.weight) as f32;
        let beam = [a, b, c, x, y, z, r, g, blue, intensity];
        if s.segments >= CAP || !beam.iter().all(|v| v.is_finite()) || intensity <= 0. {
            return Err("Unrepresentable leg or capacity exceeded".into());
        }
        if let Some((data, _)) = &mut self.buffers {
            data[s.segments * STRIDE..(s.segments + 1) * STRIDE].copy_from_slice(&beam);
        }
        s.segments += 1;
        if h.kind == Kind::Frame {
            s.light.absorption += power;
        }
        if h.kind == Kind::Wall {
            let face = (h.surface_id - WALL_BASE) as usize;
            if let Some((_, hits)) = &mut self.buffers {
                let nm = band.map_or(0., |j| NM[j] as f32);
                hits[s.walls * STRIDE..(s.walls + 1) * STRIDE].copy_from_slice(&[
                    x,
                    y,
                    z,
                    r,
                    g,
                    blue,
                    intensity,
                    face as f32,
                    nm,
                    source as f32,
                ]);
            }
            s.walls += 1;
            s.faces[face] += power;
            s.light.wall += power;
        }
        Ok(())
    }
}
impl Stats {
    pub fn check_source(&self, before: f64) -> Result<(), String> {
        let delta = self.light.total() - before - 1.;
        if !delta.is_finite() || delta.abs() > 1e-6 {
            return Err("Source energy mismatch".into());
        }
        Ok(())
    }
    pub fn finish(mut self, weight: f64) -> Result<Self, String> {
        self.emitted = self.sources as f64 * weight;
        for face in &mut self.faces {
            *face *= weight;
        }
        let l = &mut self.light;
        for v in [
            &mut l.wall,
            &mut l.back,
            &mut l.absorption,
            &mut l.cutoff,
            &mut l.depth,
            &mut l.budget,
            &mut l.edge,
        ] {
            *v *= weight;
        }
        for band in &mut l.bands {
            band[1] *= weight;
        }
        let residual = self.faces.iter().sum::<f64>() + (l.total() - l.wall) - self.emitted;
        if !residual.is_finite() || residual.abs() > 1e-6 * self.emitted.max(1.) {
            return Err("Frame energy mismatch".into());
        }
        Ok(self)
    }
}
pub fn run(
    room: &Room,
    mirrors: &[Quad],
    sources: Sources,
    limit: usize,
    mut output: Output,
) -> Result<Stats, String> {
    let mut stats = Stats {
        sources: sources.count,
        ..Default::default()
    };
    for (i, mut ray) in sources.rays().enumerate() {
        let before = stats.light.total();
        for bounce in 0..=limit {
            let h = nearest(ray, room, mirrors).ok_or("No forward hit in closed room")?;
            let power = ray.intensity as f64;
            output.leg(&mut stats, i, ray, &h, None, power)?;
            if bounce > 0 {
                stats.reflections += 1
            }
            let Kind::Mirror(rho) = h.kind else {
                break;
            };
            if ray.direction.dot(h.normal) >= 0. {
                stats.backs += 1;
                stats.light.back += power;
                break;
            }
            if bounce == limit {
                stats.limits += 1;
                stats.light.depth += power;
                break;
            }
            // Preserve v2 f32 multiplication and exact cutoff decisions.
            ray.intensity *= rho;
            stats.light.absorption += power - ray.intensity as f64;
            if ray.intensity < 0.05 {
                stats.cutoffs += 1;
                stats.light.cutoff += ray.intensity as f64;
                break;
            }
            ray.origin = h.point;
            ray.direction = reflect(ray.direction, h.normal);
        }
        stats.check_source(before)?;
    }
    stats.finish(sources.weight)
}

use crate::{intersection::nearest, scene::*, STRIDE};
use glam::DVec3 as V;
#[derive(Default, Debug, PartialEq)]
pub struct Stats {
    pub light: crate::spectral::Ledger,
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
pub fn run(
    room: &Room,
    mirrors: &[Quad],
    source: Ray,
    count: usize,
    limit: usize,
    mut emit: impl FnMut(usize, [f32; STRIDE]),
) -> Result<Stats, String> {
    let mut stats = Stats {
        sources: count,
        ..Default::default()
    };
    for i in 0..count {
        let mut ray = source;
        ray.origin += offset(i, count);
        if !room.contains(ray.origin) {
            return Err("Source lattice outside room".into());
        }
        for bounce in 0..=limit {
            let h = nearest(ray, room, mirrors).ok_or("No forward hit in closed room")?;
            let a = ray.origin.as_vec3();
            let b = h.point.as_vec3();
            let [r, g, blue] = ray.rgb;
            emit(
                stats.segments,
                [a.x, a.y, a.z, b.x, b.y, b.z, r, g, blue, ray.intensity],
            );
            stats.segments += 1;
            if bounce > 0 {
                stats.reflections += 1
            }
            let Kind::Mirror(rho) = h.kind else {
                stats.walls += 1;
                break;
            };
            if ray.direction.dot(h.normal) >= 0. {
                stats.backs += 1;
                break;
            }
            if bounce == limit {
                stats.limits += 1;
                break;
            }
            ray.intensity *= rho;
            if ray.intensity < 0.05 {
                stats.cutoffs += 1;
                break;
            }
            ray.origin = h.point;
            ray.direction = reflect(ray.direction, h.normal);
        }
    }
    Ok(stats)
}

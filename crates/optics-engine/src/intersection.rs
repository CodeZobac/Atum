use crate::scene::*;
use glam::DVec3 as V;
pub struct Hit {
    pub t: f64,
    pub point: V,
    pub normal: V,
    pub surface_id: u32,
    pub kind: Kind,
    pub triangle: usize,
}
// Two-sided Möller–Trumbore. Determinant tolerance scales with twice the area.
impl Triangle {
    pub fn distance(&self, ray: Ray) -> Option<f64> {
        let p = ray.direction.cross(self.v);
        let det = self.u.dot(p);
        if det.abs() <= self.tolerance {
            return None;
        }
        let s = ray.origin - self.a;
        let u = s.dot(p) / det;
        const EDGE: f64 = 1e-9;
        if !(-EDGE..=1. + EDGE).contains(&u) {
            return None;
        }
        let q = s.cross(self.u);
        let v = ray.direction.dot(q) / det;
        if v < -EDGE || u + v > 1. + EDGE {
            return None;
        }
        let t = self.v.dot(q) / det;
        (t > 1e-5 && t.is_finite()).then_some(t)
    }
}
pub fn nearest(ray: Ray, room: &Room, mirrors: &[Quad]) -> Option<Hit> {
    let mut best: Option<Hit> = None;
    for face in mirrors.iter().chain(&room.walls) {
        for (triangle, tri) in face.triangles.iter().enumerate() {
            if let Some(t) = tri.distance(ray) {
                if best
                    .as_ref()
                    .is_none_or(|h| (t, face.id, triangle) < (h.t, h.surface_id, h.triangle))
                {
                    best = Some(Hit {
                        t,
                        point: ray.origin + t * ray.direction,
                        normal: face.normal,
                        surface_id: face.id,
                        kind: face.kind,
                        triangle,
                    });
                }
            }
        }
    }
    if let Some(f) = room.frame {
        // The white back at Z=0 receives light instead of letting it reach the wall behind it.
        // It shares the rear-wall energy bin; hit positions retain the true depth.
        if ray.direction.z != 0. {
            let t = -ray.origin.z / ray.direction.z;
            if t > 1e-5 && t.is_finite() && best.as_ref().is_none_or(|h| t < h.t) {
                let point = ray.origin + t * ray.direction;
                if point.x.abs() <= f.x && point.y.abs() <= f.y {
                    best = Some(Hit {
                        t,
                        point,
                        normal: V::Z,
                        surface_id: WALL_BASE + 4,
                        kind: Kind::Wall,
                        triangle: 0,
                    });
                }
            }
        }
        // No extra triangle meshes, allocations or reflection branches per ray.
        let (x, y) = (f.x + f.rim, f.y + f.rim);
        let mut plane = |axis: usize, level: f64, inside: &dyn Fn(V) -> bool| {
            let v = ray.direction[axis];
            if v == 0. {
                return;
            }
            let t = (level - ray.origin[axis]) / v;
            if t <= 1e-5 || !t.is_finite() || best.as_ref().is_some_and(|h| h.t <= t) {
                return;
            }
            let point = ray.origin + t * ray.direction;
            if (axis == 2 || point.z >= 0.) && inside(point.abs()) {
                best = Some(Hit {
                    t,
                    point,
                    normal: -v.signum() * V::AXES[axis],
                    surface_id: WALL_BASE + 6,
                    kind: Kind::Frame,
                    triangle: 0,
                });
            }
        };
        for z in [0., f.depth] {
            plane(2, z, &|p| {
                p.x <= x && p.y <= y && (p.x >= f.x || p.y >= f.y)
            });
        }
        // Unlike x/y, z is not symmetric about zero.
        for sign in [-1., 1.] {
            for (level, extent) in [(x, y), (f.x, f.y)] {
                plane(0, sign * level, &|p| p.y <= extent && p.z <= f.depth);
            }
            for (level, extent) in [(y, x), (f.y, f.x)] {
                plane(1, sign * level, &|p| p.x <= extent && p.z <= f.depth);
            }
        }
    }
    best
}

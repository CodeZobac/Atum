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
    best
}

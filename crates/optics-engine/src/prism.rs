use crate::{intersection::Hit, scene::*};
use glam::{DQuat, DVec3 as V};
const EPS: f64 = 1e-5;
pub const NM: [u16; 7] = [380, 450, 490, 530, 580, 620, 700];
pub const RGB: [[f32; 3]; 7] = [
    [0.55, 0., 1.],
    [0., 0.1, 1.],
    [0., 1., 1.],
    [0.08, 1., 0.],
    [1., 0.87, 0.],
    [1., 0.24, 0.],
    [1., 0., 0.],
];
pub fn index(material: usize, nm: f64) -> f64 {
    let [a, b, c] = [
        [
            1.5045504724566061,
            0.004208889288148927,
            1.887250142902347e-6,
        ],
        [
            1.5971789453787706,
            0.007036336603683363,
            0.00028649510793725945,
        ],
    ][material - 1];
    let x = (nm * 0.001).powi(-2);
    a + x * (b + c * x)
}
// Bottom cap, top cap, base, right and left. Reuse one normal per side.
pub const FACES: [usize; 8] = [0, 1, 2, 2, 3, 3, 4, 4];
pub const MESH: [[usize; 3]; 8] = [
    [0, 1, 2],
    [3, 5, 4],
    [0, 3, 4],
    [0, 4, 1],
    [1, 4, 5],
    [1, 5, 2],
    [2, 5, 3],
    [2, 3, 0],
];
pub struct Prism {
    pub id: u32,
    center: V,
    radius_sq: f64,
    pub points: [V; 6],
    pub triangles: [Triangle; 8],
    pub normals: [V; 5],
    pub indices: [f64; 7],
    pub fine_indices: [f64; crate::spectral::FINE_BANDS],
}
impl Prism {
    pub fn new(a: &[f32]) -> Result<Self, String> {
        if !matches!(a.len(), 11 | 12)
            || !matches!(a.get(11).copied().unwrap_or(0.), 0. | 1. | 2.)
            || !a.iter().all(|v| v.is_finite())
            || !(0.0..=16777216.).contains(&a[0])
            || a[0].fract() != 0.
            || a[8] as f64 <= 2. * EPS
            || a[9] as f64 <= 2. * EPS
            || !matches!(a[10], 1. | 2.)
        {
            return Err("Expected one valid prism record".into());
        }
        let center = glam::Vec3::from_slice(&a[1..]).as_dvec3();
        let q = DQuat::from_array([a[4], a[5], a[6], a[7]].map(f64::from));
        if (q.length() - 1.).abs() > 1e-5 {
            return Err("Prism requires unit rotation".into());
        }
        let q = q.normalize();
        let s = a[8] as f64;
        // Width is the base (hypotenuse for both right triangles). Keep the
        // centroid at the mounting coordinate for asymmetric profiles too.
        let (shift, r) = match a.get(11).copied().unwrap_or(0.) {
            1. => (0., s / 6.),                     // 45-45-90
            2. => (s / 12., s / 12f64.sqrt() / 2.), // 30-60-90
            _ => (0., s / 12f64.sqrt()),
        };
        let h = a[9] as f64 / 2.;
        let points = std::array::from_fn(|i| {
            let (x, z) = [
                (-s / 2. - shift, -r),
                (s / 2. - shift, -r),
                (2. * shift, 2. * r),
            ][i % 3];
            center + q * V::new(x, if i < 3 { -h } else { h }, z)
        });
        let triangles = MESH.map(|[a, b, c]| Triangle::new(points[a], points[b], points[c]));
        if triangles.iter().any(|t| t.tolerance == 0.) {
            return Err("Degenerate prism".into());
        }
        let normals = [0, 1, 2, 4, 6].map(|i| {
            let t = &triangles[i];
            t.u.cross(t.v).normalize()
        });
        Ok(Self {
            id: a[0] as u32,
            center,
            radius_sq: points
                .iter()
                .map(|p| (*p - center).length_squared())
                .fold(0., f64::max)
                + 1e-12,
            points,
            triangles,
            normals,
            fine_indices: std::array::from_fn(|j| {
                index(a[10] as usize, crate::spectral::fine_nm(j).into())
            }),
            indices: NM.map(|nm| index(a[10] as usize, nm.into())),
        })
    }
    fn distances(&self, p: V) -> [f64; 5] {
        std::array::from_fn(|i| self.normals[i].dot(p - self.points[[0, 3, 0, 1, 2][i]]))
    }
    // Separating axes for convex prism vs planar rectangle, including edge pairs.
    fn clear(&self, m: &Quad) -> bool {
        let t = &m.triangles[0];
        let rect = [t.a, t.a + t.u, t.a + t.v, t.a + m.triangles[1].v];
        let separated = |axis: V| {
            let Some(n) = axis.try_normalize() else {
                return false;
            };
            let range = |ps: &[V]| {
                ps.iter()
                    .map(|p| p.dot(n))
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), x| {
                        (lo.min(x), hi.max(x))
                    })
            };
            let (a, b) = range(&self.points);
            let (c, d) = range(&rect);
            a > d + EPS || c > b + EPS
        };
        self.normals.iter().copied().any(separated)
            || separated(m.normal)
            || [(0, 1), (1, 2), (2, 0), (0, 3)].into_iter().any(|(i, j)| {
                [rect[1], rect[3]]
                    .into_iter()
                    .any(|p| separated((self.points[i] - self.points[j]).cross(p - rect[0])))
            })
    }
    pub fn validate(&self, room: &Room, mirrors: &[Quad]) -> Result<(), String> {
        if self
            .points
            .iter()
            .any(|&p| !room.contains(p + V::splat(EPS)) || !room.contains(p - V::splat(EPS)))
        {
            return Err("Prism must stay inside room".into());
        }
        if mirrors.iter().any(|m| m.id == self.id || !self.clear(m)) {
            return Err("Mirror overlaps prism or shares ID".into());
        }
        Ok(())
    }
    pub fn outside(&self, p: V) -> bool {
        self.distances(p).iter().any(|d| *d > EPS)
    }
    pub fn separated(&self, other: &Self) -> bool {
        let apart = |axis: V| {
            let Some(n) = axis.try_normalize() else {
                return false;
            };
            let span = |p: &Self| {
                p.points
                    .iter()
                    .map(|v| v.dot(n))
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), d| {
                        (a.min(d), b.max(d))
                    })
            };
            let (a, b) = span(self);
            let (c, d) = span(other);
            a > d + EPS || c > b + EPS
        };
        let edges =
            |p: &Self| [(0, 1), (1, 2), (2, 0), (0, 3)].map(|(a, b)| p.points[a] - p.points[b]);
        self.normals
            .iter()
            .chain(&other.normals)
            .copied()
            .any(apart)
            || edges(self)
                .iter()
                .any(|a| edges(other).iter().any(|b| apart(a.cross(*b))))
    }
    #[cfg(test)]
    pub fn hit(&self, ray: Ray, room: &Room, mirrors: &[Quad]) -> Option<Hit> {
        self.nearer(ray, crate::intersection::nearest(ray, room, mirrors))
    }
    pub fn nearer(&self, ray: Ray, mut best: Option<Hit>) -> Option<Hit> {
        // Reject distant prisms before testing their eight triangles.
        let delta = self.center - ray.origin;
        let t = delta
            .dot(ray.direction)
            .max(0.)
            .min(best.as_ref().map_or(f64::INFINITY, |h| h.t));
        if (delta - t * ray.direction).length_squared() > self.radius_sq {
            return best;
        }
        for (triangle, tri) in self.triangles.iter().enumerate() {
            if let Some(t) = tri.distance(ray) {
                if best
                    .as_ref()
                    .is_none_or(|h| (t, self.id, triangle) < (h.t, h.surface_id, h.triangle))
                {
                    let face = FACES[triangle];
                    best = Some(Hit {
                        t,
                        point: ray.origin + t * ray.direction,
                        normal: self.normals[face],
                        surface_id: self.id,
                        kind: Kind::Glass(face),
                        triangle,
                    });
                }
            }
        }
        best
    }
    pub fn edge(&self, p: V, face: usize) -> bool {
        self.distances(p)
            .iter()
            .enumerate()
            .any(|(i, d)| i != face && d.abs() <= EPS)
    }
}

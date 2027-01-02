use crate::scaled;
use glam::{DQuat, DVec3 as V};
use std::collections::HashSet;

#[derive(Clone, Copy)]
pub struct Ray {
    pub origin: V,
    pub direction: V,
    pub rgb: [f32; 3],
    pub intensity: f32,
}
struct Mirror {
    id: u32,
    center: V,
    rotation: DQuat,
    width: f64,
    height: f64,
    reflectivity: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Wall,
    Frame,
    Mirror(f32),
    Glass(usize),
}
pub struct Triangle {
    pub a: V,
    pub u: V,
    pub v: V,
    pub tolerance: f64,
}
impl Triangle {
    pub fn new(a: V, b: V, c: V) -> Self {
        let (u, v) = (b - a, c - a);
        Self {
            a,
            u,
            v,
            tolerance: 1e-7 * u.cross(v).length(),
        }
    }
}
pub struct Quad {
    pub triangles: [Triangle; 2],
    pub normal: V,
    pub id: u32,
    pub kind: Kind,
}
impl Quad {
    fn new(id: u32, kind: Kind, [a, b, c, d]: [V; 4], normal: V) -> Self {
        Self {
            id,
            kind,
            normal,
            triangles: [Triangle::new(a, b, c), Triangle::new(a, c, d)],
        }
    }
}
pub const WALL_BASE: u32 = 16777217;
pub struct Room {
    pub min: V,
    pub max: V,
    pub frame: Option<Frame>,
    pub walls: [Quad; 6],
}
impl Room {
    pub fn contains(&self, p: V) -> bool {
        p.cmpgt(self.min).all() && p.cmplt(self.max).all()
    }
    pub fn new(bounds: &[f32]) -> Result<Self, String> {
        if bounds.len() != 6 || !bounds.iter().all(|x| x.is_finite()) {
            return Err("Expected six finite room coordinates".into());
        }
        let min = glam::Vec3::from_slice(bounds).as_dvec3();
        let max = glam::Vec3::from_slice(&bounds[3..]).as_dvec3();
        if !min.cmplt(max).all() {
            return Err("Invalid room bounds".into());
        }
        let walls = std::array::from_fn(|i| {
            let axis = i / 2;
            let mut a = min;
            if i % 2 == 1 {
                a[axis] = max[axis]
            }
            let edge = |j: usize| V::AXES[j] * (max[j] - min[j]);
            let u = edge((axis + 1) % 3);
            let v = edge((axis + 2) % 3);
            Quad::new(
                WALL_BASE + i as u32,
                Kind::Wall,
                [a, a + u, a + u + v, a + v],
                V::AXES[axis],
            )
        });
        Ok(Self {
            min,
            max,
            walls,
            frame: None,
        })
    }
    pub fn mirrors(&self, input: &[f32]) -> Result<Vec<Quad>, String> {
        if input.len() % 11 != 0 || !input.iter().all(|v| v.is_finite()) {
            return Err("Expected finite 11-float mirror records".into());
        }
        let mut ids = HashSet::new();
        input
            .chunks_exact(11)
            .map(|a| {
                if !(0.0..=16777216.).contains(&a[0])
                    || a[0].fract() != 0.
                    || !ids.insert(a[0] as u32)
                    || a[8] <= 0.
                    || a[9] <= 0.
                    || !(0.0..=1.).contains(&a[10])
                {
                    return Err("Invalid mirror ID, dimensions or reflectivity".into());
                }
                let m = Mirror {
                    id: a[0] as u32,
                    center: V::new(a[1] as _, a[2] as _, a[3] as _),
                    rotation: DQuat::from_array(scaled([a[4], a[5], a[6], a[7]])?.map(f64::from))
                        .normalize(),
                    width: a[8] as _,
                    height: a[9] as _,
                    reflectivity: a[10],
                };
                let corners = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]
                    .map(|(x, y)| m.center + m.rotation * V::new(x * m.width, y * m.height, 0.));
                if !corners.iter().all(|&p| self.contains(p)) {
                    return Err(
                        "Mirror crosses a wall. Move it further inside the room before tilting."
                            .into(),
                    );
                }
                let q = Quad::new(
                    m.id,
                    Kind::Mirror(m.reflectivity),
                    corners,
                    m.rotation * V::Z,
                );
                if q.triangles.iter().any(|t| t.tolerance == 0.) {
                    return Err("Degenerate mirror".into());
                }
                Ok(q)
            })
            .collect()
    }
}

#[derive(Clone, Copy)]
pub struct Frame {
    pub x: f64,
    pub y: f64,
    pub rim: f64,
    pub depth: f64,
}
impl Frame {
    pub fn new(a: &[f32], room: &Room) -> Result<Self, String> {
        if a.len() != 4 || !a.iter().all(|v| v.is_finite() && *v > 0.) {
            return Err("Invalid frame".into());
        }
        let f = Self {
            x: a[0] as f64 / 2.,
            y: a[1] as f64 / 2.,
            rim: a[2] as f64,
            depth: a[3] as f64,
        };
        if !f.fits(room) {
            return Err("Frame outside room".into());
        }
        Ok(f)
    }
    pub fn fits(&self, room: &Room) -> bool {
        room.contains(V::new(-self.x - self.rim, -self.y - self.rim, 0.))
            && room.contains(V::new(self.x + self.rim, self.y + self.rim, self.depth))
    }
}

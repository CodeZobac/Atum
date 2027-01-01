use glam::{Quat, Vec3};
use wasm_bindgen::prelude::*;
const CAP: usize = 4096;
const STRIDE: usize = 10;
#[wasm_bindgen]
pub fn contract_version() -> u32 {
    1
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
    objects: Vec<Object>,
    direction: Vec3,
    data: Box<[f32]>,
    active: usize,
}
#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Engine {
        Engine {
            objects: vec![],
            direction: Vec3::Z,
            data: vec![0.; CAP * STRIDE].into_boxed_slice(),
            active: 0,
        }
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
        self.direction = Vec3::from_array(scaled([x, y, z])?).normalize();
        Ok(())
    }
    pub fn generate(&mut self, count: f64) -> Result<(), String> {
        if !(0.0..=CAP as f64).contains(&count) || count.fract() != 0. {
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
                let b = a + self.direction * 2.;
                let [r, g, blue] = o.rgb;
                let k = (i + j * n) * STRIDE;
                self.data[k..k + STRIDE]
                    .copy_from_slice(&[a.x, a.y, a.z, b.x, b.y, b.z, r, g, blue, 0.5]);
            }
        }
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
            assert_eq!(e.active, CAP * 10);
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

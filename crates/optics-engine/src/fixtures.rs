use super::*;
use glam::DVec3 as V;
const FRONT: [f32; 11] = [1., 0., 0., 0., 0., 0., 0., 1., 1., 1., 0.9];
const SECOND: [f32; 11] = [2., 0., 0., 3., 0., 1., 0., 0., 1., 1., 0.8];
fn pair(a: f32, b: f32) -> Vec<f32> {
    let mut p = [FRONT, SECOND].concat();
    p[10] = a;
    p[21] = b;
    p
}
fn run(e: &mut Engine, n: usize, limit: usize, expected: usize) {
    e.trace(n as f64, limit as f64).unwrap();
    assert_eq!(e.active_floats(), expected * 10);
    assert_eq!(e.segments(), expected);
    assert_eq!(e.sources(), n);
    assert_eq!(e.reflections() + n, expected);
    assert_eq!(e.walls() + e.backs() + e.cutoffs() + e.limits(), n);
    for s in e.data[..e.active].chunks_exact(10) {
        assert!(s.iter().all(|x| x.is_finite()));
        assert_eq!(s[6..9], [1.; 3]);
    }
}
fn end(e: &Engine, i: usize, p: [f32; 3]) {
    assert!(Vec3::from_slice(&e.data[i * 10 + 3..]).distance(Vec3::from_array(p)) < 1e-4);
}
#[test]
fn reference_and_miss() {
    let mut e = Engine::new();
    e.set_mirrors(&[]).unwrap();
    run(&mut e, 1, 16, 1);
    end(&e, 0, [0., 0., -0.1]);
    assert_eq!(e.data[9], 1.);
    e.set_mirrors(&FRONT).unwrap();
    run(&mut e, 1, 16, 2);
    end(&e, 0, [0.; 3]);
    end(&e, 1, [0., 0., 4.]);
    assert_eq!(e.data[3..6], e.data[10..13]);
    assert_eq!([e.data[9], e.data[19]], [1., 0.9]);
    let mut m = FRONT;
    m[1] = 1.;
    e.set_mirrors(&m).unwrap();
    run(&mut e, 1, 16, 1);
    end(&e, 0, [0., 0., -0.1]);
    assert_eq!(e.data[..3], [0., 0., 2.]);
}
#[test]
fn angled_and_containment() {
    let mut e = Engine::new();
    let mut m = FRONT;
    m[4..8].copy_from_slice(&Quat::from_rotation_y(45f32.to_radians()).to_array());
    assert!(e.set_mirrors(&m).is_err());
    e.set_room(&[-3., -2., -1., 3., 2., 4.]).unwrap();
    e.set_mirrors(&m).unwrap();
    run(&mut e, 1, 16, 2);
    end(&e, 0, [0.; 3]);
    end(&e, 1, [3., 0., 0.]);
}
#[test]
fn back_and_edge() {
    let mut e = Engine::new();
    let mut m = SECOND;
    m[3] = 0.;
    e.set_mirrors(&m).unwrap();
    run(&mut e, 1, 16, 1);
    assert_eq!(e.backs(), 1);
    e.set_mirrors(&FRONT).unwrap();
    e.set_source(0.5, 0., 2.).unwrap();
    run(&mut e, 1, 16, 2);
    end(&e, 0, [0.5, 0., 0.]);
}
#[test]
fn nearest_and_ties() {
    let mut e = Engine::new();
    let mut m = FRONT;
    m[0] = 2.;
    m[10] = 0.;
    for z in [1., 0.] {
        m[3] = z;
        for input in [[m, FRONT], [FRONT, m]] {
            e.set_mirrors(&input.concat()).unwrap();
            run(&mut e, 1, 16, if z == 0. { 2 } else { 1 });
            end(&e, 0, [0., 0., z]);
        }
    }
}
#[test]
fn rejected_intersections() {
    let mut e = Engine::new();
    e.set_mirrors(&FRONT).unwrap();
    for (origin, direction) in [
        (V::Z, V::X),
        (V::Z * 1e-10, V::new(1., 0., -1e-8)),
        (V::Z, V::Z),
        (V::ZERO, V::Z),
        (V::Z * 1e-6, -V::Z),
    ] {
        for t in &e.mirrors[0].triangles {
            assert!(t
                .distance(Ray {
                    origin,
                    direction,
                    rgb: [1.; 3],
                    intensity: 1.
                })
                .is_none());
        }
    }
}
#[test]
fn specular_angles() {
    for degrees in [-70., -45., 0., 20., 65.] {
        let n = glam::DQuat::from_rotation_y(f64::to_radians(degrees)) * V::Z;
        let d = V::new(0., 0.2, -1.).normalize();
        let r = tracing::reflect(d, n);
        assert!((r.length() - 1.).abs() < 1e-5);
        assert!((r.angle_between(n) - (-d).angle_between(n)).abs() < 1e-5);
    }
}
#[test]
fn intensity_boundary() {
    let mut e = Engine::new();
    for rho in [0., 0.049, 0.05] {
        let mut m = FRONT;
        m[10] = rho;
        e.set_mirrors(&m).unwrap();
        run(&mut e, 1, 16, if rho < 0.05 { 1 } else { 2 });
        assert_eq!(e.cutoffs(), usize::from(rho < 0.05));
        assert_eq!(e.data[9], 1.);
        if rho == 0.05 {
            assert_eq!(e.data[19], rho)
        }
    }
}
#[test]
fn attenuation() {
    let mut e = Engine::new();
    e.set_mirrors(&pair(0.9, 0.8)).unwrap();
    run(&mut e, 1, 2, 3);
    assert_eq!(e.data[19], 0.9);
    assert!((e.data[29] - 0.72).abs() < 1e-6);
    e.set_mirrors(&pair(0.8, 0.8)).unwrap();
    run(&mut e, 1, 16, 14);
    assert_eq!(e.cutoffs(), 1);
    assert!((e.data[139] - 0.8f32.powi(13)).abs() < 1e-6);
    assert!(e.data[139] * 0.8 < 0.05);
}
#[test]
fn full_capacity() {
    let mut e = Engine::new();
    let ptr = e.ptr_bytes();
    e.set_mirrors(&pair(1., 1.)).unwrap();
    for b in [0, 1, 16] {
        run(&mut e, 1, b, b + 1);
        assert_eq!(e.limits(), 1)
    }
    run(&mut e, 2000, 16, 34000);
    assert_eq!(e.limits(), 2000);
    let prior = e.data.clone();
    run(&mut e, 2000, 16, 34000);
    assert_eq!(prior, e.data);
    run(&mut e, 0, 16, 0);
    assert_eq!(ptr, e.ptr_bytes());
}
#[test]
fn atomic_validation() {
    let mut e = Engine::new();
    e.set_mirrors(&FRONT).unwrap();
    run(&mut e, 1, 16, 2);
    let prior = e.data.clone();
    for (n, b) in [
        (2001., 0.),
        (1., 17.),
        (-1., 0.),
        (0.5, 1.),
        (1., 0.5),
        (1., f64::NAN),
    ] {
        assert!(e.trace(n, b).is_err());
    }
    for (index, value) in [
        (0, 1.),
        (0, -1.),
        (0, 0.5),
        (0, 16777218.),
        (2, f32::NAN),
        (3, 4.),
        (5, 0.),
        (8, 0.),
        (9, -1.),
        (10, 1.1),
        (10, -0.1),
    ] {
        let mut m = SECOND;
        m[index] = value;
        assert!(e.set_mirrors(&[FRONT, m].concat()).is_err());
    }
    assert!(e.set_mirrors(&FRONT[..10]).is_err());
    assert!(e.set_room(&[0.; 6]).is_err());
    assert!(e.set_room(&[-3., -2., 0., 3., 2., 4.]).is_err());
    assert!(e.set_source(3., 0., 0.).is_err());
    e.set_source(2.9, 0., 2.).unwrap();
    assert!(e.trace(3., 16.).is_err());
    assert_eq!(prior, e.data);
    assert_eq!(e.active, 20);
    assert_eq!(e.reflections(), 1);
    e.set_source(0., 0., 2.).unwrap();
    run(&mut e, 1, 16, 2);
    assert_eq!(prior, e.data);
}

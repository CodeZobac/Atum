use super::*;
const WINDOW: [f32; 4] = [0., 1., 0.8, 0.6];
const SQRT3: f64 = 1.7320508075688772;
fn close(a: f64, b: f64, tol: f64) {
    assert!((a - b).abs() < tol, "{a} vs {b}")
}
pub(super) fn check(e: &Engine) {
    assert_eq!(e.hit_active_floats(), 10 * e.walls());
    assert!(e.walls() <= e.segments() && e.segments() <= e.capacity());
    let energy = e.energy();
    let mut faces = [0.; 6];
    for hit in e.hits[..e.hit_active_floats()].chunks_exact(10) {
        assert!(hit.iter().all(|x| x.is_finite()));
        let face = hit[7] as usize;
        assert_eq!(face as f32, hit[7]);
        let axis = face / 2;
        assert_eq!(
            hit[axis],
            if face % 2 == 0 {
                e.room.min[axis]
            } else {
                e.room.max[axis]
            } as f32
        );
        assert!(hit[6] > 0. && hit[9].fract() == 0. && (0. ..e.sources() as f32).contains(&hit[9]));
        if hit[8] == 0. {
            assert_eq!(hit[3..6], [1.; 3])
        } else {
            let j = prism::NM
                .iter()
                .position(|&nm| nm as f32 == hit[8])
                .unwrap();
            assert_eq!(hit[3..6], prism::RGB[j]);
        }
        faces[face] += hit[6] as f64;
    }
    let tol = 1e-6 * energy[0].max(1.);
    for i in 0..6 {
        close(faces[i], energy[i + 1], tol);
    }
    let received = energy[1..].iter().sum::<f64>();
    let d = e.diagnostics();
    close(received, d[0], tol);
    close(received + d[1..7].iter().sum::<f64>(), energy[0], tol);
}
fn sun(e: &mut Engine, n: usize) {
    e.trace_solar(&WINDOW, 0., -1., -SQRT3, n as f64, 16.)
        .unwrap();
    check(e);
}
#[test]
fn analytic_and_faces() {
    let mut e = Engine::new();
    assert_eq!(contract_version(), 9);
    sun(&mut e, 1);
    assert_eq!(e.hits[7], 4.);
    close(e.hits[1] as f64, 1. - 4.1 / SQRT3, 1e-4);
    close(e.hits[6] as f64, 0.48 * SQRT3 / 2., 1e-7);
    e.trace_solar(&WINDOW, 0., -SQRT3, -1., 1., 0.).unwrap();
    check(&e);
    assert_eq!(e.hits[7], 2.);
    close(e.hits[2] as f64, 4. - 3. / SQRT3, 1e-4);
    for (dx, face) in [(-3., 0.), (3., 1.)] {
        e.trace_solar(&WINDOW, dx, -1., -1., 1., 0.).unwrap();
        check(&e);
        assert_eq!(e.hits[7], face);
        close(e.hits[2] as f64, 3., 1e-4);
    }
    // A specular return from a tipped mirror goes up to the ceiling.
    let mut m = mirror();
    m[4..8].copy_from_slice(&Quat::from_rotation_x(-45f32.to_radians()).to_array());
    e.set_mirrors(&m).unwrap();
    sun(&mut e, 1);
    assert_eq!(e.hits[7], 3.);
    e.set_mirrors(&[]).unwrap();
    e.set_room(&[-2., -2., 0., 2., 2., 4.]).unwrap();
    e.set_direction(1., 1., 1.).unwrap();
    e.trace(1., 0.).unwrap();
    check(&e);
    assert_eq!(e.walls(), 1);
    assert_eq!(e.hits[7], 1.);
    assert_eq!(&e.hits[..3], &[2., 2., 4.]);
}
#[test]
fn equal_area_and_replay() {
    let mut e = Engine::new();
    let ptr = e.hit_ptr_bytes();
    assert_eq!(e.hit_capacity(), 128000);
    for n in [0, 1, 7, 200, 400, 2000, 1] {
        sun(&mut e, n);
        assert_eq!((e.sources(), e.segments(), e.walls()), (n, n, n));
        assert_eq!(e.hit_ptr_bytes(), ptr);
        if n == 0 {
            assert_eq!(e.energy(), [0.; 7]);
            continue;
        }
        close(e.energy()[0], 0.48 * SQRT3 / 2., 1e-7);
        let hits = e.hits[..n * 10].to_vec();
        let beams = e.data[..n * 10].to_vec();
        for (i, (b, h)) in beams
            .chunks_exact(10)
            .zip(hits.chunks_exact(10))
            .enumerate()
        {
            assert_eq!(h[9], i as f32);
            assert_eq!(b[3..], h[..7]);
            assert!(b[2] < 4. && b[2] > 3.9999);
            close(h[6] as f64, e.energy()[0] / n as f64, 1e-7);
            if n == 7 {
                // 4:3 row heights compensate for unequal column counts.
                let (col, cols, mid) = if i < 4 { (i, 4, 2.) } else { (i - 4, 3, 5.5) };
                close(
                    b[0] as f64,
                    -0.4 + 0.8 * (col as f64 + 0.5) / cols as f64,
                    1e-6,
                );
                close(
                    b[1] as f64 + (4. - b[2] as f64) / SQRT3,
                    0.7 + 0.6 * mid / 7.,
                    1e-6,
                );
            }
        }
        sun(&mut e, n);
        assert_eq!(hits, e.hits[..n * 10]);
        assert_eq!(beams, e.data[..n * 10]);
    }
}
fn mirror() -> [f32; 11] {
    [
        1.,
        0.,
        (1. - 2. / SQRT3) as f32,
        2.,
        0.,
        0.,
        0.,
        1.,
        1.,
        1.,
        0.9,
    ]
}
#[test]
fn mirror_receipt_and_other_terminations() {
    let mut e = Engine::new();
    let mut m = mirror();
    e.set_mirrors(&m).unwrap();
    for n in [1, 2000] {
        sun(&mut e, n);
        assert_eq!(e.walls(), n);
        let p = e.energy()[0];
        close(e.energy()[6], 0.9 * p, 1e-7);
        close(e.diagnostics()[2], 0.1 * p, 1e-7);
        if n == 1 {
            close(e.hits[1] as f64, 1. - 4. / SQRT3, 1e-4);
        }
    }
    e.trace_solar(&WINDOW, 0., -1., -SQRT3, 1., 0.).unwrap();
    check(&e);
    assert_eq!(e.walls(), 0);
    assert_eq!(e.diagnostics()[4], e.energy()[0]);
    for rho in [0., 0.049, 0.05] {
        m[10] = rho;
        e.set_mirrors(&m).unwrap();
        sun(&mut e, 1);
        assert_eq!(e.walls(), usize::from(rho >= 0.05));
        close(e.diagnostics()[2], e.energy()[0] * (1. - rho as f64), 1e-12);
    }
    m[5] = 1.;
    m[7] = 0.;
    e.set_mirrors(&m).unwrap();
    sun(&mut e, 1);
    assert_eq!(e.walls(), 0);
    assert_eq!(e.diagnostics()[1], e.energy()[0]);
    m[1] = 1.;
    e.set_mirrors(&m).unwrap();
    sun(&mut e, 1);
    assert_eq!(e.hits[7], 4.);
}
#[test]
fn dark_reset_and_invalid_edits() {
    let mut e = Engine::new();
    for (y, z) in [(0., -1.), (1., -1.), (-1., 1.), (-1., -1e-7), (-1., 0.)] {
        sun(&mut e, 7);
        e.trace_solar(&WINDOW, 0., y, z, 7., 16.).unwrap();
        assert_eq!(e.active_floats() + e.hit_active_floats(), 0);
        assert_eq!(e.energy(), [0.; 7]);
        assert_eq!(e.diagnostics(), [0.; 27]);
    }
    sun(&mut e, 7);
    let prior = (e.data.clone(), e.hits.clone(), e.energy(), e.diagnostics());
    for w in [
        [3., 1., 0.1, 0.1],
        [0., 1., 0., 1.],
        [0., 1., 1., 2.],
        [0., 1., 1., -1.],
        [f32::NAN, 0., 1., 1.],
        [1., 1., 1e-20, 1.],
        [1., 1., 1e-10, 1e-10],
    ] {
        assert!(e.trace_solar(&w, 0., -1., -1., 7., 16.).is_err());
    }
    for (y, z, n, b) in [
        (0., 0., 0., 0.),
        (f64::NAN, 0., 1., 1.),
        (-1., -1., 2001., 0.),
        (-1., -1., 1.5, 0.),
        (-1., -1., 0., 17.),
    ] {
        assert!(e.trace_solar(&WINDOW, 0., y, z, n, b).is_err());
    }
    let mut m = mirror();
    m[2] = 1.;
    m[3] = 3.99998;
    e.set_mirrors(&m).unwrap();
    assert!(e.trace_solar(&WINDOW, 0., -1., -1., 1., 16.).is_err());
    assert_eq!(prior.0, e.data);
    assert_eq!(prior.1, e.hits);
    assert_eq!(prior.2, e.energy());
    assert_eq!(prior.3, e.diagnostics());
    assert_eq!(e.hit_active_floats(), 70);
    e.generate(0.).unwrap();
    assert_eq!(e.hit_active_floats(), 0);
    assert_eq!(e.energy(), [0.; 7]);
}
#[test]
fn mode_switches_validate_real_sources() {
    let mut e = Engine::new();
    e.set_direction(1., 0., 0.).unwrap();
    let p = [3., 0., 0., 2., 0., 0., 0., 1., 1., 1., 1.];
    for _ in 0..3 {
        e.set_solar_mode(true);
        e.set_prisms(&p).unwrap();
        sun(&mut e, 7);
        assert!(e.trace(1., 16.).is_err());
        assert_eq!(e.sources(), 7);
        e.set_solar_mode(false);
        assert!(e.trace(1., 16.).is_err());
        e.set_prisms(&[]).unwrap();
        e.trace(1., 16.).unwrap();
        assert_eq!(e.hits[7], 1.);
        assert!(e.set_prisms(&p).is_err());
    }
}
#[test]
fn spectral_thresholds_are_unscaled() {
    let mut e = Engine::new();
    let q = Quat::from_rotation_x(45f32.to_radians());
    e.set_prisms(&[3., 0., -0.5, 2.5, q.x, 0., 0., q.w, 1., 1., 1.])
        .unwrap();
    let mut first = None;
    for n in [1, 2000] {
        e.trace_solar(&[0., 1., 0.01, 0.01], 0., -1., -1., n as f64, 16.)
            .unwrap();
        check(&e);
        assert_eq!(e.stats.light.entries, n * 7);
        assert!(e.walls() >= 14 * n);
        let per_source = (e.segments() / n, e.walls() / n);
        assert_eq!(*first.get_or_insert(per_source), per_source);
        assert!(e.hits[..e.hit_active_floats()]
            .chunks_exact(10)
            .all(|h| h[8] > 0. && h[6] < 0.0001));
        for band in e.stats.light.bands {
            close(band[1] * n as f64 / e.energy()[0], 0.13, 0.01);
        }
    }
}

#[test]
fn positive_lens_collimates_focuses_or_spreads() {
    for sign in [-1., 1.] {
        for gap in [0.02, 0.03, 0.06] {
            let input = [0., 0., 0.03, sign, 0.012, 0.03, gap, 0.];
            let src = Sources::led(&input, 128).unwrap();
            for ray in src.rays() {
                let radial = ray.origin - glam::DVec3::Z * f64::from(input[2]);
                assert!(radial.length() <= 0.006001);
                let at_60 = radial + ray.direction * (0.06 / ray.direction.x.abs())
                    - glam::DVec3::X * 0.06 * f64::from(sign);
                if gap == 0.03 {
                    assert_eq!(ray.direction, glam::DVec3::X * f64::from(sign))
                } else if gap == 0.06 {
                    assert!(at_60.length() < 1e-8)
                } else {
                    assert!(at_60.length() > radial.length())
                }
            }
        }
    }
}
#[test]
fn led_normalizes_and_rejects_negative_focus() {
    let mut e = Engine::new();
    let mut a = [-0.27, 0., 0.03, 1., 0.012, 0.03, 0.03, 0.0005];
    e.trace_led(&a, 512., 16.).unwrap();
    assert_eq!(e.walls(), 512);
    assert!((e.energy()[0] - 1.).abs() < 1e-8);
    a[5] = -0.03;
    assert!(e.trace_led(&a, 512., 16.).is_err());
    assert_eq!(e.walls(), 512);
    a[5] = 0.03;
    e.trace_led(&a, 0., 16.).unwrap();
    assert_eq!(e.walls(), 0);
}
#[test]
fn dual_modules_and_white_panel() {
    let mut e = Engine::new();
    let a = [-0.2, 0., 0.03, 1., 0.012, 0.03, 0.03, 0.];
    let b = [0.2, 0.1, 0.03, -1., 0.012, 0.03, 0.03, 0.];
    e.trace_led(&[a, b].concat(), 513., 16.).unwrap();
    assert_eq!(e.walls(), 512);
    assert_eq!(e.energy()[0], 2.);
    assert_eq!(e.energy()[1..3], [1., 1.]);
    assert!(e.trace_led(&a.repeat(9), 512., 16.).is_err());
    e.set_frame(&[0.6, 0.4, 0.02, 0.06]).unwrap();
    e.set_direction(0., 0., -1.).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.hits[2], 0.);
    assert_eq!(e.energy()[5], 1.);
}
#[test]
fn aimed_modules_rotate_the_whole_aperture() {
    let a = [0., 0., 0., 1., 0.012, 0.03, 0.03, 0.];
    let pair = a.repeat(2);
    let dirs = [1., 2., 3., -1., 0., 0.];
    for (i, ray) in Sources::aimed(&pair, &dirs, 128)
        .unwrap()
        .rays()
        .enumerate()
    {
        let d = if i % 2 == 0 {
            glam::DVec3::new(1., 2., 3.).normalize()
        } else {
            -glam::DVec3::X
        };
        assert!(ray.direction.distance(d) < 1e-12);
        assert!(ray.origin.dot(d).abs() < 1e-10);
        assert!(ray.origin.length() < 0.006001);
    }
    let mut e = Engine::new();
    e.trace_aimed(&pair, &dirs, 128., 16.).unwrap();
    assert_eq!(e.energy()[0], 2.);
    for bad in [vec![], vec![0.; 6], vec![f32::NAN; 6]] {
        assert!(e.trace_aimed(&pair, &bad, 128., 16.).is_err());
        assert_eq!(e.energy()[0], 2.)
    }
}

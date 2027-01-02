use super::*;
use glam::DVec3 as V;
use prism::{index, MESH, NM};
use spectral::interface;
fn record(yaw: f64, x: f64, z: f64, material: usize) -> [f32; 11] {
    let t = yaw.to_radians();
    let r = 1. / 12f64.sqrt();
    [
        3.,
        (x + r * t.sin()) as _,
        0.,
        (z + r * t.cos()) as _,
        0.,
        (t / 2.).sin() as _,
        0.,
        (t / 2.).cos() as _,
        1.,
        1.,
        material as _,
    ]
}
fn setup(i: f64, m: usize) -> Engine {
    let mut e = Engine::new();
    e.set_direction(-1., 0., 0.).unwrap();
    e.set_prisms(&record(i - 90., -0.6, 2., m)).unwrap();
    e
}
fn close(a: f64, b: f64, t: f64) {
    assert!((a - b).abs() < t, "{a} != {b}")
}
#[test]
fn boundaries() {
    let d = |a: f64| V::new(a.to_radians().sin(), 0., -a.to_radians().cos());
    let (r, t) = interface(d(0.), V::Z, 1., 1.5);
    assert_eq!(t, Some(d(0.)));
    close(r, 0.04, 1e-14);
    close(1. - r, 0.96, 1e-14);
    close(
        interface(d(30.), V::Z, 1., 1.5)
            .1
            .unwrap()
            .x
            .asin()
            .to_degrees(),
        19.4712,
        1e-4,
    );
    let critical = (1f64 / 1.5).asin().to_degrees();
    close(critical, 41.8103, 1e-4);
    for a in [40., critical - 1e-6, critical] {
        let (r, t) = interface(d(a), V::Z, 1.5, 1.);
        assert!(t.unwrap().is_normalized());
        if a > 41. {
            assert!(r > 0.99)
        }
    }
    for a in [critical + 1e-6, 45.] {
        assert_eq!(interface(d(a), V::Z, 1.5, 1.), (1., None))
    }
    assert_eq!(interface(V::X, V::Z, 1., 1.5).0, 1.);
}
#[test]
fn catalog() {
    for (m, nd, fc, violet) in [
        (1, 1.5168, 0.00805, 1.53376168),
        (2, 1.62004, 0.01705, 1.65954303),
    ] {
        close(index(m, 587.56), nd, 0.0005);
        close(index(m, 486.13) - index(m, 656.27), fc, 0.0005);
        close(index(m, 380.), violet, 0.0005);
        assert!(NM
            .windows(2)
            .all(|w| index(m, w[0].into()) > index(m, w[1].into())))
    }
    assert!(index(2, 380.) - index(2, 700.) > index(1, 380.) - index(1, 700.))
}
#[test]
fn closed_and_outward() {
    let e = setup(52., 1);
    let p = &e.prisms[0];
    let center = p.points.iter().copied().sum::<V>() / 6.;
    let mut edges = vec![];
    for (i, t) in p.triangles.iter().enumerate() {
        let n = p.normals[prism::FACES[i]];
        assert!(n.is_normalized() && n.dot(t.a - center) > 0. && n.dot(t.u.cross(t.v)) > 0.);
        let [a, b, c] = MESH[i];
        edges.extend([(a, b), (b, c), (c, a)])
    }
    for &(a, b) in &edges {
        assert_eq!(edges.iter().filter(|&&x| x == (b, a)).count(), 1)
    }
    close(
        (p.points[0] - p.points[2])
            .angle_between(p.points[1] - p.points[2])
            .to_degrees(),
        60.,
        1e-9,
    );
    let ray = |origin, direction| Ray {
        origin,
        direction,
        rgb: [1.; 3],
        intensity: 1.,
    };
    for (i, n) in p.normals.iter().copied().enumerate() {
        let h = p.hit(ray(center + n * 0.8, -n), &e.room, &[]).unwrap();
        assert_eq!(h.kind, scene::Kind::Glass(i));
        let next = p.hit(ray(h.point, -n), &e.room, &[]).unwrap();
        assert!(next.t > 0.4 && h.kind != next.kind);
        if i >= 2 {
            assert!(p.edge(
                next.point,
                match next.kind {
                    scene::Kind::Glass(j) => j,
                    _ => panic!(),
                }
            ))
        }
    }
}
#[test]
fn scalar_snell_and_minimum() {
    let mut spread = 0.;
    for m in [1, 2] {
        let mut e = setup(52., m);
        e.trace(1., 16.).unwrap();
        let l = &e.stats.light;
        println!("{m} {} {l:?}", e.segments());
        assert_eq!(l.entries, 7);
        assert_eq!(l.dropped, 0);
        assert_eq!(l.edges, 0);
        assert_eq!(
            e.data[..e.active]
                .chunks_exact(10)
                .filter(|v| v[6..9] == [1.; 3])
                .count(),
            1
        );
        close(l.total(), 1., 1e-12);
        assert!(l.max_error < 1e-14 && l.cutoff > 0.);
        for (j, nm) in NM.into_iter().enumerate() {
            let n = index(m, nm.into());
            let inside = (52f64.to_radians().sin() / n).asin();
            let out = (n * (60f64.to_radians() - inside).sin())
                .asin()
                .to_degrees();
            close(l.bands[j][0], 52. + out - 60., 0.01);
            assert!(l.bands[j][1] > 0.1);
            let leg = e.data[..e.active]
                .chunks_exact(10)
                .find(|v| v[6..9] == prism::RGB[j] && v[9] > 0.13)
                .unwrap();
            let p = &e.prisms[0];
            let exit = Vec3::from_slice(&leg[3..]).as_dvec3();
            close((exit - p.points[2]).dot(p.normals[4]), 0., 1e-5);
            close(exit.y, 0., 1e-7);
            let a = (n / 2.).asin().to_degrees();
            let mut min = setup(a, m);
            min.trace(1., 16.).unwrap();
            close(min.stats.light.bands[j][0], 2. * a - 60., 0.01)
        }
        let angle = l.bands[0][0] - l.bands[6][0];
        assert!(angle > spread);
        spread = angle;
        let old = e.data.clone();
        let diag = e.diagnostics();
        e.trace(1., 16.).unwrap();
        assert_eq!(old, e.data);
        assert_eq!(diag, e.diagnostics());
    }
}
#[test]
fn tir_and_budget() {
    let mut e = setup(25., 1);
    e.trace(1., 16.).unwrap();
    let l = &e.stats.light;
    assert!(l.tir >= 7 && l.exits >= 7 && l.entries == 7);
    close(l.total(), 1., 1e-12);
    let scene = spectral::Scene {
        room: &e.room,
        mirrors: &[],
        prisms: &e.prisms,
        limit: 16,
        budget: 1,
        fine: None,
    };
    let s = scene
        .run(
            &mut e.work,
            Sources::manual(
                Ray {
                    origin: e.source.as_dvec3(),
                    direction: -V::X,
                    rgb: [1.; 3],
                    intensity: 1.,
                },
                2,
            ),
            tracing::Output {
                buffers: None,
                weight: 1.,
            },
        )
        .unwrap();
    assert_eq!(s.light.dropped, 28);
    assert_eq!(s.walls, 0);
    close(s.light.budget, 2., 1e-12);
    e.trace(1., 1.).unwrap();
    assert!(e.stats.light.depth > 0.9);
    close(e.stats.light.total(), 1., 1e-12)
}
#[test]
fn mirrors_before_and_after() {
    let mut e = Engine::new();
    e.set_mirrors(&[1., 0., 0., 1.7, 0., 0.38268343, 0., 0.92387953, 1., 1., 0.9])
        .unwrap();
    e.set_prisms(&record(142., 1., 1.7, 1)).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.light.entries, 7);
    close(e.stats.light.absorption, 0.1, 1e-6);
    let mut e = setup(52., 1);
    e.set_mirrors(&[1., -2., 0., 3.5, 0., 1., 0., 0., 1.9, 1., 0.8])
        .unwrap();
    e.trace(1., 16.).unwrap();
    assert!(e.stats.light.absorption > 0.15);
    close(e.stats.light.total(), 1., 1e-12)
}
#[test]
fn reject_edits_and_remove() {
    let mut e = setup(52., 1);
    e.trace(1., 16.).unwrap();
    let good = record(-38., -0.6, 2., 1);
    for (i, x) in [
        (0, 0.1),
        (1, 3.),
        (2, f32::NAN),
        (7, 0.),
        (8, 0.),
        (9, -1.),
        (10, 3.),
    ] {
        let mut bad = good;
        bad[i] = x;
        assert!(e.set_prisms(&bad).is_err())
    }
    assert!(e.set_prisms(&[good, good].concat()).is_err());
    assert!(e.set_source(good[1], 0., good[3]).is_err());
    assert!(e
        .set_mirrors(&[1., good[1], 0., good[3], 0., 0., 0., 1., 2., 1., 1.])
        .is_err());
    assert!(e
        .set_mirrors(&[3., 1., 0., 1., 0., 0., 0., 1., 1., 1., 1.])
        .is_err());
    assert!(e.set_room(&[-0.5, -2., 0., 3., 2., 4.]).is_err());
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.light.entries, 7);
    e.set_prisms(&[]).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.segments(), 1);
    assert_eq!(e.stats.light.wall, 1.);
    assert_eq!(e.stats.light.entries, 0);
    assert_eq!(e.stats.light.bands, [[0.; 2]; 7]);
}
#[test]
fn reentry_keeps_band_and_real_budget_is_bounded() {
    let mut e = setup(52., 1);
    // Send primary exits back toward the same face, normal near (sin 129°,0,cos 129°).
    e.set_mirrors(&[4., -1.6, 0., 2.95, 0., 0.9025853, 0., 0.4305111, 1., 1., 1.])
        .unwrap();
    e.trace(1., 16.).unwrap();
    let l = &e.stats.light;
    assert_eq!(l.entries, 14);
    assert!(l.dropped > 0 && l.budget > 0.);
    assert_eq!(e.segments(), 64);
    close(l.total(), 1., 1e-12);
    let mut e = setup(25., 1);
    let ptr = e.ptr_bytes();
    e.trace(2000., 16.).unwrap();
    assert_eq!(e.segments(), 128000);
    assert_eq!(e.active_floats(), 1280000);
    super::solar_tests::check(&e);
    close(e.stats.light.total(), 2000., 1e-6);
    assert_eq!(ptr, e.ptr_bytes());
}
#[test]
fn lattice_and_contact() {
    let mut e = Engine::new();
    let mut a = record(0., 0., 2., 1);
    a[1] = 0.3911111;
    a[3] = 2.;
    a[8] = 0.1;
    e.set_prisms(&a).unwrap();
    e.trace(1., 16.).unwrap();
    let prev = e.data.clone();
    assert!(e.trace(2., 16.).is_err());
    assert_eq!(prev, e.data);
    let m = [
        1.,
        a[1],
        0.,
        2. - 0.1 / 12f32.sqrt(),
        0.,
        0.,
        0.,
        1.,
        1.,
        1.,
        1.,
    ];
    assert!(e.set_mirrors(&m).is_err());
    e.set_prisms(&[]).unwrap();
    e.set_mirrors(&m).unwrap();
    assert!(e.set_prisms(&a).is_err());
}
#[test]
fn cap_crossing_and_ambiguous_edge() {
    let mut e = Engine::new();
    e.set_source(0., 1., 2.).unwrap();
    e.set_direction(0., -1., 0.).unwrap();
    let a = [3., 0., 0., 2., 0., 0., 0., 1., 1., 1., 1.];
    e.set_prisms(&a).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.light.entries, 7);
    assert!(e.stats.light.bands.iter().all(|b| b[0] < 1e-6 && b[1] > 0.));
    e.set_source(0., 0., 3.).unwrap();
    e.set_direction(0., 0., -1.).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.light.edges, 1);
    assert_eq!(e.stats.light.edge, 1.);
    assert_eq!(e.hit_active_floats(), 0);
    assert_eq!(e.segments(), 1);
    e.set_prisms(&[]).unwrap();
    e.set_source(0., 0., 2.).unwrap();
    e.set_mirrors(&[
        1., 0., 0., 0., 0., 0., 0., 1., 1., 1., 1., 2., 0., 0., 3., 0., 1., 0., 0., 1., 1., 1.,
    ])
    .unwrap();
    e.trace(2000., 16.).unwrap();
    assert_eq!(e.segments(), 34000);
}

#[test]
fn lisbon_primary_wall_intercepts() {
    // Scalar construction in the sun/left plane, independent of mesh intersections.
    let h = 27.8646813566_f64.to_radians();
    let incident = 52_f64.to_radians();
    let apex = 60_f64.to_radians();
    let mut spreads = vec![];
    let mut e = Engine::new();
    e.set_solar_mode(true);
    for m in [1, 2] {
        e.set_prisms(&[
            3.,
            0.92252089,
            -0.01783643,
            2.07477268,
            -0.10554922,
            -0.87235218,
            0.21640797,
            0.42547459,
            1.,
            1.,
            m as f32,
        ])
        .unwrap();
        e.trace_solar(&[1.15, 1., 0.018, 0.12], 0., -h.sin(), -h.cos(), 1., 16.)
            .unwrap();
        let d = e.diagnostics();
        let hits = &e.hits[..e.hit_active_floats()];
        for (i, nm) in NM.into_iter().enumerate() {
            let n = index(m, nm.into());
            let r = (incident.sin() / n).asin();
            let theta = incident - r;
            let deviation = incident + (n * (apex - r).sin()).asin() - apex;
            let leg = 1.5 / 12f64.sqrt() / (apex - r).cos();
            let remaining = 4.1 / h.cos() - 2. - leg * theta.cos();
            let x = 1.15 - leg * theta.sin() - remaining * deviation.tan();
            let hit = hits
                .chunks_exact(10)
                .filter(|p| p[8] == nm as f32)
                .max_by(|a, b| a[6].total_cmp(&b[6]))
                .unwrap();
            assert_eq!(hit[7], 4.);
            close(hit[0] as f64, x, 0.001);
            close(hit[1] as f64, 1. - 4.1 * h.tan(), 0.001);
            close(hit[2] as f64, -0.1, 0.001);
            close(d[13 + i * 2], deviation.to_degrees(), 0.01);
            close(d[14 + i * 2], hit[6] as f64, 1e-9);
        }
        spreads.push(d[13] - d[25]);
    }
    assert!(spreads[1] > spreads[0]);
}
#[test]
fn profile_geometry_and_power() {
    for (code, angle) in [(0., 60.), (1., 45.), (2., 30.)] {
        let mut e = setup(52., 1);
        let mut a = record(-38., -0.6, 2., 1).to_vec();
        a.push(code);
        e.set_prisms(&a).unwrap();
        let p = &e.prisms[0].points;
        close(
            (p[2] - p[0]).angle_between(p[1] - p[0]).to_degrees(),
            angle,
            1e-8,
        );
        close(
            (p.iter().copied().sum::<V>() / 6. - glam::Vec3::from_slice(&a[1..]).as_dvec3())
                .length(),
            0.,
            1e-9,
        );
        e.trace(1., 16.).unwrap();
        close(e.stats.light.total(), 1., 1e-7);
        a[11] = 3.;
        assert!(e.set_prisms(&a).is_err());
    }
}
#[test]
fn frame_absorbs_without_publishing_wall_impacts() {
    let mut e = Engine::new();
    e.set_direction(0., 0., -1.).unwrap();
    e.set_frame(&[0.6, 0.4, 0.025, 0.06]).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.walls, 1);
    e.set_source(0.31, 0., 2.).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.walls, 0);
    close(e.stats.light.absorption, 1., 1e-9);
    e.set_source(0., 0., 0.03).unwrap();
    e.set_direction(1., 0., 0.).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.walls, 0);
    assert!(e.set_frame(&[6., 4., 0.1, 0.05]).is_err());
    e.set_frame(&[]).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(e.stats.walls, 1);
}
#[test]
fn chained_glass_preserves_bands_and_uses_each_material() {
    let mut e = Engine::new();
    e.set_source(0., 1.5, 1.).unwrap();
    e.set_direction(0., -1., 0.).unwrap();
    let a = [3., 0., 0.8, 1., 0., 0., 0., 1., 0.5, 0.3, 1., 0.];
    let mut b = [5., 0., 0., 1., 0., 0., 0., 1., 0.5, 0.3, 2., 1.];
    let trace = |e: &mut Engine, b: [f32; 12]| {
        e.set_prisms(&[a, b].concat()).unwrap();
        e.trace(1., 16.).unwrap();
        assert!(e.stats.light.entries >= 14);
        assert!(e.stats.light.exits >= 14);
        close(e.stats.light.total(), 1., 1e-9);
        e.data[..e.active].to_vec()
    };
    let legs = trace(&mut e, b);
    e.set_prisms(&[b, a].concat()).unwrap();
    e.trace(1., 16.).unwrap();
    assert_eq!(&legs, e.data[..e.active].as_ref());
    b[10] = 1.;
    assert_ne!(legs, trace(&mut e, b));
    b[2] = 0.8;
    assert!(e.set_prisms(&[a, b].concat()).is_err());
    assert_eq!(e.prisms.len(), 2);
    b[2] = 0.;
    b[0] = 3.;
    assert!(e.set_prisms(&[a, b].concat()).is_err());
    assert!(e.set_prisms(&a.repeat(17)).is_err());
}

const LED: [f32; 8] = [0., 0., 2., 1., 0.01, 0.02, 0.02, 0.];
const AIM: [f32; 3] = [-1., 0., 0.];

#[test]
fn fine_led_spectrum_and_legacy_replay() {
    let weights = spectral::white_led();
    close(weights.iter().sum(), 1., 1e-14);
    assert!(weights.iter().all(|&w| w > 0.));
    assert!(weights[5] > weights[9] && weights[17] > weights[9]);
    for material in [1, 2] {
        let mut e = setup(52., material);
        e.trace_aimed(&LED, &AIM, 1., 16.).unwrap();
        let old = e.hits[..e.hit_active_floats()].to_vec();
        let old_diagnostics = e.diagnostics();
        let ptrs = (e.ptr_bytes(), e.hit_ptr_bytes());
        e.trace_fine(&LED, &AIM, 1., 16.).unwrap();
        assert_eq!(e.stats.light.entries, 31);
        assert!(e.segments() > 64 && e.segments() <= 320);
        close(e.stats.light.total(), 1., 1e-12);
        assert_eq!(e.diagnostics().len(), 27);
        assert_eq!(e.stats.light.bands[0], [0.; 2]);
        let mut powers = [0.; 31];
        let mut primary = [0f64; 31];
        for hit in e.hits[..e.hit_active_floats()].chunks_exact(10) {
            let nm = hit[8] as usize;
            assert!((400..=700).contains(&nm) && nm % 10 == 0);
            let band = (nm - 400) / 10;
            powers[band] += f64::from(hit[6]);
            primary[band] = primary[band].max(f64::from(hit[6]));
            if let Some(k) = NM.iter().position(|&v| usize::from(v) == nm) {
                assert_eq!(hit[3..6], prism::RGB[k]);
                close(
                    e.stats.light.bands[k][0],
                    old_diagnostics[13 + 2 * k],
                    1e-10,
                );
            }
        }
        // Compare the unpruned primary to two analytic Schlick transmissions.
        for (j, weight) in weights.into_iter().enumerate() {
            let n = index(material, (400 + 10 * j) as f64);
            let angle = 52f64.to_radians();
            let internal = 60f64.to_radians() - (angle.sin() / n).asin();
            let exit = (internal.sin() * n).asin();
            let r0 = ((1. - n) / (1. + n)).powi(2);
            let trans = |a: f64| (1. - r0) * (1. - (1. - a.cos()).powi(5));
            close(primary[j], weight * trans(angle) * trans(exit), 1e-8);
            assert!(powers[j] <= weight + 1e-8);
        }
        close(powers.iter().sum(), e.stats.light.wall, 1e-7);
        e.trace_aimed(&LED, &AIM, 1., 16.).unwrap();
        assert_eq!(e.hits[..e.hit_active_floats()], old);
        assert_eq!(e.diagnostics(), old_diagnostics);
        assert_eq!(ptrs, (e.ptr_bytes(), e.hit_ptr_bytes()));
    }
}

#[test]
fn fine_led_interleaving_and_limits() {
    let mut e = setup(52., 1);
    let mut lamps = LED.repeat(8);
    for (i, lamp) in lamps.chunks_exact_mut(8).enumerate() {
        lamp[0] = i as f32 * 0.01;
    }
    let dirs = AIM.repeat(8);
    e.trace_fine(&lamps, &dirs, 400., 16.).unwrap();
    assert_eq!(e.sources(), 400);
    assert_eq!(e.energy()[0], 8.);
    close(e.stats.light.total(), 8., 1e-9);
    assert_eq!(e.stats.light.entries, 400 * 31);
    let mut launches = e.data[..e.active]
        .chunks_exact(10)
        .filter(|leg| leg[6..9] == [1.; 3]);
    for i in 0..400 {
        close(
            launches.next().unwrap()[0].into(),
            lamps[(i % 8) * 8].into(),
            1e-8,
        );
    }
    assert!(launches.next().is_none());
    let old = e.diagnostics();
    for count in [401., 7., 8.5, f64::NAN] {
        assert!(e.trace_fine(&lamps, &dirs, count, 16.).is_err());
    }
    assert!(e
        .trace_fine(&LED.repeat(9), &AIM.repeat(9), 9., 16.)
        .is_err());
    assert!(e.trace_fine(&lamps, &AIM, 8., 16.).is_err());
    assert_eq!(old, e.diagnostics());
    e.trace_fine(&lamps, &dirs, 15., 1.).unwrap();
    assert_eq!(e.sources(), 8);
    assert!(e.stats.light.depth > 7.);
    close(e.stats.light.total(), 8., 1e-10);
    e.trace_fine(&lamps, &dirs, 0., 16.).unwrap();
    assert_eq!(e.energy()[0], 0.);
}

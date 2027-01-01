use crate::{
    prism::{Prism, RGB},
    scene::*,
    tracing::{offset, reflect, Stats},
    STRIDE,
};
use glam::DVec3 as V;
use std::{cmp::Ordering, collections::BinaryHeap};
const FLOOR: f64 = 0.0001;
pub const BUDGET: usize = 64;
const PENDING: usize = 14 + BUDGET - 1;
#[derive(Default, Debug, PartialEq)]
pub struct Ledger {
    pub wall: f64,
    pub back: f64,
    pub absorption: f64,
    pub cutoff: f64,
    pub depth: f64,
    pub budget: f64,
    pub edge: f64,
    pub entries: usize,
    pub exits: usize,
    pub tir: usize,
    pub dropped: usize,
    pub edges: usize,
    pub max_error: f64,
    pub bands: [[f64; 2]; 7],
}
impl Ledger {
    pub fn total(&self) -> f64 {
        self.wall + self.back + self.absorption + self.cutoff + self.depth + self.budget + self.edge
    }
}
// Source identity is the outer loop index: queues never mix sources.
#[derive(Clone, Copy)]
struct Path {
    ray: Ray,
    power: f64,
    band: Option<usize>,
    medium: Option<u32>,
    depth: usize,
    surface: u32,
    serial: usize,
}
impl Ord for Path {
    fn cmp(&self, other: &Self) -> Ordering {
        let key = |p: &Self| (p.band, p.surface, p.serial);
        self.power
            .total_cmp(&other.power)
            .then_with(|| key(other).cmp(&key(self)))
    }
}
impl PartialOrd for Path {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}
impl PartialEq for Path {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == Ordering::Equal
    }
}
impl Eq for Path {}
#[derive(Default)]
pub struct Work(BinaryHeap<Path>);
impl Work {
    pub fn new() -> Self {
        Self(BinaryHeap::with_capacity(PENDING))
    }
    fn push(&mut self, p: Path, s: &mut Stats) -> Result<(), String> {
        if p.power == 0. {
            return Ok(());
        }
        if p.power < FLOOR {
            s.cutoffs += 1;
            s.light.cutoff += p.power;
            return Ok(());
        }
        if self.0.len() >= PENDING {
            return Err("Pending bound exceeded".into());
        }
        self.0.push(p);
        Ok(())
    }
}
// N opposes d. None denotes TIR, not a zero-power critical transmission.
pub fn interface(d: V, n: V, from: f64, to: f64) -> (f64, Option<V>) {
    let c = (-d.dot(n)).clamp(0., 1.);
    let eta = from / to;
    let k = 1. - eta * eta * (1. - c * c);
    if k < -1e-12 {
        return (1., None);
    }
    let ct = k.max(0.).sqrt();
    let transmission = (eta * d + (eta * c - ct) * n).normalize();
    let r0 = ((from - to) / (from + to)).powi(2);
    let cosine = if from > to { ct } else { c };
    (
        (r0 + (1. - r0) * (1. - cosine).powi(5)).clamp(0., 1.),
        Some(transmission),
    )
}
pub struct Scene<'a> {
    pub room: &'a Room,
    pub mirrors: &'a [Quad],
    pub prism: &'a Prism,
    pub limit: usize,
    pub budget: usize,
}
impl Scene<'_> {
    pub fn run(
        &self,
        work: &mut Work,
        source: Ray,
        count: usize,
        mut emit: impl FnMut(usize, [f32; STRIDE]),
    ) -> Result<Stats, String> {
        let mut s = Stats {
            sources: count,
            ..Default::default()
        };
        for i in 0..count {
            let start = s.segments;
            let before = s.light.total();
            let mut serial = 0;
            work.0.clear();
            work.0.push(Path {
                ray: Ray {
                    origin: source.origin + offset(i, count),
                    ..source
                },
                power: 1.,
                band: None,
                medium: None,
                depth: 0,
                surface: 0,
                serial,
            });
            while s.segments - start < self.budget {
                let Some(p) = work.0.pop() else { break };
                let d = p.ray.direction;
                let h = self
                    .prism
                    .hit(p.ray, self.room, self.mirrors)
                    .ok_or("Missing boundary")?;
                if p.medium.is_some() && !matches!(h.kind, Kind::Glass(_)) {
                    return Err("Missing glass exit".into());
                }
                let a = p.ray.origin.as_vec3();
                let b = h.point.as_vec3();
                let [r, g, blue] = p.band.map_or([1.; 3], |j| RGB[j]);
                emit(
                    s.segments,
                    [a.x, a.y, a.z, b.x, b.y, b.z, r, g, blue, p.power as f32],
                );
                s.segments += 1;
                match h.kind {
                    Kind::Wall => {
                        s.walls += 1;
                        s.light.wall += p.power;
                        continue;
                    }
                    Kind::Mirror(_) if d.dot(h.normal) >= 0. => {
                        s.backs += 1;
                        s.light.back += p.power;
                        continue;
                    }
                    _ => {}
                }
                if p.depth >= self.limit {
                    s.limits += 1;
                    s.light.depth += p.power;
                    continue;
                }
                let reflected = reflect(d, h.normal);
                let mut child = |direction, power, band, medium| {
                    serial += 1;
                    Path {
                        ray: Ray {
                            origin: h.point,
                            direction,
                            ..p.ray
                        },
                        power,
                        band,
                        medium,
                        depth: p.depth + 1,
                        surface: h.surface_id,
                        serial,
                    }
                };
                if let Kind::Mirror(rho) = h.kind {
                    let power = p.power * rho as f64;
                    s.light.absorption += p.power - power;
                    s.reflections += 1;
                    work.push(child(reflected, power, p.band, p.medium), &mut s)?;
                    continue;
                }
                let Kind::Glass(face) = h.kind else {
                    unreachable!()
                };
                if self.prism.edge(h.point, face) {
                    s.light.edge += p.power;
                    s.light.edges += 1;
                    continue;
                }
                let entering = d.dot(h.normal) < 0.;
                if entering != p.medium.is_none() {
                    return Err("Inconsistent medium".into());
                }
                let normal = if entering { h.normal } else { -h.normal };
                let bands = p.band.map_or(0..7, |j| j..j + 1);
                let incident = p.power / bands.len() as f64;
                for j in bands {
                    let n = self.prism.indices[j];
                    let (from, to) = if entering { (1., n) } else { (n, 1.) };
                    let (r, transmit) = interface(d, normal, from, to);
                    let rp = incident * r;
                    let tp = incident * (1. - r);
                    let err = (rp + tp - incident).abs();
                    if !err.is_finite() || err > 1e-12 {
                        return Err("Interface energy mismatch".into());
                    }
                    s.light.max_error = s.light.max_error.max(err);
                    if rp > 0. {
                        s.reflections += 1;
                        work.push(child(reflected, rp, Some(j), p.medium), &mut s)?;
                    }
                    if let Some(t) = transmit {
                        if tp == 0. {
                            continue;
                        }
                        if entering {
                            s.light.entries += 1
                        } else {
                            s.light.exits += 1;
                            if i == 0 && tp > s.light.bands[j][1] {
                                s.light.bands[j] = [
                                    t.dot(source.direction).clamp(-1., 1.).acos().to_degrees(),
                                    tp,
                                ]
                            }
                        }
                        work.push(
                            child(t, tp, Some(j), entering.then_some(self.prism.id)),
                            &mut s,
                        )?;
                    } else {
                        s.light.tir += 1
                    }
                }
            }
            s.light.dropped += work.0.len();
            while let Some(p) = work.0.pop() {
                s.light.budget += p.power
            }
            let delta = s.light.total() - before - 1.;
            if !delta.is_finite() || delta.abs() > 1e-6 {
                return Err("Source energy mismatch".into());
            }
        }
        Ok(s)
    }
}

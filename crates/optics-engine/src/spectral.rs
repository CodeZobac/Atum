use crate::{
    prism::{Prism, NM, RGB},
    scene::*,
    sources::Sources,
    tracing::{reflect, Output, Stats},
};
use glam::DVec3 as V;
use std::{cmp::Ordering, collections::BinaryHeap};
const FLOOR: f64 = 0.0001;
pub const BUDGET: usize = 64;
pub const FINE_MAX: usize = 400;
pub const FINE_BUDGET: usize = 320;
pub const FINE_BANDS: usize = 31;
const _: () = assert!(FINE_MAX * FINE_BUDGET <= crate::CAP);
// First split can enqueue two children per band; later legs add at most one net.
const PENDING: usize = 2 * FINE_BANDS + FINE_BUDGET - 1;

pub fn fine_nm(j: usize) -> u16 {
    400 + 10 * j as u16
}

/// Approximate phosphor-converted white LED, not a calibrated lamp measurement.
/// Gaussian blue pump (450 nm) + broad phosphor (570 nm), sampled at equal
/// 10 nm intervals and normalized to unit radiant power, not luminous flux.
pub fn white_led() -> [f64; FINE_BANDS] {
    let weights: [f64; FINE_BANDS] = std::array::from_fn(|j| {
        let nm = f64::from(fine_nm(j));
        let gaussian = |peak: f64, sigma: f64| (-0.5 * ((nm - peak) / sigma).powi(2)).exp();
        gaussian(450., 14.) + 0.72 * gaussian(570., 60.)
    });
    let sum = weights.iter().sum::<f64>();
    weights.map(|w| w / sum)
}

// Interpolate the existing display palette only; dispersion uses actual nm.
fn fine_color(j: usize) -> (u16, [f32; 3]) {
    let nm = fine_nm(j);
    let hi = NM.partition_point(|&v| v < nm);
    let lo = hi - 1;
    let t = f32::from(nm - NM[lo]) / f32::from(NM[hi] - NM[lo]);
    (
        nm,
        std::array::from_fn(|c| (1. - t) * RGB[lo][c] + t * RGB[hi][c]),
    )
}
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
    pub prisms: &'a [Prism],
    pub limit: usize,
    pub budget: usize,
    pub fine: Option<&'a [f64; FINE_BANDS]>,
}
impl Scene<'_> {
    pub fn run(
        &self,
        work: &mut Work,
        sources: Sources,
        mut output: Output,
    ) -> Result<Stats, String> {
        let mut s = Stats {
            sources: sources.count,
            ..Default::default()
        };
        for (i, source) in sources.rays().enumerate() {
            let start = s.segments;
            let before = s.light.total();
            let mut serial = 0;
            work.0.clear();
            work.0.push(Path {
                ray: source,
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
                let h = if let Some(id) = p.medium {
                    // Solids cannot intersect: while in glass only its own exit is reachable.
                    let g = self
                        .prisms
                        .iter()
                        .find(|g| g.id == id)
                        .ok_or("Unknown medium")?;
                    g.nearer(p.ray, None).ok_or("Missing glass exit")?
                } else {
                    let boundary = crate::intersection::nearest(p.ray, self.room, self.mirrors);
                    self.prisms
                        .iter()
                        .fold(boundary, |best, g| g.nearer(p.ray, best))
                        .ok_or("Missing boundary")?
                };
                let color = p.band.map(|j| {
                    if self.fine.is_some() {
                        fine_color(j)
                    } else {
                        (NM[j], RGB[j])
                    }
                });
                output.leg(&mut s, i, p.ray, &h, color, p.power)?;
                match h.kind {
                    Kind::Wall | Kind::Frame => continue,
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
                let glass = self
                    .prisms
                    .iter()
                    .find(|g| g.id == h.surface_id)
                    .ok_or("Unknown glass")?;
                if glass.edge(h.point, face) {
                    s.light.edge += p.power;
                    s.light.edges += 1;
                    continue;
                }
                let entering = d.dot(h.normal) < 0.;
                if entering != p.medium.is_none() {
                    return Err("Inconsistent medium".into());
                }
                let normal = if entering { h.normal } else { -h.normal };
                let indices: &[f64] = if self.fine.is_some() {
                    &glass.fine_indices
                } else {
                    &glass.indices
                };
                let bands = p.band.map_or(0..indices.len(), |j| j..j + 1);
                for j in bands {
                    let incident = match (p.band, self.fine) {
                        (Some(_), _) => p.power,
                        (None, Some(weights)) => p.power * weights[j],
                        (None, None) => p.power / indices.len() as f64,
                    };
                    let n = indices[j];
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
                            // Keep diagnostic slots at their legacy wavelengths.
                            // Fine mode has no 380 nm sample, so that pair stays zero.
                            if i == 0 {
                                let nm = if self.fine.is_some() {
                                    fine_nm(j)
                                } else {
                                    NM[j]
                                };
                                if let Some(k) = NM
                                    .iter()
                                    .position(|&v| v == nm)
                                    .filter(|&k| tp > s.light.bands[k][1])
                                {
                                    s.light.bands[k] = [
                                        t.dot(source.direction).clamp(-1., 1.).acos().to_degrees(),
                                        tp,
                                    ];
                                }
                            }
                        }
                        work.push(child(t, tp, Some(j), entering.then_some(glass.id)), &mut s)?;
                    } else {
                        s.light.tir += 1
                    }
                }
            }
            s.light.dropped += work.0.len();
            while let Some(p) = work.0.pop() {
                s.light.budget += p.power
            }
            s.check_source(before)?;
        }
        s.finish(sources.weight)
    }
}

# Direct sunlight in a fixed room

Select **Solar → Sun → prism**, choose F2, hide **Beams**, then **Inspect**. Compare 12:30 and 13:00 without resetting. The reference camera is a shortcut to the receiving wall, not a tracker. Orbit away to see secondary paths. **Reset** returns to the active mode’s first scene.

```text
Side view (+X into page)
 +Y   ceiling y=2
  ↑   │ board z=0                   │ window plane z=4
      │                       ↙     │ (cx,cy)
      │               prism         │
      │      ↙                      │
      │ •                           │
      └──────── floor y=−2 ─────────┘ → +Z, bearing B
    z=−0.1
```

+X is west when +Z is north (in this side view +X goes into the page). Enter latitude ±90°, longitude ±180° east positive, local date and minute, and an IANA zone. [Temporal](https://tc39.es/proposal-temporal/docs/zoneddatetime.html) via `@js-temporal/polyfill@0.5.1` rejects ambiguous and nonexistent times instead of choosing one. This includes 01:30 in Lisbon on 28 March and 31 October 2027. The resolved offset and UTC instant are displayed. [SunCalc 2.1.4](https://www.npmjs.com/package/suncalc/v/2.1.4) returns apparent altitude h and clockwise azimuth A from true north, **degrees**, unlike v1. B is the board’s room-facing normal (+Z), also the opposite window’s outward bearing. Enter the opposite normal and use +180° once if needed.

With Δ=A−B, propagation is `(cos h sin Δ, −sin h, −cos h cos Δ)`. There is no aiming or second rotation. Zero samples, h≤0 and −dz≤10⁻⁷ each produce an empty frame. An invalid edit is different: the last valid frame remains with an alert.

## Independent reference

Lisbon (38.7223, −9.1393). [NREL SPA via pvlib 0.13.0](https://pvlib-python.readthedocs.io/en/v0.13.0/reference/generated/pvlib.solarposition.spa_python.html), sea level, 101325 Pa, 12 °C, ΔT 67 s, standard refraction enabled, apparent elevation and clockwise true azimuth. Reproduce with `pvlib.solarposition.spa_python(pd.to_datetime(['2027-12-21T12:30Z','2027-06-21T09:00Z']),38.7223,-9.1393)`. Maximum difference below 0.009° here; not a horizon accuracy claim.

| UTC | Local | SPA A / h | SunCalc A / h |
|---|---|---|---|
|2027-12-21 12:30|12:30 +00:00|178.833581 / 27.862509|178.824799 / 27.864681|
|2027-06-21 09:00|10:00 +01:00|91.713691 / 41.602063|91.708847 / 41.598528|

## Apparatus (metres)

All solar presets start at the first instant, B=178.8247991466°, 200 samples. Window only: centre (0,1,4), width 0.8, height 0.6. Mirror: same window, +Z normal, centre (0,−0.058,2), 1×1, reflectivity 0.9. Inspect the +Z wall from inside to see the return. The transparent-looking aperture is input only; all six surfaces absorb incoming paths.

Prism: narrow 0.018×0.12 window centred at (1.15,1,4). One metre side and extrusion. Rotate the manual 52° arrangement by −90° about Y then −27.8646813566° about X (net XYZ Euler pitch −27.8646813566°, yaw −128°, roll 0). Entry midpoint 2 m along the centre ray, centroid (0.92252089,−0.01783643,2.07477268). The extra distance reduces the downstream footprint; even at 2 m with a centred window the F2 violet hit clipped −X at z≈−0.072. Translating window and glass together by +1.15 m keeps the seven primaries on −Z for both grades. Changing time never changes this transform.

For the centre ray, `lisbon_primary_wall_intercepts` reconstructs each primary without mesh intersections: r=asin(sin 52°/n), internal turn θ=52°−r, internal length L=(1.5/√12)/cos(60°−r), deviation D=52°+asin(n sin(60°−r))−60°. Wall X = 1.15−L sin θ−(4.1/cos h−2−L cos θ)tan D. Strongest hit per wavelength, not the first reflected secondary: H-K9L red to violet X≈−0.751 to −0.867 m; F2 red to violet X≈−1.420 to −1.891 m. All at Y≈−1.168 m. Tests require <1 mm and <0.01° with identical fitted indices.

## Rendering limits

A single [instanced interleaved buffer](https://threejs.org/docs/#api/en/core/InstancedInterleavedBuffer) drives oriented quads. Inward winding, depth testing, an opaque inside-only shell and a 1 mm render bias keep marks on the receiving face. Additive kernel `3(1−(r/R)²)²/(πR²)` inside radius R integrates to one on an unclipped plane. Face edges clip rather than redistribute energy. Pixel sampling, saturation, finite display precision and the seven illustrative RGB tints affect appearance; use the ledger for comparisons. Exposure and radius never alter physics. Unit direct-normal illumination, no lux calibration, weather, sky, solar disc, exterior occlusion, glazing or room interreflection. See [buffer contract](contract.md) and [measurements](validation.md).

# Two reference glasses, not a crystal calibration

Sources: [CDGM H-K9L](https://www.cdgmgd.com/webapp/pdf/H-K9L.pdf) and [SCHOTT F2](https://media.schott.com/api/public/content/4c96933ddb2a4a06adf062d635f0b35d?v=1cf0e068), refractive index tables and dispersion constants. Air is 1; use relative indices. No absorption, polarization, coatings or temperature correction.

## Reproduction

Run `python docs/fit.py` with NumPy. The script includes both complete input arrays for the fit and checks, using each supplier's own rounded wavelengths. Entries below are **nm : relative index**. Hold out C, F and g; the outer i and r lines bracket the simulated range.

|Line|H-K9L|F2|
|---|---|---|
|r|706.52 : 1.512901|706.5 : 1.61227|
|C (test)|656.27 : 1.514326|656.3 : 1.61503|
|C′|643.85 : 1.514723|643.8 : 1.61582|
|He-Ne|632.8 : 1.515092|632.8 : 1.61656|
|D|589.29 : 1.516728|589.3 : 1.61989|
|d|587.56 : 1.516800|587.6 : 1.62004|
|e|546.07 : 1.518721|546.1 : 1.62408|
|F (test)|486.13 : 1.522376|486.1 : 1.63208|
|F′|479.99 : 1.522830|480.0 : 1.63310|
|g (test)|435.83 : 1.526690|435.8 : 1.64202|
|h|404.66 : 1.530251|404.7 : 1.65064|
|i|365.01 : 1.536288|365.0 : 1.66623|

Unweighted least squares, nine training rows, `x = 1/(nm × 0.001)²`, `n = A + Bx + Cx²`. B in µm² and C in µm⁴. Coefficients below are the full f64 decimal representations used by Rust. The engine converts once per sample when caching the prism.

|Grade|A|B|C|
|---|---:|---:|---:|
|H-K9L|1.5045504724566061|0.004208889288148927|1.887250142902347e-6|
|F2|1.5971789453787706|0.007036336603683363|0.00028649510793725945|

The tabulated F−C differences are 0.008050 and 0.017050. Independently evaluate supplier Sellmeier constants with `s = λ²` in µm² and `n² = 1 + Σ Bᵢ s/(s−Cᵢ)` (CDGM calls these K and L). This includes 380 nm, which is **not** an index row. Transmission percentages are not indices.

|Absolute check|H-K9L|F2|
|---|---:|---:|
|Maximum training / all table lines|0.00008882|0.00018085|
|C / F / g held out|0.00000708 / 0.00001822 / 0.00007092|0.00002902 / 0.00000809 / 0.00015029|
|380 nm supplier → fit|1.53376168 → 1.53378841|1.65954303 → 1.65964691|
|Max error vs supplier, 380…700 nm at 1 nm|0.00007801|0.00019626|

Both sampled maxima are below 0.0005. This is not a bound on manufacturing variation or on other grades sold as K9.

## Illustrative colour

One seventh of incident power per band, not a solar distribution. Start with violet, blue, cyan, green, yellow, orange, red hue anchors (273°, 234°, 180°, 115.2°, 52.2°, 14.4°, 0°). Use the six-sector HSV ramp at saturation and value 1 **in linear channels**, so each peak is 1. These are chosen for identification, not CIE colour matching. The shader multiplies by power and display exposure, then converts for the display. Additive overlaps can saturate. Never infer power or wavelength from pixels.

|nm|linear RGB|
|---:|---|
|380|0.55, 0, 1|
|450|0, 0.10, 1|
|490|0, 1, 1|
|530|0.08, 1, 0|
|580|1, 0.87, 0|
|620|1, 0.24, 0|
|700|1, 0, 0|

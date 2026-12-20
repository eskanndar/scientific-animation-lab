# Model catalogue

Ready-to-adapt MODEL definitions. Each entry gives the state vector, `derivs`, events, the exact solution (if any) and the invariants the validator should check. Copy the parts you need into the MODEL block of `assets/template.html`; the projectile model already in the template shows the full field list (labels, quantities, graphs, `info`).

**Contents**
1. Projectile, uniform gravity (± drag): in the template
2. Charged particle between capacitor plates
3. Satellite / planet orbit (Kepler)
4. Simple pendulum (any amplitude)
5. Horizontal spring–mass oscillator
6. Block on an inclined plane with friction
7. RC circuit: charge and discharge
8. First-order kinetics / radioactive decay
9. Newton's law of cooling
10. Phenomena with no ODE: waves, interference, Doppler

General rules:
- Keep SI units inside `derivs`/`observe`; convert only for display (km, ms, µF…) through quantity units and slider values. If a slider shows µF, convert in `derivs` (`p.C * 1e-6`) and say so in a comment.
- For very small or very large scales (ns, 10⁷ m), set `timeScale` and `view` so the motion is visible. Never alter the physics to make it watchable; change the playback speed instead.
- Velocity-dependent forces (friction, drag, damping) → `rk4`. Verlet only for position-dependent accelerations.

---

## 2. Charged particle between capacitor plates (Terminale: mouvement dans un champ électrique uniforme)

State `[x, y, vx, vy]`; plates horizontal, separated by d, length ℓ; E = U/d directed from + to −. Weight neglected (justify: qE/mg ≈ 10¹⁴ for an electron).

```js
init: p => [0, 0, p.v0, 0],
derivs: (t, s, p) => [s[2], s[3], 0, p.q * (p.U / p.d) / p.m],   // q signed: electron q = −1.602e-19 C
events: [
  { name: 'plaque', g: (t, s, p) => p.d / 2 - Math.abs(s[1]), direction: -1, terminal: true },
  { name: 'sortie', g: (t, s, p) => s[0] - p.L, direction: 1, terminal: true },
],
analytic: (t, p) => { const a = p.q * p.U / (p.d * p.m); return { x: p.v0 * t, y: 0.5 * a * t * t, vx: p.v0, vy: a * t }; },
```
Typical values: v0 ≈ 10⁷ m·s⁻¹, U ≈ 100–500 V, d ≈ 2–5 cm, ℓ ≈ 5–10 cm → flight time ≈ 10 ns, so `timeScale ≈ 5e-9`, `dt ≈ 1e-11`. Ask which sign convention and plate polarity the exercise uses before drawing E⃗.

## 3. Orbit (Terminale: mouvement dans le champ de gravitation, lois de Kepler)

State `[x, y, vx, vy]` (centre of the attracting body at the origin), `integrator: 'verlet'`.

```js
init: p => [p.r0, 0, 0, p.v0],
derivs: (t, s, p) => { const r3 = Math.hypot(s[0], s[1]) ** 3; return [s[2], s[3], -p.GM * s[0] / r3, -p.GM * s[1] / r3]; },
observe: (t, s, p) => { const r = Math.hypot(s[0], s[1]), v2 = s[2] ** 2 + s[3] ** 2;
  return { t, x: s[0], y: s[1], r, v: Math.sqrt(v2), Em: 0.5 * v2 - p.GM / r, C: s[0] * s[3] - s[1] * s[2] }; }, // per unit mass
invariants: [ { key: 'Em', tol: 1e-6 }, { key: 'C', tol: 1e-9 } ],      // energy, angular momentum (Kepler's 2nd law)
events: [ { name: 'tour', g: (t, s) => s[1], direction: 1, terminal: false } ],   // y crosses 0 upward → one period
dt: p => 2 * Math.PI * Math.sqrt(p.r0 ** 3 / p.GM) / 8000,   // eccentric orbits: perigee sets the time scale
tEnd: p => 3 * 2 * Math.PI * Math.sqrt(p.r0 ** 3 / p.GM),
```
Earth: GM = 3.986 × 10¹⁴ m³·s⁻² (verify the value the class uses). Circular speed v = √(GM/r). A slider k = v₀/v_c (0,8 to 1,3) gives circular (k = 1), elliptical and impact orbits without ever reaching escape (k = √2). Kepler's third law as a validation check (semi-major axis a = r₀/(2 − k²) for a launch perpendicular to the radius):

```js
validation: { checks: [ { name: 'période (3e loi de Kepler)',
  when: p => perigee(p) > R_EARTH,                                   // skip impact cases
  compute: (run, p) => [run.events.find(e => e.name === 'tour').t, 2 * Math.PI * Math.sqrt(a(p) ** 3 / p.GM)], tol: 1e-4 } ] },
```
Tested: with Δt = T_c/4000 the most eccentric orbit (k = 1,3) drifted in energy by 1,7 × 10⁻⁶; T_c/8000 brings it under 5 × 10⁻⁷. Kepler's 2nd law visual: shade equal-time sectors using `S.history` at multiples of `stepDt`. Display distances in km via the quantity unit and `view`, keeping metres inside the model. Guard against `v0` sliders that give an escape or collision orbit: add a terminal event `r < R_planet`.

## 4. Simple pendulum (Première: énergie; any level for periods)

State `[θ, ω]`. Exact equation, not the small-angle one:

```js
derivs: (t, s, p) => [s[1], -(p.g / p.L) * Math.sin(s[0]) - p.lambda * s[1]],   // lambda: optional damping (s⁻¹) → rk4
observe: (t, s, p) => { const x = p.L * Math.sin(s[0]), y = -p.L * Math.cos(s[0]), Ec = 0.5 * p.m * (p.L * s[1]) ** 2, Epp = p.m * p.g * (y + p.L);
  return { t, theta: s[0] * 180 / Math.PI, x, y, Ec, Epp, Em: Ec + Epp }; },
invariants: [ { key: 'Em', when: p => p.lambda === 0, tol: 1e-7 } ],
events: [ { name: 'demi-période', g: (t, s) => s[1], direction: 0 } ],          // ω = 0 at each turning point
```
No exact solution in elementary functions for large amplitude, so **do not** set `analytic` to the small-angle cosine. Instead, display T₀ = 2π√(L/g) as a reference line or readout and let students see T > T₀ when θ₀ grows. Check: for θ₀ = 5°, event spacing ≈ T₀/2 within ≈ 0.05 %.

## 5. Horizontal spring–mass oscillator

State `[x, v]`; `verlet` when undamped.

```js
derivs: (t, s, p) => [s[1], -(p.k / p.m) * s[0] - (p.h / p.m) * s[1]],
analytic: (t, p) => p.h !== 0 ? null : (w => ({ x: p.X0 * Math.cos(w * t), v: -p.X0 * w * Math.sin(w * t) }))(Math.sqrt(p.k / p.m)),
invariants: [ { key: 'Em', when: p => p.h === 0 } ],          // Em = ½mv² + ½kx²
```
Draw with `H.spring(wallX, 0, x, 0)` and `H.box(x, 0, w, h)`.

## 6. Block on an inclined plane (Première / Terminale)

Coordinate s along the slope, positive upwards; launched up with v0; dynamic friction μ (rk4).

```js
derivs: (t, s, p) => { const a = p.alpha * Math.PI / 180, sg = Math.sign(s[1]) || 1;
  return [s[1], -p.g * Math.sin(a) - sg * p.mu * p.g * Math.cos(a)]; },
events: [ { name: 'arrêt', g: (t, s) => s[1], direction: -1,
            terminal: (t, s, p) => Math.tan(p.alpha * Math.PI / 180) <= p.mu,   // stays put → stop the run
            apply: (t, s, p) => [s[0], 0] } ],
```
At the stop (v = 0) the block stays put if tan α ≤ μ (taking static = dynamic friction), otherwise it slides back down with friction now pointing up the slope (the `sign(v)` in `derivs` handles that). `terminal` may be a boolean or a function of (t, s, p). Ask the user whether static and dynamic friction coefficients differ; if they do, use μ_s in `terminal` and μ_d in `derivs`. Draw the slope with `H.poly` and the block with `H.box(..., {angle})`.

## 7. RC circuit (Terminale: dynamique d'un système électrique)

State `[u_C]`. One model covers charge (E > u0) and discharge (E = 0):

```js
params: R (Ω), C (µF), E (V), u0 (V)
derivs: (t, s, p) => [(p.E - s[0]) / (p.R * p.C * 1e-6)],
analytic: (t, p) => { const tau = p.R * p.C * 1e-6; const u = p.E + (p.u0 - p.E) * Math.exp(-t / tau); return { uC: u, i: (p.E - u) / p.R }; },
observe: (t, s, p) => ({ t, uC: s[0], uR: p.E - s[0], i: (p.E - s[0]) / p.R, q: p.C * 1e-6 * s[0] }),
dt: p => p.R * p.C * 1e-6 / 400,  tEnd: p => 6 * p.R * p.C * 1e-6,
timeScale: p => p.R * p.C * 1e-6,     // one τ per second of playback at ×1
stepDt: p => p.R * p.C * 1e-6 / 5,
```
Graph u_C(t) and i(t) in separate graphs (different units). The τ construction (tangent at t = 0 meets the asymptote at t = τ; 63 % of E at τ) can be drawn on the graph only if the lesson asks for it. Scene: draw the circuit with `H.ctx` in pixel space (generator, switch, resistor, capacitor), show the charge on the plates as ± symbols whose count is ∝ |q|, and the current direction as an arrow whose length ∝ |i|. Use the conventions the class uses (receptor convention for the capacitor; ask if unsure).

## 8. First-order kinetics and radioactive decay (Terminale)

State `[c]` (mol·L⁻¹) or `[N]`:

```js
derivs: (t, s, p) => [-p.k * s[0]],
analytic: (t, p) => ({ c: p.c0 * Math.exp(-p.k * t) }),
```
Half-life t½ = ln 2 / k; mark it on the graph if the lesson is about t½. For radioactivity, the activity is A = λN (Bq). The ODE is the deterministic, many-nuclei model; if the lesson is about the random nature of decay, a Monte-Carlo animation of individual nuclei is a different model. Build it as such and say so (it can't be validated against the exponential except statistically).

## 9. Newton's law of cooling (Terminale: transferts thermiques)

```js
derivs: (t, s, p) => [(p.Text - s[0]) / p.tau],        // τ = m c / (h S)
analytic: (t, p) => ({ T: p.Text + (p.T0 - p.Text) * Math.exp(-t / p.tau) }),
```
Typical τ is minutes to hours → `timeScale` ≈ τ/5.

## 10. No ODE behind it: waves, interference, Doppler, optics

Superposition of waves, interference fringes, diffraction patterns, Doppler shifts and ray diagrams are evaluated from their exact expressions at each frame. Set `integrator`, `derivs` to a trivial `[1]` (clock), put the formula in `observe`, and state in `info` that the animation evaluates the exact expression rather than integrating. Validate by checking known values (fringe spacing i = λD/b, frequency shift) with `validation.extraCases` and a hand calculation.

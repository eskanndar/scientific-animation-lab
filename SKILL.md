---
name: scientific-animation-lab
description: Builds scientifically exact, interactive HTML animations for teaching physics and chemistry — motion computed by numerical integration of the real equations (RK4 or Verlet, validated against exact solutions and conservation laws), with play/pause, step-by-step chronophotography, parameter sliders, live graphs synced to the motion, CSV export, and French/English/Arabic labels in BO 2019 notation. Use this skill whenever the user wants an animation, simulation, interactive figure, "animation interactive", "simulation", "applet", "animer", "faire bouger", a virtual experiment or a classroom demo of a physical or chemical phenomenon — projectile, chute, plan incliné, satellite/orbite/Kepler, pendule, ressort, oscillateur, circuit RC, condensateur, particule dans un champ, cinétique, décroissance radioactive, refroidissement — even if they only say "show my students how X moves". Prefer it over static illustration skills whenever anything should move or be adjustable.
---

# Scientific Animation Lab

Interactive teaching animations where **the motion comes from the equations, not from keyframes**. The page integrates the model numerically, so every frame, graph point and readout is physically consistent, and a validator proves it before delivery.

A wrong animation teaches a misconception more convincingly than a wrong sentence, because students trust what they see moving. So accuracy is checked by code, not by eye.

## What you produce

One self-contained HTML page built from `assets/template.html`:

- a **scene** on a white "paper" canvas (equal axis scales, so angles and trajectories are not distorted), in the clean textbook style of the illustration skills;
- **transport**: play/pause, step forward/back by τ (the chronophotography interval), reset, timeline scrubber, speed ×0,1 to ×4; keyboard Space / ← / → / R;
- **parameter sliders** that re-run the simulation instantly;
- **live graphs** synced to the scene (moving cursor), optional exact-solution overlay ("théorie"), optional full curve, and an **Overlay** button to keep previous runs for comparison;
- **readouts** of current values, **CSV export** (sampled every τ, `;` and decimal comma in French so it opens directly in Excel/Regressi/LatisPro), PNG snapshot;
- a **"Modèle et hypothèses"** footer: system, frame of reference, law used, assumptions, numerical method, Δt, and the validation stamp;
- **FR / EN / AR** switch with full RTL layout in Arabic; maths and graphs stay left-to-right.

The template already contains a complete, validated example (projectile in uniform gravity with optional quadratic drag). Read it once; it shows every MODEL field in use.

## Workflow

### 1. Pin down the physics before writing code

Identify: the system, the frame of reference (référentiel), the forces or the governing law, the state variables, the level (Seconde / Première / Terminale / université), and what students should *notice* (the learning objective — e.g. "the horizontal velocity stays constant", "τ is the time to reach 63 %").

Ask a question only when the answer changes the physics and you can't infer it: linear vs quadratic drag, with or without friction, which quantity is imposed. If the user gives an exercise statement, use its values exactly. If you need values the user didn't give, choose realistic ones, and list them as assumptions in the footer and in your reply. Never present an invented value as data from their exercise.

Stay within the level. A Seconde animation must not plot quantities students haven't met; a Terminale one can show v_x(t), v_y(t), energies. `references/bo2019.md` has the notation and the curriculum anchors.

### 2. Write the model as a first-order system

Turn the law into dy/dt = f(t, y, p) with an explicit state vector, e.g. Newton's second law for a point → `[x, y, vx, vy]`.

**Choose the integrator:**

- `rk4` (default): accurate for almost everything at teaching time scales.
- `verlet`: for long conservative runs (orbits, undamped oscillators over many periods), where energy must not creep. Requires the state laid out `[positions…, velocities…]` and accelerations that depend on positions only, not velocities.

Choose Δt small against the shortest time scale (≲ 1/200 of a period or of τ). The validator tells you if it's too large.

**When not to integrate.** If the phenomenon has no differential equation behind it in the course (wave superposition, interference patterns, Doppler, a ray diagram), evaluate the exact formula directly and say so in the footer. Don't dress up a closed form as a "simulation". Use `references/models.md` for ready-made models.

### 3. Build the page from the template

Copy `assets/template.html` to the output location and rewrite **only the MODEL block** (between `/*MODEL-BEGIN*/` and `/*MODEL-END*/`). The CORE block (integrator) and the engine are generic and tested; editing them breaks the validator's guarantee.

The MODEL fields:

| Field | Purpose |
|---|---|
| `title`, `subtitle` | `{fr, en, ar}` |
| `params[]` | sliders: `key, sym, unit, min, max, step, value, label{fr,en,ar}`. A param with `min === max` shows as a fixed value. |
| `init(p)`, `derivs(t, s, p)` | initial state and dy/dt. **Pure functions** (no DOM): the validator runs them in Node. |
| `integrator`, `dt`, `tEnd` | `'rk4'`/`'verlet'`; `dt`, `tEnd` may be functions of p |
| `events[]` | `{name, g(t,s,p), direction, terminal, apply?}`; the crossing time is located by bisection. `terminal` (bool or function of t, s, p) stops the run (landing); `apply` changes the state (bounce, switch); with neither, the event is only a marker (one revolution, turning point) and doesn't alter the integration |
| `timeScale` | simulated seconds per real second at ×1 (e.g. `1e-3` for an RC with τ ≈ ms) |
| `stepDt` | τ for the step buttons, chronophotography points and CSV sampling |
| `quantities` | every plotted/read quantity: `sym` (TeX subset), `unit`, `label{}`, optional `color` key, optional `sig` (significant figures in readouts, default 3) |
| `observe(t, s, p)` | returns `{key: value}` for all quantities, already converted to their display units (km, mA, h…). Return `t` too if time is shown in another unit than s |
| `analytic(t, p)` | exact solution when one exists (else return `null`): drawn as "théorie" and checked by the validator |
| `invariants[]` | `{key, when(p), tol}`: quantities that must stay constant (Em, angular momentum…) |
| `readouts`, `graphs[]` | `graphs: {title{}, x: 't', series: [...]}`; one unit per graph |
| `toggles`, `hideToggles` | initial display options |
| `view` | auto-fit `{keys, includeOrigin, pad, minSpan, anchor}` or fixed `{xmin, xmax, ymin, ymax}` |
| `draw(H, S)` | scene drawing with the helper library below |
| `info` | `equations{}` (HTML), `hypotheses{}` (arrays) |
| `validation` | optional `{convTol, analyticTol, invariantTol, extraCases: [{name, p}], checks: [{name, when?(p), compute(run, p) → [measured, expected], tol}]}`. `checks` compare a property of the run with a known result (a period from Kepler's third law, a time constant…) |

**Drawing helpers `H`** (world coordinates, metres or any consistent unit): `grid()`, `axes({x, y, origin})`, `ground(y)`, `ball(x, y, rPx, color)`, `box(x, y, w, h, {angle})`, `spring(x0, y0, x1, y1)`, `line()`, `poly(points)`, `trail(points)`, `chrono(points)`, `vector(x, y, dx, dy, {color, label})`, `autoScale(key, fraction)`, `text()`, `sym()`, and raw `H.ctx`, `H.X()`, `H.Y()` for anything else (circuits, glassware). `S` gives `S.o` (current quantities), `S.p`, `S.show`, `S.history(kx, ky)`, `S.chrono(kx, ky)`.

**Vectors:** always scale them with `H.autoScale(...)`. It fixes one scale for the whole run, so a vector that doubles in length really doubled. Draw only vectors that are meaningful at the level. In an exercise context, don't draw the vector that *is* the answer unless asked.

**Colour meaning stays fixed across animations** (students learn the code): trajectory/position blue `traj`, velocity green `v`, acceleration orange `a`, forces red `F`, energies `E1` (cinétique), `E2` (potentielle), `E3` (mécanique), exact solution purple dashed. Series within a graph also differ by dash pattern, so printed or projected in grayscale they stay distinguishable.

**Notation:** symbols use a TeX subset rendered identically in HTML and on canvas: `\vec{v}`, `v_x`, `E_{pp}`, `u_C`, `\tau`, `\Delta t`, `t_{1/2}`. Units in SI with a middle dot and superscripts (`m·s⁻¹`, `N·kg⁻¹`, `mol·L⁻¹`). Graph axes read "grandeur (unité)". French numbers use the decimal comma automatically. Details in `references/bo2019.md`.

**Arabic:** translate every `{fr, en, ar}` string. Keep symbols and units in Latin script (they are isolated LTR automatically). Digits are Western by default (`numberLocales` can change that). Vocabulary differs between Arab countries (e.g. vector = شعاع in the Syrian tradition, متجه elsewhere), so follow the user's usage if known and tell them the Arabic wording should be reviewed by a native-speaking teacher.

### 4. Validate the physics (required)

```bash
node scripts/validate_model.mjs page.html --stamp
```

For the default parameters and for **every slider at its min and at its max**, it checks finiteness, discretisation error (re-runs at Δt/2 and Δt/4 and reports the observed order: ≈4 for RK4, ≈2 for Verlet), agreement with `analytic()`, conservation of `invariants`, and that event counts don't depend on Δt. `--stamp` writes the summary into the footer.

When it fails, fix the cause; don't loosen the tolerance. Typical causes: Δt too large, a sign error in `derivs`, an unrealistic slider range (e.g. a launch at 0° from the ground lands at t = 0; the template's angle range starts at 5° for that reason), or an analytic formula that only holds under a condition (return `null` outside it).

Add an analytic solution or an invariant whenever one exists, even if you won't display it. It's the strongest proof that `derivs` is right. If the model has neither, add a `validation.checks` entry that compares something measurable in the run with a known result: the period of a small-amplitude pendulum against 2π√(L/g), an orbital period against Kepler's third law (`run.events` gives event times), the time to reach 63 % against τ. Say in your reply which checks you used.

### 5. Check the rendering

```bash
python3 scripts/render_check.py page.html --out <dir>
```

It fails on JavaScript errors, on playback not advancing, on an empty scene or empty graphs, on Arabic not switching to RTL, or on horizontal scroll at phone width. Then **look at the screenshots** (`<name>-fr.png`, `-ar.png`, `-mobile.png`): vectors readable and not clipped, labels not overlapping, view not mostly empty, graphs with sensible ranges. If a scene looks wrong physically (ball through the floor, vector pointing the wrong way), find the cause in the model.

### 6. Deliver

Publish the page as an artifact when an Artifact tool is available (it's a hosted page the teacher can project or share); otherwise send the HTML file. If the artifact environment blocks downloads, the CSV/PNG buttons may not work there; they work when the file is opened locally.

In the reply, briefly give: what the animation shows and the learning objective; the model and assumptions (especially any value you chose); the validation result line; one suggested classroom use (e.g. "pause at the apex and ask what v_y is"). Don't paste the code.

## Pedagogical defaults

- Start paused at t = 0 with the scene fully drawn, so the teacher controls the reveal.
- Prefer few sliders that change the physics students are studying. A mass slider that changes nothing (in the absence of drag) is itself a lesson, so keep it if the course discusses it.
- Chronophotography off by default; step mode advances by exactly τ so positions match a "pointage".
- For an exercise animation, show the situation and the measurable quantities, not the answer: hide the readout or graph that gives it away (`readouts`, `graphs`, `hideToggles`).

## Files

- `assets/template.html`: the engine plus the projectile example model. Start every animation from it.
- `scripts/validate_model.mjs`: physics validation (Node ≥ 18, no dependencies).
- `scripts/render_check.py`: headless-browser check and screenshots (Python Playwright with Chromium).
- `references/models.md`: ready-to-adapt models (RC circuit, orbits, pendulum, spring, inclined plane, charged particle, kinetics, radioactivity, cooling) with state, events, exact solutions and invariants. Read the entry for the phenomenon you're building.
- `references/bo2019.md`: French curriculum anchors, notation and unit conventions, FR/EN/AR vocabulary.

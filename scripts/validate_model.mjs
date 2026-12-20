#!/usr/bin/env node
// Validate the physics of an animation built from assets/template.html.
//
//   node validate_model.mjs page.html [--stamp] [--quiet]
//
// It extracts the CORE (integrator) and MODEL blocks from the page and, for the default
// parameters and for every slider pushed to its min and to its max, checks:
//   1. the run is finite and observe() returns finite numbers for every declared quantity;
//   2. discretisation error: the same run with Δt/2 and Δt/4 (Richardson-style), giving an
//      error estimate and the observed order of the method (≈4 for RK4, ≈2 for Verlet);
//   3. agreement with MODEL.analytic(t, p) wherever it returns an object;
//   4. conservation of every MODEL.invariants entry whose when(p) is true;
//   5. MODEL.validation.checks: a measured property of the run vs a known result (period, τ…).
// --stamp writes the one-line summary into MODEL.validated so it shows in the page footer.
// Exit code 0 = all checks passed, 1 = a check failed, 2 = the page could not be loaded.

import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const STAMP = args.includes('--stamp'), QUIET = args.includes('--quiet');
if (!file) { console.error('usage: node validate_model.mjs page.html [--stamp] [--quiet]'); process.exit(2); }

const html = readFileSync(file, 'utf8');
const grab = tag => { const m = html.match(new RegExp(`/\\*${tag}-BEGIN\\*/([\\s\\S]*?)/\\*${tag}-END\\*/`)); return m && m[1]; };
const core = grab('CORE'), modelSrc = grab('MODEL');
if (!core || !modelSrc) { console.error('CORE or MODEL block markers not found (/*CORE-BEGIN*/ … /*MODEL-END*/).'); process.exit(2); }
let Core, MODEL;
try { ({ Core, MODEL } = new Function(`${core}\n${modelSrc}\nreturn { Core, MODEL };`)()); }
catch (e) { console.error('Could not evaluate the CORE/MODEL blocks: ' + e.message); process.exit(2); }

const V = Object.assign({ convTol: 1e-4, analyticTol: 1e-6, invariantTol: 1e-6 }, MODEL.validation || {});
const log = (...a) => { if (!QUIET) console.log(...a); };
const e1 = x => x.toExponential(1);

// Parameter sets: defaults, then each slider at min and at max (others at default).
const base = {}; MODEL.params.forEach(q => base[q.key] = q.value);
const sets = [{ name: 'default', p: { ...base } }];
for (const q of MODEL.params) {
  if (q.min === q.max) continue;
  sets.push({ name: `${q.key}=min(${q.min})`, p: { ...base, [q.key]: q.min } });
  sets.push({ name: `${q.key}=max(${q.max})`, p: { ...base, [q.key]: q.max } });
}
for (const extra of (V.extraCases || [])) sets.push({ name: extra.name || JSON.stringify(extra.p), p: { ...base, ...extra.p } });

const qkeys = Object.keys(MODEL.quantities || {});
const failures = [];
let worstConv = 0, worstAna = null, worstInv = null, orders = [], totalSteps = 0, worstCheck = -1;
const checkLines = [];

function scaleOf(arrays) { let m = 0; for (const a of arrays) for (const v of a) m = Math.max(m, Math.abs(v)); return m || 1e-12; }

for (const { name, p } of sets) {
  const nFail = failures.length;
  let r1, r2, r4;
  try {
    const dt = Core.val(MODEL.dt, p);
    r1 = Core.simulate(MODEL, p); r2 = Core.simulate(MODEL, p, { dt: dt / 2 }); r4 = Core.simulate(MODEL, p, { dt: dt / 4 });
  } catch (e) { failures.push(`[${name}] simulation error: ${e.message}`); continue; }
  totalSteps += r1.T.length;
  if (r1.T.length < 3) failures.push(`[${name}] run has only ${r1.T.length} samples (check tEnd, dt, events)`);

  // 1. finite observables
  for (let i = 0; i < r1.T.length; i++) {
    const o = MODEL.observe(r1.T[i], r1.Y[i], p);
    const bad = qkeys.filter(k => k !== 't' && !Number.isFinite(o[k]));
    if (bad.length) { failures.push(`[${name}] observe() not finite for ${bad.join(', ')} at t=${r1.T[i]}`); break; }
  }

  // 2. discretisation error on the shared grid t = k·Δt (index k, 2k, 4k), before any event shift
  const n = r1.Y[0].length, comps = [...Array(n).keys()];
  const scales = comps.map(c => scaleOf([r1.Y.map(y => y[c])]));
  let d12 = 0, d24 = 0;
  const kmax = Math.min(r1.T.length - 2, Math.floor((r2.T.length - 2) / 2), Math.floor((r4.T.length - 2) / 4));
  const dt1 = Core.val(MODEL.dt, p), onGrid = (T, i, h) => Math.abs(T[i] - i * h) <= 1e-9 * h + 1e-12 * Math.abs(T[i]);
  for (let k = 0; k <= kmax; k++) {
    // stop where a bounce/terminal event shifted a grid (beyond that, event times are compared instead)
    if (!onGrid(r1.T, k, dt1) || !onGrid(r2.T, 2 * k, dt1 / 2) || !onGrid(r4.T, 4 * k, dt1 / 4)) break;
    for (const c of comps) {
    d12 = Math.max(d12, Math.abs(r1.Y[k][c] - r2.Y[2 * k][c]) / scales[c]);
    d24 = Math.max(d24, Math.abs(r2.Y[2 * k][c] - r4.Y[4 * k][c]) / scales[c]);
  } }
  // also compare event times, which matter for the picture (landing time, period…)
  for (let j = 0; j < Math.min(r1.events.length, r2.events.length); j++) {
    const s = Math.max(Math.abs(r1.events[j].t), Core.val(MODEL.dt, p)); d12 = Math.max(d12, Math.abs(r1.events[j].t - r2.events[j].t) / s);
  }
  if (r1.events.length !== r2.events.length) failures.push(`[${name}] number of events changes with Δt (${r1.events.length} vs ${r2.events.length}): Δt too large for the events`);
  worstConv = Math.max(worstConv, d12);
  if (d12 > 1e-11 && d24 > 0) orders.push(Math.log2(d12 / d24));
  if (d12 > V.convTol) failures.push(`[${name}] discretisation error ≈ ${e1(d12)} > ${V.convTol}: reduce Δt`);

  // 3. analytic comparison
  if (MODEL.analytic && MODEL.analytic(0, p)) {
    const keys = Object.keys(MODEL.analytic(0, p)).filter(k => qkeys.includes(k));
    let worst = 0, worstKey = '';
    for (const k of keys) {
      const ana = r1.T.map(t => MODEL.analytic(t, p)[k]), sim = r1.T.map((t, i) => MODEL.observe(t, r1.Y[i], p)[k]);
      const sc = scaleOf([ana]);
      for (let i = 0; i < ana.length; i++) { const e = Math.abs(sim[i] - ana[i]) / sc; if (e > worst) { worst = e; worstKey = k; } }
    }
    if (!worstAna || worst > worstAna.err) worstAna = { err: worst, key: worstKey, set: name };
    if (worst > V.analyticTol) failures.push(`[${name}] simulation differs from analytic solution by ${e1(worst)} (relative, on ${worstKey}) > ${V.analyticTol}`);
  }

  // 4. invariants
  for (const inv of (MODEL.invariants || [])) {
    if (inv.when && !inv.when(p)) continue;
    const series = r1.T.map((t, i) => MODEL.observe(t, r1.Y[i], p)[inv.key]);
    const ref = inv.ref ? Math.abs(inv.ref(p)) : scaleOf([series]);
    const drift = Math.max(...series.map(v => Math.abs(v - series[0]))) / (ref || 1e-12);
    const tol = inv.tol ?? V.invariantTol;
    if (!worstInv || drift > worstInv.err) worstInv = { err: drift, key: inv.key, set: name };
    if (drift > tol) failures.push(`[${name}] ${inv.key} should be conserved but drifts by ${e1(drift)} (relative) > ${tol}`);
  }
  // 5. custom checks: compare a measured property of the run with a known result
  //    validation.checks: [{ name, when?(p), compute(run, p) → [measured, expected], tol }]
  for (const c of (V.checks || [])) {
    if (c.when && !c.when(p)) continue;
    let measured, expected;
    try { [measured, expected] = c.compute(r1, p); } catch (e) { failures.push(`[${name}] check "${c.name}" threw: ${e.message}`); continue; }
    const rel = Math.abs(measured - expected) / (Math.abs(expected) || 1e-12), tol = c.tol ?? 1e-4;
    checkLines.push(`${c.name}: ${measured.toPrecision(6)} vs ${expected.toPrecision(6)} (${e1(rel)})`);
    if (!(rel <= tol)) failures.push(`[${name}] check "${c.name}": measured ${measured.toPrecision(6)}, expected ${expected.toPrecision(6)}, relative gap ${e1(rel)} > ${tol}`);
    worstCheck = Math.max(worstCheck, rel);
  }
  log(`  ${failures.length > nFail ? '✗' : '✓'} ${name.padEnd(24)} ${String(r1.T.length).padStart(7)} steps, Δ(Δt→Δt/2) = ${e1(d12)}${r1.events.length ? ', events: ' + r1.events.map(e => `${e.name}@${e.t.toPrecision(5)}s`).join(' ') : ''}`);
}

const method = MODEL.integrator === 'verlet' ? 'Verlet' : 'RK4';
const order = orders.length ? (orders.sort((a, b) => a - b)[Math.floor(orders.length / 2)]).toFixed(1) : null;
const parts = [`${method} Δt=${Number(Core.val(MODEL.dt, base).toPrecision(3))} s`, `${sets.length} parameter sets`,
  `discretisation error ≤ ${e1(worstConv)}${order ? ` (order ≈ ${order})` : ''}`];
if (worstAna) parts.push(`|sim−exact| ≤ ${e1(worstAna.err)}`);
if (worstInv) parts.push(`${worstInv.key} drift ≤ ${e1(worstInv.err)}`);
if (worstCheck >= 0) parts.push(`custom checks ≤ ${e1(worstCheck)}`);
const summary = parts.join('; ');

if (failures.length) {
  console.log(`\nFAILED (${failures.length}):`); failures.forEach(f => console.log('  ✗ ' + f));
  console.log('\n' + summary); process.exit(1);
}
if (checkLines.length && !QUIET) { console.log('\nCustom checks:'); [...new Set(checkLines)].forEach(l => console.log('  ' + l)); }
console.log(`\nPASSED — ${summary}`);
if (STAMP) {
  const today = new Date().toISOString().slice(0, 10);
  const stamped = html.replace(/validated:\s*(["'`]).*?\1/, `validated: ${JSON.stringify(summary + ' (' + today + ')')}`);
  if (stamped === html) console.log('(no `validated: ""` field found in MODEL — nothing stamped)');
  else { writeFileSync(file, stamped); console.log('Stamped into MODEL.validated.'); }
}

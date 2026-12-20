#!/usr/bin/env python3
"""Open an animation page in headless Chromium and check it actually works.

    python3 render_check.py page.html [--out DIR] [--at 0.6] [--width 1280]

For each language (fr, en, ar) it seeks to a fraction of the run, screenshots the
whole page to DIR/<name>-<lang>.png, and reports:
  - JavaScript errors and console errors (any → exit 1);
  - whether playback advances time (Play pressed for ~0.6 s);
  - whether the stage and every graph canvas drew something (non-white pixels);
  - whether the Arabic layout switched the document to dir="rtl".
Look at the screenshots afterwards: this script catches crashes, not ugly layouts.
"""
import argparse, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("page"); ap.add_argument("--out", default="render-check")
ap.add_argument("--at", type=float, default=0.6, help="fraction of the run to show")
ap.add_argument("--width", type=int, default=1280)
a = ap.parse_args()
page_path = Path(a.page).resolve(); out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
problems, notes = [], []

INK_JS = """(id) => { const cs = id ? [document.getElementById(id)] : [...document.querySelectorAll('.graph canvas')];
  return cs.map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] < 235 || d[i+1] < 235 || d[i+2] < 235) n++; return n / (d.length / 16); }); }"""

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    pg = browser.new_page(viewport={"width": a.width, "height": 900}, device_scale_factor=1)
    pg.on("pageerror", lambda e: problems.append(f"JS error: {e}"))
    pg.on("console", lambda m: problems.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    pg.goto(page_path.as_uri()); pg.wait_for_timeout(500)
    if pg.evaluate("typeof window.__SIM__") != "object":
        problems.append("window.__SIM__ missing: the engine did not start")
    else:
        t_end = pg.evaluate("window.__SIM__.RUN ? window.__SIM__.RUN.tEnd : null")
        if not t_end: problems.append("no simulation run (see the red error box in the screenshot)")
        else:
            notes.append(f"run length tEnd = {t_end:.6g} s")
            pg.evaluate("window.__SIM__.seek(0)"); pg.click("#btnPlay"); pg.wait_for_timeout(600)
            t1 = pg.evaluate("Number(document.getElementById('timeline').value)")
            notes.append(f"after ~0.6 s of playback, t = {t1:.4g} s") if t1 > 0 else problems.append("playback did not advance time")
            pg.click("#btnPlay") if pg.evaluate("document.getElementById('btnPlay').textContent.includes('❚')") else None
            for lang in ("fr", "en", "ar"):
                pg.evaluate(f"window.__SIM__.setLang('{lang}')")
                pg.evaluate(f"window.__SIM__.seek({a.at} * window.__SIM__.RUN.tEnd)"); pg.wait_for_timeout(250)
                stage = pg.evaluate(INK_JS, "scene")[0]; graphs = pg.evaluate(INK_JS, None)
                if stage < 0.002: problems.append(f"[{lang}] stage looks empty ({stage:.2%} ink)")
                for k, g in enumerate(graphs):
                    if g < 0.002: problems.append(f"[{lang}] graph {k+1} looks empty ({g:.2%} ink)")
                if lang == "ar" and pg.evaluate("document.documentElement.dir") != "rtl":
                    problems.append("[ar] document is not dir=rtl")
                shot = out / f"{page_path.stem}-{lang}.png"; pg.screenshot(path=str(shot), full_page=True)
                notes.append(f"[{lang}] stage ink {stage:.1%}, graphs {', '.join(f'{g:.1%}' for g in graphs)} → {shot}")
    # mobile width
    pg.set_viewport_size({"width": 390, "height": 844}); pg.evaluate("window.__SIM__ && window.__SIM__.setLang('fr')"); pg.wait_for_timeout(300)
    overflow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
    if overflow: problems.append("horizontal scroll at 390 px width (mobile)")
    pg.screenshot(path=str(out / f"{page_path.stem}-mobile.png"), full_page=True)
    browser.close()

for n in notes: print("  " + n)
if problems:
    print(f"\nFAILED ({len(problems)}):"); [print("  ✗ " + p) for p in dict.fromkeys(problems)]; sys.exit(1)
print("\nPASSED — page loads, plays, draws in fr/en/ar, no JS errors.")

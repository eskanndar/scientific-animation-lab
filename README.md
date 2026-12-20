# scientific-animation-lab

A Claude skill that builds scientifically exact, interactive HTML animations for teaching physics and chemistry. Motion is computed by numerical integration of the real equations (RK4/Verlet), validated against exact solutions and conservation laws. Includes play/pause, chronophotography stepping, parameter sliders, live graphs, CSV export, and French/English/Arabic labels (BO 2019 notation).

## Install

```bash
git clone https://github.com/eskanndar/scientific-animation-lab ~/.claude/skills/scientific-animation-lab
```

Optional, for `scripts/render_check.py`:

```bash
pip3 install playwright && python3 -m playwright install chromium
```

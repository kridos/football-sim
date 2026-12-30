# Gridiron Studio — 3D Football Play Simulator

An interactive 3D American football simulator. It has a timeline editor, a playbook screen with 72 starter plays, and a play mode where you control one player on the field.

**Play it live:** https://kridos.github.io/football-sim/

## Play mode

1. Pick a play in the playbook, then select **Play**.
2. Pick your position: QB, RB, TE, WR1, WR2 or WR3.
3. Move your player with **W A S D** or the arrow keys.
4. Move the mouse to aim. **Click** to throw the ball (QB) or to press for a catch.
5. Switch the camera with the camera buttons: First-person, Behind QB, All-22, Sideline.
6. **Auto route** keeps your player on the play's route. **WASD** lets you move freely.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Checks:

```bash
npm run typecheck
npm test
npm run build
```

## Hosting

GitHub Pages serves the `dist` folder. Every push to `main` starts the workflow in `.github/workflows/deploy.yml`. The workflow runs `npm ci`, `npm test`, and `npm run build` (type check plus Vite build), then deploys `dist` to GitHub Pages. You can also start it by hand from the Actions tab (Run workflow).

The repository Pages setting uses **GitHub Actions** as the source.

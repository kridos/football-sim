# Gridiron Studio — 3D Football Play Simulator

An interactive 3D American football simulator. It has a timeline editor, a playbook with 78 offense plays (13 concepts against 6 coverages), 6 defense calls and 4 kicking plays, a Learn screen, and a play mode where you control one player on the field.

**Play it live:** https://kridos.github.io/football-sim/

## Studio, Playbook and Learn

- **Library** (Studio) has separate Offense, Defense and Special Teams tabs. For offense, **Against** picks the coverage you face.
- **Show routes** draws dashed route lines on the field before the snap. They fade once the play starts.
- **Playbook** keeps saved plays grouped by offense, defense and special teams.
- **Learn** shows each play type as a diagram, with when teams use it and what to watch.

## Play mode

1. Pick an offense play, then select **Play**.
2. Pick your position: QB, RB, TE, WR1, WR2 or WR3.
3. Click the field to capture the mouse. You can then turn as far as you like without reaching the edge of the screen. **Esc** pauses and frees the mouse.
4. Move the mouse to aim. **Click** to throw the ball (QB) or to press for a catch. With no receiver under the crosshair, the ball goes where the crosshair meets the grass.
5. Set the mouse speed with the slider, or press **[** and **]**. The browser remembers it.
6. **Auto route** keeps your player on the play's route. **WASD** lets you move freely with **W A S D** or the arrow keys.
7. Switch the camera: First-person, Behind QB, All-22, Sideline. Press **R** to run the play again.

Kicking plays run in the Studio, not in Play mode.

## Player models

The players were built in Blender (`src/assets/player.glb`). The body comes from the Blender Studio Human Base Meshes (CC0).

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

# Chalk & Turf — 3D Football Play Simulator

An interactive 3D American football simulator. It has a timeline editor, a playbook with 78 offense plays (13 concepts against 6 coverages), 6 defense calls and 4 kicking plays, a written play guide, and a play mode where you control one player on the field.

**Play it live:** https://kridos.github.io/football-sim/

## Studio, Playbook and Play guide

- **Choose a play** shows every play as a picture, grouped by type. **Against** picks what it faces.
- **Show routes** draws dashed route lines on the field before the snap. They fade once the play starts. Each receiver's line has the color and number of their read.
- **Read order** (Playbook and the route editor) sets who the quarterback looks at first, second, and so on.
- **Playbook** keeps saved plays grouped by offense, defense and special teams. A page shows only the team the play is for, what the play is good against, and your own notes.
- **Routes** can be changed in the Playbook and under **Edit routes** in the Studio. Pick a ready-made route, or add points to the route and make each one a sharp break or a curve. In the Playbook you can also drag a player to line him up somewhere else. **Undo** takes back route changes.
- **Help** explains each part of the site.
- **Play guide** explains each play in words with a diagram: what it is for, how it works, what it beats, what beats it, and what to call with it. The first page compares every offense play with every coverage. The text is in `src/data/guide.ts`.
- **Edit timing** opens the timeline.

## Play mode

1. Choose a play, then select **Play it**. The menu has your position, the camera, the aim, the movement and the mouse speed.
2. Select **Start the play**. This captures the mouse. **Esc** frees it and opens the menu again.
3. The bar at the bottom shows what you can do at each moment.

| Key | What it does |
| --- | --- |
| Mouse | Aim |
| Click | Throw, catch, block, tackle or kick |
| Space | Hand off or pitch, on option plays |
| W A S D or arrows | Run with the ball, or block. They also move you before that if Movement is set to WASD keys |
| 1 to 5 | Pick a receiver, with automatic aim |
| V | First person or third person |
| R | Restart the play |
| [ and ] | Mouse speed |

**Options:** on Glance RPO and Speed Option you start as the quarterback and make the choice. A white ring marks the defender to read. He either attacks or holds back, at random each time, and the result tells you if you read him correctly. In any other position, the quarterback reads him for you.

On a run play you start as the ball carrier and the quarterback hands you the ball. On a pass, the receiver runs after the catch. The play ends at the tackle, out of bounds or in the end zone.

**Blocking:** when a teammate has the ball, the camera moves behind your player. Move with **W A S D**. A yellow ring marks the defender you can block. **Click** to lock onto him, then use **W A S D** to drive him. The ring is green while you hold him. He gets free after about two seconds.

**Defense:** open a defense call, or pick any defender under **Play as**. The white ring shows your man or your zone. You do your job by yourself until you press a movement key. **Click** to dive at the man with the ball, to go for a pass in the air, or to get off a block (a few fast clicks).

**Special teams:** you can be anybody on a kickoff, onside kick, punt or field goal.

- Kicker or punter: aim, then **click** while the bar is in the gold. Too soft falls short, too hard curves.
- Returner: get to the ring and **click** as the ball arrives, then run. **Space** calls a fair catch.
- Kicking team: run down and tackle the returner.
- Rusher: get to the ball and **click** to block the kick.

## How players react

Receivers run the routes you draw. Everyone else reacts while the play runs, in the Studio and in Play mode (`src/sim/contact.ts`):

- **Man coverage**: each defender stays with his receiver, even after you change the route or leave it with WASD.
- **Zone coverage**: defenders drop to their spot, then pick up receivers who come into their area.
- **Blocking**: linemen find a defender, stay between him and the ball, and hold the block for a few seconds. Once a runner or receiver has the ball, all of his teammates block for him.
- **Pursuit**: once a runner or receiver has the ball, every defender goes after him.

## Player models

The players were built in Blender (`src/assets/player.glb`). The body comes from the Blender Studio Human Base Meshes (CC0).

## Names and licenses

The Frost Hounds are a made-up team. This project is not connected to any school, league or game company. The build writes the license texts of the libraries it uses to `licenses.md`.

## Visitor numbers

The site can count visits with [GoatCounter](https://www.goatcounter.com), which uses no cookies. The GoatCounter code is in `src/visits.ts`, and an empty code turns counting off. Only the published site counts, not your own computer. It counts visits to the site, and how many of them opened the Playbook, the Play guide and Play mode.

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

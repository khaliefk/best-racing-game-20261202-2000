[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/khaliefk/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/khaliefk/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

# Neon Apex: Midnight Circuit

A racing game for the [make.fun best racing game bounty](https://make.fun/c/best-racing-game-20261202-2000). Three laps of a floodlit night circuit against five AI rivals, starting P3 on the grid. The twist is **drift-charge boost**: sliding through corners fills your BOOST meter, cyan boost pads on the racing line top it up, and Shift spends it as raw speed on the straights. Drift well or get left behind.

The Midnight Circuit is a closed top-down track with a sweeping first corner, a back straight, a tight hairpin and a fast final bend back to the chequered start/finish line. A half-lap checkpoint means every lap has to be earned — there is no shortcut across the infield. The HUD shows lap 1–3, live race position, lap/best/total times, speed in km/h with an RPM bar, and the boost meter; a minimap tracks all six cars around the whole circuit.

## Play

Open `game/index.html` in desktop Chrome, or serve it locally:

```sh
node serve.ts
# then open http://localhost:8080
```

- **W / ↑** — accelerate · **S / ↓** — brake / reverse
- **A D / ← →** — steer
- **SPACE** — drift (handbrake; charges BOOST, leaves skid marks and smoke)
- **SHIFT** — spend BOOST
- **P / ESC** — pause · **R** — restart instantly · **M** — mute
- Mouse clicks the START RACE and RACE AGAIN buttons; ENTER also starts.

Rivals follow the racing line, brake for corners, drift the hairpin and spend their own boost, with light rubber-banding so the pack stays honest. Off the asphalt the car drags and shakes; the neon edge wall scrubs speed. Engine pitch, tyre hiss, checkpoint and lap chimes and the finish jingle are synthesised with WebAudio — there are no audio files, no libraries and no network requests. Everything the game loads lives under `game/`.

## Shots

`shots.json` lists the four staged scenes (`?shot=play|start|end|grid`, each with `&seed=1`) used for the screenshots in `screenshots/`. The play cover is found by scanning a real autopilot race for its strongest drift frame; every scene is the real simulation played forward from a fixed seed, so the same seed always gives the same frame.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Built from scratch: own idea, art, sound and names.

# flight-game

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/omelet25/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/omelet25/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Valley Circuit** is a chase-view flight game written from scratch in
plain JavaScript — no libraries, no assets, no build step. A hand-rolled
3D projector on Canvas 2D draws one seeded green valley (patchwork fields,
a river, a village, a mountain rim) and a low-poly propeller aircraft with
a working flight model: throttle, lift and stall, coordinated turns, fuel
burn and airframe damage.

Fly three sorties from the same grass-roots airfield: a six-ring circuit
trainer, a low-level gate run under an altitude ceiling, and a ten-ring
course in a west crosswind. Rings must be flown in order and scored by
centre accuracy; the sortie ends with a landing judged on sink rate and
speed. The cockpit is fully instrumented — compass strip, artificial
horizon with a pitch ladder, speed and altitude gauges, throttle / fuel /
damage bars, a target marker for the next ring and stall, low-fuel and
pull-up warnings.

Controls: arrow keys pitch and roll, W/S throttle, Space brake, R
restart, P pause, M sound; the mouse also steers, the wheel is the
throttle, and a click starts. `game/src/` is split one job per file:
config (sorties and scoring), world (terrain and courses), flight (the
flight model), render (the projector), hud (instruments and panels),
input, audio (synthesised WebAudio) and main (the state machine).

## Run it

```sh
# Play: serve the game folder with any static server, then open it in a
# desktop browser (keyboard and mouse). For example, from this folder:
python3 -m http.server 8080 --directory game
# then visit http://localhost:8080

# Package the entry (copies game/ and screenshots/ to the output
# directory and writes dossier.json; Node 22, standard library only):
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=plucky-fox-59-3524&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>

// main.js — game state machine and loop: title -> flying -> result, ring
// tracking, scoring, pause, restart, sound cues, and the deterministic
// staging used for screenshots (?shot=title|flight|landing|result).
// Staging only places the real aircraft and mission state; every frame is
// drawn by the same renderer and HUD as live play.

import { WORLD_SEED, scoreSortie } from './config.js';
import { buildWorld } from './world.js';
import { Flight, checkRingPass } from './flight.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { GameAudio } from './audio.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);

// The game is up: the "needs JavaScript and Canvas 2D" note in index.html
// has done its job, so take it off the screen.
const fallbackNote = document.getElementById('fallback');
if (fallbackNote) fallbackNote.style.display = 'none';
const hud = new Hud(canvas);
const input = new Input(canvas);
const audio = new GameAudio();
const world = buildWorld(WORLD_SEED);
const flight = new Flight(world);

let state = 'title'; // title | flying | paused | result
let selectedSortie = 0;
let mission = null; // { sortie, nextRing, ringPasses, score, nextRingPos }
let resultData = null;
let prevPos = { x: flight.x, y: flight.y, z: flight.z };
let lastTime = performance.now();
let titleOrbit = 0;

function startSortie(index) {
  selectedSortie = index;
  const sortie = world.sorties[index];
  flight.reset(sortie);
  input.resetThrottle(0);
  mission = { sortie, nextRing: 0, ringPasses: [], score: 0, nextRingPos: null };
  resultData = null;
  prevPos = { x: flight.x, y: flight.y, z: flight.z };
  state = 'flying';
  audio.ensure();
}

function finishSortie() {
  const record = {
    ringPasses: mission.ringPasses,
    timeSeconds: flight.time,
    landed: flight.landed && !flight.crashed,
    touchdownSink: flight.touchdown ? flight.touchdown.sink : 0,
    touchdownSpeed: flight.touchdown ? flight.touchdown.speed : 0,
    damage: flight.damage,
  };
  const breakdown = scoreSortie(mission.sortie, record);
  resultData = {
    breakdown,
    outcome: {
      landed: flight.landed,
      reason: flight.crashed ? flight.crashReason : '',
      ringsFlown: mission.ringPasses.length,
    },
  };
  state = 'result';
}

function updateMission() {
  if (!mission) return;
  const ring = mission.sortie.rings[mission.nextRing];
  if (ring && flight.airborne) {
    const pass = checkRingPass(ring, prevPos, flight);
    if (pass) {
      mission.ringPasses.push(pass);
      mission.nextRing += 1;
      mission.score += Math.round(100 * (1 - 0.7 * pass.offset) * (pass.overCeiling ? 0.5 : 1));
      audio.ring();
    }
  }
  const next = mission.sortie.rings[mission.nextRing];
  mission.nextRingPos = next
    ? { x: next.x, y: next.y, z: next.z, dist: Math.hypot(next.x - flight.x, next.y - flight.y, next.z - flight.z) }
    : null;

  if (flight.landed && flight.stopped) {
    audio.touchdown();
    finishSortie();
  } else if (flight.crashed) {
    finishSortie();
  }
}

function handleEvents() {
  for (const name of ['sortie1', 'sortie2', 'sortie3']) {
    if (input.takeEvent(name)) {
      const idx = Number(name.slice(-1)) - 1;
      if (state === 'title') selectedSortie = idx;
    }
  }
  if (input.takeEvent('mute')) audio.toggleMute();
  if (input.takeEvent('pause')) {
    if (state === 'flying') state = 'paused';
    else if (state === 'paused') state = 'flying';
  }
  if (input.takeEvent('restart')) {
    if (state === 'flying' || state === 'result' || state === 'paused') startSortie(selectedSortie);
  }
  if (input.takeEvent('start')) {
    audio.ensure();
    if (state === 'title') startSortie(selectedSortie);
    else if (state === 'result') state = 'title';
  }
  input.events.length = 0;
}

function step(dt) {
  handleEvents();
  if (state === 'flying') {
    input.updateThrottle(dt);
    input.syncThrottle(flight);
    const controls = input.deflections();
    const sub = 2;
    for (let i = 0; i < sub; i++) {
      prevPos = { x: flight.x, y: flight.y, z: flight.z };
      flight.update(dt / sub, controls);
      updateMission();
      if (state !== 'flying') break;
    }
    audio.engine(flight.throttle, flight.speed);
    audio.warning(dt, flight.stalled);
  } else if (state === 'title') {
    titleOrbit += dt * 0.05;
    flight.propAngle += dt * 3;
  }
}

function render() {
  const w = canvas.width;
  const h = canvas.height;
  if (state === 'title') {
    // Slowly orbiting view of the aircraft waiting on the runway.
    const cx = flight.x + Math.sin(titleOrbit) * 42;
    const cy = flight.y + Math.cos(titleOrbit) * 42;
    renderer.camera.w = w;
    renderer.camera.h = h;
    const lookHeading = Math.atan2(flight.x - cx, flight.y - cy);
    renderer.camera.setView(cx, cy, flight.z + 9.5, lookHeading, -0.08);
    renderer.drawScene(world, flight, null, null, 0);
    hud.drawTitle(world, flight, selectedSortie, audio.muted);
    return;
  }

  if (state === 'result') {
    // Parked on the strip: view from the front quarter, panel over it.
    const cx = flight.x + 34;
    const cy = flight.y - 30;
    renderer.camera.setView(cx, cy, flight.z + 9, Math.atan2(flight.x - cx, flight.y - cy), -0.06);
    renderer.drawScene(world, flight, null, null, 0);
    hud.drawResult(flight, mission.sortie, resultData.breakdown, resultData.outcome);
    return;
  }

  renderer.camera.follow(flight);
  const active = mission ? mission.sortie.rings[mission.nextRing] : null;
  const following = mission ? mission.sortie.rings[mission.nextRing + 1] : null;
  renderer.drawScene(world, flight, active, following, flight.time);
  if (state === 'flying' || state === 'paused') {
    hud.drawFlight(flight, mission, renderer.camera);
    if (state === 'paused') hud.drawPaused();
  }
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  step(dt);
  render();
  requestAnimationFrame(loop);
}

// --- Staging for screenshots: same states, placed deterministically. ---
function applyStaging() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return;
  if (shot === 'title') {
    state = 'title';
    selectedSortie = 0;
    flight.reset(world.sorties[0]);
    titleOrbit = -2.52; // camera behind-left of the aircraft, runway ahead
    return;
  }
  startSortie(0);
  const sortie = mission.sortie;
  if (shot === 'flight') {
    // Airborne on the way to ring 3, two rings already flown cleanly.
    mission.ringPasses = [{ offset: 0.18, overCeiling: false }, { offset: 0.3, overCeiling: false }];
    mission.nextRing = 2;
    mission.score = 182;
    flight.onGround = false;
    flight.airborne = true;
    // On the ring 2 -> ring 3 line, banked towards the gate ahead.
    flight.x = 1495; flight.y = 1545; flight.z = 168;
    flight.heading = 1.93; flight.pitch = 0.02; flight.roll = 0.3;
    flight.speed = 57; flight.throttle = 0.72; flight.throttleTarget = 0.72;
    flight.fuel = 76; flight.time = 96;
    input.resetThrottle(0.72);
  } else if (shot === 'landing') {
    // On final: south of the field, lined up, slow and descending gently.
    mission.ringPasses = sortie.rings.map(() => ({ offset: 0.25, overCeiling: false }));
    mission.nextRing = sortie.rings.length;
    mission.score = 448;
    flight.onGround = false;
    flight.airborne = true;
    flight.x = 6; flight.y = -1080; flight.z = 74;
    flight.heading = 0; flight.pitch = -0.075; flight.roll = 0.01;
    flight.speed = 33; flight.throttle = 0.34; flight.throttleTarget = 0.34;
    flight.fuel = 41; flight.time = 231; flight.verticalSpeed = -2.5;
    input.resetThrottle(0.34);
  } else if (shot === 'result') {
    // A completed sortie, scored by the real scoring function.
    mission.ringPasses = [
      { offset: 0.12, overCeiling: false },
      { offset: 0.28, overCeiling: false },
      { offset: 0.2, overCeiling: false },
      { offset: 0.41, overCeiling: false },
      { offset: 0.33, overCeiling: false },
      { offset: 0.18, overCeiling: false },
    ];
    mission.nextRing = sortie.rings.length;
    flight.onGround = true;
    flight.landed = true;
    flight.stopped = true;
    flight.x = 0; flight.y = 260; // parked on the strip, past the threshold
    flight.z = 11.6;
    flight.speed = 0;
    flight.fuel = 38;
    flight.damage = 6;
    flight.time = 228;
    flight.touchdown = { sink: 1.6, speed: 31 };
    finishSortie();
  }
  prevPos = { x: flight.x, y: flight.y, z: flight.z };
}

window.addEventListener('resize', () => renderer.resize());
renderer.resize();
flight.reset(world.sorties[0]);
applyStaging();
requestAnimationFrame(loop);

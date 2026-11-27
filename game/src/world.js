// world.js — the valley: terrain heightfield, river, land use, scenery and
// the ring courses. One seeded build, shared by physics and rendering, so
// what the pilot sees is exactly what the aircraft collides with.

import { RUNWAY, SORTIES } from './config.js';
import { hash2, lerp, makeRng, smoothstep } from './random.js';

export const WORLD_HALF = 4200; // metres from centre to the mountain rim
const NOISE_CELL = 620; // value-noise grid spacing, metres
const noiseRng = makeRng(0x5eed1234);
const NOISE_GRID = [];
for (let i = 0; i < 256; i++) NOISE_GRID.push(noiseRng());

function noiseValue(ix, iy) {
  return NOISE_GRID[((ix & 15) << 4) | (iy & 15)];
}

// Two octaves of value noise, roughly in [-1, 1].
function fbm(x, y) {
  const gx = x / NOISE_CELL;
  const gy = y / NOISE_CELL;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = smoothstep(gx - ix);
  const fy = smoothstep(gy - iy);
  const a = lerp(noiseValue(ix, iy), noiseValue(ix + 1, iy), fx);
  const b = lerp(noiseValue(ix, iy + 1), noiseValue(ix + 1, iy + 1), fx);
  const base = lerp(a, b, fy) * 2 - 1;
  const fine = (hash2(Math.floor(x / 130), Math.floor(y / 130), 777) - 0.5) * 0.35;
  return base * 0.85 + fine;
}

// The river runs north-south, meandering around x = +1500.
export function riverCenterX(y) {
  return 1500 + 520 * Math.sin(y / 1350 + 0.7) + 140 * Math.sin(y / 430);
}

// Terrain height in metres above sea level. Deterministic for any (x, y).
export function groundHeight(x, y) {
  let h = 26 + fbm(x, y) * 22;

  // Carve the river channel.
  const riverDist = Math.abs(x - riverCenterX(y));
  if (riverDist < 130) {
    const t = smoothstep(Math.min(1, riverDist / 130));
    h = lerp(3.5, h, t);
  }

  // Flatten the airfield plateau.
  const fieldDist = Math.hypot(x - RUNWAY.x, y - RUNWAY.y);
  if (fieldDist < 850) {
    const t = smoothstep(Math.min(1, Math.max(0, (fieldDist - 480) / 370)));
    h = lerp(RUNWAY.elevation, h, t);
  }

  // Mountain rim far out.
  const rim = Math.max(Math.abs(x), Math.abs(y));
  if (rim > 3300) {
    const t = (rim - 3300) / 900;
    h += t * t * 260 * (1 + 0.3 * fbm(x * 0.4, y * 0.4));
  }
  return h;
}

export const LAND = { FIELD: 0, MEADOW: 1, FOREST: 2, WATER: 3, SAND: 4, APRON: 5 };

// Land use of a terrain cell (by its centre). Drives both colour and where
// trees and houses are planted.
export function landUse(cx, cy) {
  const riverDist = Math.abs(cx - riverCenterX(cy));
  if (riverDist < 48) return LAND.WATER;
  if (riverDist < 78) return LAND.SAND;
  const fieldDist = Math.hypot(cx - RUNWAY.x, cy - RUNWAY.y);
  if (fieldDist < 300) return LAND.APRON;
  const forestNoise = hash2(Math.floor(cx / 340), Math.floor(cy / 340), 4242);
  if (forestNoise > 0.66) return LAND.FOREST;
  const fieldHash = hash2(Math.floor(cx / 120), Math.floor(cy / 120), 99);
  return fieldHash > 0.42 ? LAND.FIELD : LAND.MEADOW;
}

const FIELD_PALETTE = ['#7fae4c', '#93b854', '#c9b458', '#a8bf5e', '#8fae4a', '#b7a44e'];
export function fieldColor(cx, cy) {
  const idx = Math.floor(hash2(Math.floor(cx / 120), Math.floor(cy / 120), 31) * FIELD_PALETTE.length);
  return FIELD_PALETTE[Math.min(FIELD_PALETTE.length - 1, idx)];
}

// Build the static world: scenery lists and per-sortie ring objects with
// their facing directions (a ring is flown through along the course).
export function buildWorld(seed) {
  const rng = makeRng(seed);
  const trees = [];
  const houses = [];

  // Forest trees and scattered farmhouses on a coarse scenery grid.
  for (let gx = -WORLD_HALF; gx < WORLD_HALF; gx += 120) {
    for (let gy = -WORLD_HALF; gy < WORLD_HALF; gy += 120) {
      const cx = gx + 60;
      const cy = gy + 60;
      const use = landUse(cx, cy);
      if (use === LAND.FOREST) {
        const count = 2 + Math.floor(rng() * 2);
        for (let i = 0; i < count; i++) {
          const tx = cx + (rng() - 0.5) * 100;
          const ty = cy + (rng() - 0.5) * 100;
          trees.push({ x: tx, y: ty, z: groundHeight(tx, ty), s: 0.8 + rng() * 0.7 });
        }
      } else if (use === LAND.FIELD && rng() < 0.05 && Math.hypot(cx - RUNWAY.x, cy - RUNWAY.y) > 750) {
        // Farmhouses keep clear of the airfield and its approaches.
        houses.push({ x: cx, y: cy, z: groundHeight(cx, cy), rot: rng() * Math.PI, farm: true });
      }
    }
  }

  // The village: a loose grid of houses south-east of the airfield.
  for (let i = 0; i < 16; i++) {
    const vx = 980 + (i % 4) * 85 + (rng() - 0.5) * 30;
    const vy = -1020 + Math.floor(i / 4) * 85 + (rng() - 0.5) * 30;
    houses.push({ x: vx, y: vy, z: groundHeight(vx, vy), rot: rng() * Math.PI, farm: false });
  }

  // Ring courses: each ring faces along the direction of travel.
  const sorties = SORTIES.map((sortie) => {
    const rings = sortie.rings.map((def, i) => {
      const prev = i === 0 ? { x: RUNWAY.x, y: RUNWAY.y - 200 } : sortie.rings[i - 1];
      const next = i === sortie.rings.length - 1 ? { x: RUNWAY.x, y: RUNWAY.y - 1400 } : sortie.rings[i + 1];
      let dx = next.x - prev.x;
      let dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      return {
        ...def,
        r: sortie.ringRadius,
        nx: dx,
        ny: dy,
        index: i,
      };
    });
    return { ...sortie, rings };
  });

  return { trees, houses, sorties, seed };
}

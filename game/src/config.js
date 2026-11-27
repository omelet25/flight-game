// config.js — tuning constants, sortie (mission) definitions and scoring.
// Everything about "what the game asks of the pilot" lives here; the flight
// model, renderer and HUD only read these values.

export const WORLD_SEED = 20261127;

// The airfield sits at the world origin. The runway runs south -> north,
// so take-off and landing both fly heading 000 (towards +y).
export const RUNWAY = {
  x: 0,
  y: 0,
  length: 900, // metres, threshold to threshold
  width: 46,
  heading: 0, // radians, 0 = north
  elevation: 10, // metres above sea level
};

export const AIRCRAFT = {
  stallSpeed: 26, // m/s, below this the wing stops helping
  maxSpeed: 78, // m/s, drag wall
  liftOffSpeed: 30, // m/s, rotation speed on the runway
  maxThrustAccel: 7.5, // m/s^2 at full throttle
  fuelBurnPerSecond: 0.42, // fuel units at full throttle
  gearHeight: 1.6, // metres between terrain and the fuselage origin
};

export const SCORING = {
  ringBase: 100, // points for a dead-centre ring
  ringEdgeFloor: 0.3, // fraction kept for a rim-grazing pass
  timeBonusPerSecond: 2, // under par time
  landingMaxBonus: 300, // perfect touchdown
  damagePenaltyPerPoint: 5, // per damage percent
};

// A sortie: take off, fly the rings in order, land back on the runway.
// Ring z is altitude above sea level; maxAlt (when set) is the ceiling for
// full credit on the low-level course.
export const SORTIES = [
  {
    id: 'circuit',
    name: 'Sortie 1 — Circuit Trainer',
    brief: 'Six wide rings over the fields, then land. Learn the valley.',
    parTime: 240,
    startFuel: 100,
    wind: { x: 0, y: 0 },
    rings: [
      { x: 260, y: 1150, z: 130 },
      { x: 950, y: 1750, z: 160 },
      { x: 1750, y: 1450, z: 150 },
      { x: 2150, y: 420, z: 130 },
      { x: 1550, y: -520, z: 120 },
      { x: 620, y: -1150, z: 110 },
    ],
    ringRadius: 27,
  },
  {
    id: 'lowgate',
    name: 'Sortie 2 — Low Gate Run',
    brief: 'Eight gates under the ceiling. Stay low, stay precise, watch fuel.',
    parTime: 260,
    startFuel: 82,
    wind: { x: 0, y: 0 },
    rings: [
      { x: 420, y: 900, z: 74, maxAlt: 95 },
      { x: 1150, y: 1250, z: 66, maxAlt: 88 },
      { x: 1750, y: 700, z: 60, maxAlt: 84 },
      { x: 1450, y: -150, z: 64, maxAlt: 86 },
      { x: 2050, y: -900, z: 70, maxAlt: 92 },
      { x: 1200, y: -1500, z: 62, maxAlt: 85 },
      { x: 350, y: -1250, z: 68, maxAlt: 90 },
      { x: -350, y: -500, z: 72, maxAlt: 94 },
    ],
    ringRadius: 23,
  },
  {
    id: 'crosswind',
    name: 'Sortie 3 — Crosswind Final',
    brief: 'Ten rings in a west crosswind. Crab into it, and mind the landing.',
    parTime: 330,
    startFuel: 88,
    wind: { x: 7, y: 0 }, // m/s pushing the aircraft east
    rings: [
      { x: -500, y: 1200, z: 140 },
      { x: 300, y: 2000, z: 170 },
      { x: 1300, y: 2100, z: 160 },
      { x: 2300, y: 1500, z: 150 },
      { x: 2600, y: 300, z: 140 },
      { x: 1900, y: -800, z: 130 },
      { x: 2400, y: -1900, z: 150 },
      { x: 1300, y: -2300, z: 140 },
      { x: 200, y: -1900, z: 120 },
      { x: -600, y: -900, z: 110 },
    ],
    ringRadius: 25,
  },
];

// Total score for a finished sortie. `record` is built by main.js from real
// flight events; the staged result screen uses the same function.
export function scoreSortie(sortie, record) {
  let ringPoints = 0;
  for (const pass of record.ringPasses) {
    const centreFactor = 1 - (1 - SCORING.ringEdgeFloor) * pass.offset;
    let points = SCORING.ringBase * centreFactor;
    if (pass.overCeiling) points *= 0.5;
    ringPoints += points;
  }
  const timeBonus = Math.max(0, Math.round((sortie.parTime - record.timeSeconds) * SCORING.timeBonusPerSecond));
  let landingBonus = 0;
  if (record.landed) {
    const sinkScore = Math.max(0, 1 - Math.max(0, record.touchdownSink - 1) / 5);
    const speedScore = Math.max(0, 1 - Math.max(0, record.touchdownSpeed - 34) / 30);
    landingBonus = Math.round(SCORING.landingMaxBonus * (0.65 * sinkScore + 0.35 * speedScore));
  }
  const damagePenalty = Math.round(record.damage * SCORING.damagePenaltyPerPoint);
  const total = Math.max(0, Math.round(ringPoints) + timeBonus + landingBonus - damagePenalty);
  return {
    ringPoints: Math.round(ringPoints),
    timeBonus,
    landingBonus,
    damagePenalty,
    total,
  };
}

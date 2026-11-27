// flight.js — aircraft state and the arcade flight model: throttle, lift,
// stall, coordinated turns, fuel burn, damage, take-off, landing and crash.
// Deliberately forgiving at approach speeds, strict when the pilot is
// careless: discipline is rewarded, recklessness is billed as damage.

import { AIRCRAFT, RUNWAY } from './config.js';
import { groundHeight } from './world.js';

const GRAVITY = 9.81;

export class Flight {
  constructor(world) {
    this.world = world;
    this.reset(null);
  }

  // Place the aircraft on the runway threshold, engine idling.
  reset(sortie) {
    this.sortie = sortie;
    this.x = RUNWAY.x;
    this.y = RUNWAY.y - RUNWAY.length / 2 + 60;
    this.z = RUNWAY.elevation + AIRCRAFT.gearHeight;
    this.heading = RUNWAY.heading; // radians, 0 = north
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0; // m/s along the flight path
    this.throttle = 0;
    this.throttleTarget = 0;
    this.fuel = sortie ? sortie.startFuel : 100;
    this.damage = 0;
    this.onGround = true;
    this.airborne = false;
    this.stalled = false;
    this.crashed = false;
    this.landed = false;
    this.stopped = false;
    this.verticalSpeed = 0; // m/s, for the HUD and touchdown judgement
    this.time = 0;
    this.propAngle = 0;
    this.touchdown = null; // filled at the moment of landing
    this.crashReason = '';
  }

  get wind() {
    return this.sortie ? this.sortie.wind : { x: 0, y: 0 };
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return {
      x: Math.sin(this.heading) * cp,
      y: Math.cos(this.heading) * cp,
      z: Math.sin(this.pitch),
    };
  }

  // One physics step. `input` = { pitch: -1..1, roll: -1..1, brake: bool }
  // where pitch +1 means "pull" (nose up) and roll +1 banks right.
  update(dt, input) {
    if (this.crashed || this.stopped) return;
    this.time += dt;

    // Throttle lever chases its target; an empty tank means no engine.
    const rate = 0.55 * dt;
    if (this.throttle < this.throttleTarget) this.throttle = Math.min(this.throttleTarget, this.throttle + rate);
    else this.throttle = Math.max(this.throttleTarget, this.throttle - rate);
    if (this.fuel <= 0) this.throttle = Math.max(0, this.throttle - dt * 0.8);
    this.fuel = Math.max(0, this.fuel - this.throttle * AIRCRAFT.fuelBurnPerSecond * dt);
    this.propAngle += dt * (2 + this.throttle * 55);

    // Control authority scales with airspeed and collapses in a stall.
    const authority = Math.min(1, this.speed / 34);
    this.stalled = this.airborne && this.speed < AIRCRAFT.stallSpeed;
    const stallFactor = this.stalled ? 0.35 : 1;

    if (this.onGround) {
      this.roll += (0 - this.roll) * Math.min(1, dt * 6);
      this.pitch += (0 - this.pitch) * Math.min(1, dt * 6);
    } else {
      const targetRoll = input.roll * 1.05;
      const targetPitch = input.pitch * 0.42 + (this.stalled ? -0.16 : 0);
      this.roll += (targetRoll - this.roll) * Math.min(1, dt * (2.6 * authority * stallFactor + 0.4));
      this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * (2.2 * authority * stallFactor + 0.4));
      this.pitch = Math.max(-0.6, Math.min(0.55, this.pitch));
      // Coordinated turn: bank becomes heading change.
      const turnRate = (Math.tan(this.roll) * GRAVITY) / Math.max(this.speed, 16);
      this.heading += turnRate * dt * 0.92;
    }

    // Speed: thrust, drag, and the gravity component along the path.
    // After touchdown the rollout friction is much higher, so a landed
    // aircraft actually stops on the strip instead of rolling forever.
    const thrust = this.throttle * AIRCRAFT.maxThrustAccel;
    const rolling = this.onGround ? (this.landed ? 2.1 : 0.25) : 0;
    const drag = 0.0016 * this.speed * this.speed + rolling;
    const slope = this.onGround ? 0 : GRAVITY * Math.sin(this.pitch) * 0.62;
    let accel = thrust - drag - slope;
    if (input.brake && this.onGround) accel -= 3.2;
    this.speed = Math.max(0, Math.min(AIRCRAFT.maxSpeed + 14, this.speed + accel * dt));

    // Lift-off and settling back down.
    const f = this.forward();
    const prevZ = this.z;
    if (this.onGround) {
      this.x += f.x * this.speed * dt + this.wind.x * dt * 0.15;
      this.y += f.y * this.speed * dt + this.wind.y * dt * 0.15;
      const gh = groundHeight(this.x, this.y) + AIRCRAFT.gearHeight;
      this.z = gh;
      this.verticalSpeed = 0;
      if (this.landed && this.speed < 0.5) {
        this.speed = 0;
        this.stopped = true;
      }
      if (this.speed >= AIRCRAFT.liftOffSpeed && input.pitch > 0.25) {
        this.onGround = false;
        this.airborne = true;
        this.pitch = 0.12;
      }
    } else {
      this.x += (f.x * this.speed + this.wind.x) * dt;
      this.y += (f.y * this.speed + this.wind.y) * dt;
      // Below stall speed the wing cannot hold the aircraft up: it sinks
      // even with the nose high, which is what makes a stall dangerous
      // (and what lets a dead-engine aircraft come down at all).
      let vz = f.z * this.speed;
      if (this.speed < AIRCRAFT.stallSpeed) vz -= (AIRCRAFT.stallSpeed - this.speed) * 0.5;
      this.z += vz * dt;
      this.verticalSpeed = vz;
      this.handleGroundContact(prevZ);
    }

    if (this.damage >= 100 && !this.crashed) {
      this.crashed = true;
      this.crashReason = 'The airframe gave up: damage reached 100%.';
    }
  }

  onRunwayStrip() {
    return (
      Math.abs(this.x - RUNWAY.x) <= RUNWAY.width / 2 + 6 &&
      Math.abs(this.y - RUNWAY.y) <= RUNWAY.length / 2 + 30
    );
  }

  handleGroundContact(prevZ) {
    const gh = groundHeight(this.x, this.y) + AIRCRAFT.gearHeight;
    // A small epsilon band counts as contact: an aircraft flown level at
    // exactly gear height over the strip is on the ground, not hovering.
    if (this.z > gh + 0.05) return;
    this.z = gh;
    const sink = -this.verticalSpeed; // positive when descending
    const onStrip = this.onRunwayStrip();

    if (onStrip && sink <= 3.2 && this.speed <= 46 && Math.abs(this.roll) < 0.3) {
      // A real landing: record it, then roll out on the strip.
      this.onGround = true;
      this.landed = true;
      this.touchdown = { sink: Math.max(0.4, sink), speed: this.speed };
      this.pitch = 0;
      this.roll = 0;
      if (this.speed < 0.4) this.stopped = true;
      return;
    }
    if (onStrip && sink <= 6 && this.speed <= 52) {
      // Firm arrival on the runway: damage, a bounce, stay flying.
      this.damage = Math.min(100, this.damage + 14 + sink * 2);
      this.verticalSpeed = 2.5;
      this.z = gh + 1.2;
      this.pitch = Math.max(this.pitch, 0.08);
      return;
    }
    // Anything else is terrain, or a landing the airframe cannot take.
    this.crashed = true;
    if (!onStrip) {
      this.crashReason = sink > 7
        ? 'Hit the ground descending too fast outside the runway.'
        : 'Put down on rough ground outside the runway.';
    } else {
      this.crashReason = 'Came in too hot and too steep for the runway to forgive.';
    }
  }
}

// Ring pass detection: the aircraft must cross the ring's plane, in the
// direction of travel, within the ring's radius. Returns the pass record
// or null. `prev` is the position before the step, `cur` after it.
export function checkRingPass(ring, prev, cur) {
  const dPrev = (prev.x - ring.x) * ring.nx + (prev.y - ring.y) * ring.ny;
  const dCur = (cur.x - ring.x) * ring.nx + (cur.y - ring.y) * ring.ny;
  if (dPrev >= 0 || dCur < 0) return null; // must cross front -> back
  const t = dPrev / (dPrev - dCur || 1);
  const cx = prev.x + (cur.x - prev.x) * t;
  const cy = prev.y + (cur.y - prev.y) * t;
  const cz = prev.z + (cur.z - prev.z) * t;
  const lateral = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  if (lateral > ring.r) return null;
  return {
    offset: Math.min(1, lateral / ring.r),
    overCeiling: ring.maxAlt ? cz > ring.maxAlt : false,
  };
}

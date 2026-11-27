// render.js — a small hand-rolled 3D projector on Canvas 2D: chase camera,
// flat-shaded terrain patchwork, river, runway, rings, trees, houses and
// the aircraft itself. No libraries; every polygon is projected, sorted
// far-to-near and filled here.

import { RUNWAY } from './config.js';
import { LAND, fieldColor, groundHeight, landUse } from './world.js';

const FOV = 1.08; // radians, vertical field of view
const VIEW_RADIUS = 2500; // metres of terrain drawn around the camera
const CELL = 125; // terrain cell size, metres

// Camera with a perspective project() shared by the scene and the HUD
// (the HUD asks where the next ring sits on screen).
export class Camera {
  constructor() {
    this.x = 0; this.y = 0; this.z = 0;
    this.fx = 0; this.fy = 1; this.fz = 0;
    this.rx = 1; this.ry = 0; this.rz = 0;
    this.ux = 0; this.uy = 0; this.uz = 1;
    this.w = 1280; this.h = 800;
  }

  // Chase view: behind and above the aircraft. The camera takes only
  // part of the aircraft's roll, so the horizon stays readable.
  follow(flight) {
    const cp = Math.cos(flight.pitch);
    const fx = Math.sin(flight.heading) * cp;
    const fy = Math.cos(flight.heading) * cp;
    const fz = Math.sin(flight.pitch);
    const back = 30;
    const up = 8.5;
    this.x = flight.x - fx * back;
    this.y = flight.y - fy * back;
    this.z = flight.z - fz * back + up;
    const groundZ = groundHeight(this.x, this.y) + 3;
    if (this.z < groundZ) this.z = groundZ;

    const camRoll = flight.roll * 0.55;
    const rx0 = Math.cos(flight.heading);
    const ry0 = -Math.sin(flight.heading);
    // up0 = right0 x forward
    const ux0 = ry0 * fz - 0 * fy;
    const uy0 = 0 * fx - rx0 * fz;
    const uz0 = rx0 * fy - ry0 * fx;
    this.rx = rx0 * Math.cos(camRoll) - ux0 * Math.sin(camRoll);
    this.ry = ry0 * Math.cos(camRoll) - uy0 * Math.sin(camRoll);
    this.rz = 0 - uz0 * Math.sin(camRoll);
    // Recompute up as right x forward for an orthonormal basis.
    this.fx = fx; this.fy = fy; this.fz = fz;
    this.ux = this.ry * fz - this.rz * fy;
    this.uy = this.rz * fx - this.rx * fz;
    this.uz = this.rx * fy - this.ry * fx;
  }

  // Fixed view used by the title screen: looking down the runway.
  setView(x, y, z, heading, pitch = 0, roll = 0) {
    this.x = x; this.y = y; this.z = z;
    const cp = Math.cos(pitch);
    this.fx = Math.sin(heading) * cp;
    this.fy = Math.cos(heading) * cp;
    this.fz = Math.sin(pitch);
    const rx0 = Math.cos(heading);
    const ry0 = -Math.sin(heading);
    const ux0 = ry0 * this.fz;
    const uy0 = -rx0 * this.fz;
    const uz0 = rx0 * this.fy - ry0 * this.fx;
    this.rx = rx0 * Math.cos(roll) - ux0 * Math.sin(roll);
    this.ry = ry0 * Math.cos(roll) - uy0 * Math.sin(roll);
    this.rz = -uz0 * Math.sin(roll);
    this.ux = this.ry * this.fz - this.rz * this.fy;
    this.uy = this.rz * this.fx - this.rx * this.fz;
    this.uz = this.rx * this.fy - this.ry * this.fx;
  }

  project(px, py, pz) {
    const dx = px - this.x;
    const dy = py - this.y;
    const dz = pz - this.z;
    const cx = dx * this.rx + dy * this.ry + dz * this.rz;
    const cy = dx * this.ux + dy * this.uy + dz * this.uz;
    const cz = dx * this.fx + dy * this.fy + dz * this.fz;
    const f = (this.h / 2) / Math.tan(FOV / 2);
    const safeZ = Math.max(cz, 1.2);
    return {
      x: this.w / 2 + (cx * f) / safeZ,
      y: this.h / 2 - (cy * f) / safeZ,
      depth: cz,
      scale: f / safeZ,
    };
  }
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((n & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

function fogFactor(depth) {
  if (depth < 900) return 1;
  if (depth > VIEW_RADIUS) return 0.45;
  return 1 - ((depth - 900) / (VIEW_RADIUS - 900)) * 0.55;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = new Camera();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.camera.w = this.canvas.width;
    this.camera.h = this.canvas.height;
  }

  drawScene(world, flight, activeRing, nextRing, timeSeconds) {
    const { ctx, camera } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Sky: gradient, sun and a few flat clouds.
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.75);
    sky.addColorStop(0, '#3f7ec2');
    sky.addColorStop(0.7, '#9ec7e8');
    sky.addColorStop(1, '#dceefb');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const sun = camera.project(camera.x + camera.fx * 3000 - 900, camera.y + camera.fy * 3000 + 400, camera.z + 700);
    if (sun.depth > 0) {
      ctx.fillStyle = 'rgba(255, 244, 190, 0.9)';
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 26 * (this.canvas.height / 800), 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawTerrain(world);
    this.drawRunway();
    this.drawScenery(world);
    if (activeRing) this.drawRing(activeRing, true, timeSeconds);
    if (nextRing && nextRing !== activeRing) this.drawRing(nextRing, false, timeSeconds);
    this.drawPlane(flight);
  }

  drawTerrain(world) {
    const { ctx, camera } = this;
    const minGX = Math.floor((camera.x - VIEW_RADIUS) / CELL);
    const maxGX = Math.floor((camera.x + VIEW_RADIUS) / CELL);
    const minGY = Math.floor((camera.y - VIEW_RADIUS) / CELL);
    const maxGY = Math.floor((camera.y + VIEW_RADIUS) / CELL);
    const cells = [];
    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gy = minGY; gy <= maxGY; gy++) {
        const cx = gx * CELL + CELL / 2;
        const cy = gy * CELL + CELL / 2;
        const dist = Math.hypot(cx - camera.x, cy - camera.y);
        if (dist > VIEW_RADIUS + CELL) continue;
        const ahead = (cx - camera.x) * camera.fx + (cy - camera.y) * camera.fy;
        if (ahead < -CELL * 2) continue;
        cells.push({ gx, gy, cx, cy, dist });
      }
    }
    cells.sort((a, b) => b.dist - a.dist);
    for (const cell of cells) {
      const x0 = cell.gx * CELL;
      const y0 = cell.gy * CELL;
      const x1 = x0 + CELL;
      const y1 = y0 + CELL;
      const pts = [
        camera.project(x0, y0, groundHeight(x0, y0)),
        camera.project(x1, y0, groundHeight(x1, y0)),
        camera.project(x1, y1, groundHeight(x1, y1)),
        camera.project(x0, y1, groundHeight(x0, y1)),
      ];
      if (pts.every((p) => p.depth < 2)) continue;
      const use = landUse(cell.cx, cell.cy);
      let color;
      if (use === LAND.WATER) color = '#3d6fb8';
      else if (use === LAND.SAND) color = '#cbb98a';
      else if (use === LAND.FOREST) color = '#4a7a35';
      else if (use === LAND.APRON) color = '#79a24e';
      else if (use === LAND.MEADOW) color = '#86b45a';
      else color = fieldColor(cell.cx, cell.cy);
      // Cheap slope shading from the height difference across the cell.
      const slope = (groundHeight(x1, y1) - groundHeight(x0, y0)) / CELL;
      const light = Math.max(0.72, Math.min(1.12, 1 - slope * 0.55));
      ctx.fillStyle = shade(color, light * fogFactor(cell.dist));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawRunway() {
    const { ctx, camera } = this;
    const hw = RUNWAY.width / 2;
    const hl = RUNWAY.length / 2;
    const z = RUNWAY.elevation + 0.15;
    const corners = [
      camera.project(RUNWAY.x - hw, RUNWAY.y - hl, z),
      camera.project(RUNWAY.x + hw, RUNWAY.y - hl, z),
      camera.project(RUNWAY.x + hw, RUNWAY.y + hl, z),
      camera.project(RUNWAY.x - hw, RUNWAY.y + hl, z),
    ];
    if (corners.some((p) => p.depth > 2)) {
      ctx.fillStyle = '#3c4147';
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath();
      ctx.fill();
      // Centreline dashes, drawn as true projected quads (a bounding-box
      // fill would smear a big pale rectangle across the strip).
      ctx.fillStyle = '#e8e8e2';
      for (let i = -4; i <= 4; i++) {
        const cy = RUNWAY.y + i * 95;
        const quad = [
          camera.project(RUNWAY.x - 1.2, cy - 16, z),
          camera.project(RUNWAY.x + 1.2, cy - 16, z),
          camera.project(RUNWAY.x + 1.2, cy + 16, z),
          camera.project(RUNWAY.x - 1.2, cy + 16, z),
        ];
        if (quad.some((p) => p.depth <= 2)) continue;
        ctx.beginPath();
        ctx.moveTo(quad[0].x, quad[0].y);
        for (let k = 1; k < 4; k++) ctx.lineTo(quad[k].x, quad[k].y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawScenery(world) {
    const { ctx, camera } = this;
    const items = [];
    for (const t of world.trees) {
      const d = Math.hypot(t.x - camera.x, t.y - camera.y);
      if (d < VIEW_RADIUS * 0.7) items.push({ kind: 'tree', o: t, d });
    }
    for (const hs of world.houses) {
      const d = Math.hypot(hs.x - camera.x, hs.y - camera.y);
      if (d < VIEW_RADIUS * 0.7) items.push({ kind: 'house', o: hs, d });
    }
    items.sort((a, b) => b.d - a.d);
    for (const item of items) {
      if (item.kind === 'tree') this.drawTree(item.o);
      else this.drawHouse(item.o);
    }
  }

  drawTree(t) {
    const { ctx, camera } = this;
    const base = camera.project(t.x, t.y, t.z);
    if (base.depth < 3) return;
    const s = base.scale * t.s;
    const top = camera.project(t.x, t.y, t.z + 11 * t.s);
    ctx.fillStyle = '#5a4632';
    ctx.fillRect(base.x - 0.35 * s, top.y + (base.y - top.y) * 0.45, 0.7 * s, base.y - (top.y + (base.y - top.y) * 0.45));
    ctx.fillStyle = shade('#3c6e2e', fogFactor(base.depth));
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x - 3.4 * s, base.y - (base.y - top.y) * 0.35);
    ctx.lineTo(base.x + 3.4 * s, base.y - (base.y - top.y) * 0.35);
    ctx.closePath();
    ctx.fill();
  }

  drawHouse(hs) {
    const { ctx, camera } = this;
    const base = camera.project(hs.x, hs.y, hs.z);
    if (base.depth < 3) return;
    const s = base.scale;
    const wHalf = 6 * s;
    const hTop = camera.project(hs.x, hs.y, hs.z + 7);
    ctx.fillStyle = shade(hs.farm ? '#b8a888' : '#c9c2b2', fogFactor(base.depth));
    ctx.fillRect(base.x - wHalf, hTop.y, wHalf * 2, base.y - hTop.y);
    const roof = camera.project(hs.x, hs.y, hs.z + 10.5);
    ctx.fillStyle = shade('#8a4a38', fogFactor(base.depth));
    ctx.beginPath();
    ctx.moveTo(base.x - wHalf * 1.15, hTop.y);
    ctx.lineTo(roof.x, roof.y);
    ctx.lineTo(base.x + wHalf * 1.15, hTop.y);
    ctx.closePath();
    ctx.fill();
  }

  drawRing(ring, active, timeSeconds) {
    const { ctx, camera } = this;
    const SEG = 28;
    // Ring plane basis: normal (nx, ny, 0); build in-plane axes.
    const ax = -ring.ny;
    const ay = ring.nx;
    const pts = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const px = ring.x + Math.cos(a) * ring.r * ax;
      const py = ring.y + Math.cos(a) * ring.r * ay;
      const pz = ring.z + Math.sin(a) * ring.r;
      pts.push(camera.project(px, py, pz));
    }
    if (pts[0].depth < 2) return;
    const pulse = active ? 0.75 + 0.25 * Math.sin(timeSeconds * 4) : 0.5;
    ctx.strokeStyle = active ? `rgba(255, 176, 32, ${pulse})` : 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = Math.max(2, pts[0].scale * 1.1);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  // The aircraft, drawn as flat-shaded polygons in its own frame.
  drawPlane(flight) {
    const { ctx, camera } = this;
    const cp = Math.cos(flight.pitch);
    const F = { x: Math.sin(flight.heading) * cp, y: Math.cos(flight.heading) * cp, z: Math.sin(flight.pitch) };
    const R0 = { x: Math.cos(flight.heading), y: -Math.sin(flight.heading), z: 0 };
    const U0 = {
      x: R0.y * F.z - R0.z * F.y,
      y: R0.z * F.x - R0.x * F.z,
      z: R0.x * F.y - R0.y * F.x,
    };
    const R = {
      x: R0.x * Math.cos(flight.roll) - U0.x * Math.sin(flight.roll),
      y: R0.y * Math.cos(flight.roll) - U0.y * Math.sin(flight.roll),
      z: R0.z * Math.cos(flight.roll) - U0.z * Math.sin(flight.roll),
    };
    const U = {
      x: R.y * F.z - R.z * F.y,
      y: R.z * F.x - R.x * F.z,
      z: R.x * F.y - R.y * F.x,
    };
    const toWorld = (lx, ly, lz) => ({
      x: flight.x + R.x * lx + F.x * ly + U.x * lz,
      y: flight.y + R.y * lx + F.y * ly + U.y * lz,
      z: flight.z + R.z * lx + F.z * ly + U.z * lz,
    });
    // Faces: [list of local points, colour]. Local: x right, y forward, z up.
    const faces = [
      [[[-0.7, -5.2, 0.2], [0.7, -5.2, 0.2], [0.55, 3.4, 0.35], [-0.55, 3.4, 0.35]], '#d8dde2'], // fuselage top
      [[[-0.7, -5.2, 0.2], [-0.55, 3.4, 0.35], [-0.5, 3.4, -0.55], [-0.65, -5.2, -0.5]], '#aeb6bd'], // left side
      [[[0.7, -5.2, 0.2], [0.65, -5.2, -0.5], [0.5, 3.4, -0.55], [0.55, 3.4, 0.35]], '#c3c9cf'], // right side
      [[[-6.4, 0.4, 0.55], [6.4, 0.4, 0.55], [6.0, -1.1, 0.55], [-6.0, -1.1, 0.55]], '#e4572e'], // main wing
      [[[-2.6, -5.4, 0.7], [2.6, -5.4, 0.7], [2.4, -6.1, 0.7], [-2.4, -6.1, 0.7]], '#e4572e'], // tailplane
      [[[0, -6.15, 2.4], [0, -5.2, 0.4], [0, -6.3, 0.4]], '#e4572e'], // fin
      [[[-0.5, 1.9, 0.95], [0.5, 1.9, 0.95], [0.42, 0.6, 0.9], [-0.42, 0.6, 0.9]], '#2b3a4a'], // canopy
    ];
    const projected = faces.map(([verts, color]) => {
      const pts = verts.map(([lx, ly, lz]) => {
        const wpt = toWorld(lx, ly, lz);
        return camera.project(wpt.x, wpt.y, wpt.z);
      });
      const depth = pts.reduce((s, p) => s + p.depth, 0) / pts.length;
      return { pts, color, depth };
    });
    projected.sort((a, b) => b.depth - a.depth);
    for (const face of projected) {
      if (face.pts.every((p) => p.depth < 1.5)) continue;
      ctx.fillStyle = face.color;
      ctx.beginPath();
      ctx.moveTo(face.pts[0].x, face.pts[0].y);
      for (let i = 1; i < face.pts.length; i++) ctx.lineTo(face.pts[i].x, face.pts[i].y);
      ctx.closePath();
      ctx.fill();
    }
    // Propeller: a translucent disc plus two blades at the nose.
    const nose = toWorld(0, 3.6, 0);
    const np = camera.project(nose.x, nose.y, nose.z);
    if (np.depth > 1.5) {
      const r = np.scale * 1.55;
      ctx.fillStyle = 'rgba(40, 44, 48, 0.18)';
      ctx.beginPath();
      ctx.arc(np.x, np.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 32, 36, 0.55)';
      ctx.lineWidth = Math.max(1.5, np.scale * 0.22);
      const a = flight.propAngle;
      ctx.beginPath();
      ctx.moveTo(np.x - Math.cos(a) * r, np.y - Math.sin(a) * r);
      ctx.lineTo(np.x + Math.cos(a) * r, np.y + Math.sin(a) * r);
      ctx.stroke();
    }
  }
}

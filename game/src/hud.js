// hud.js — everything drawn over the 3D view: the compass strip, the
// artificial horizon, round gauges for speed and altitude, throttle /
// fuel / damage bars, warnings, the target marker, and the title, pause
// and result panels. The instruments are drawn to look flown with:
// needles, ticks, coloured arcs and digital readouts that agree with the
// flight model (D8: the numbers shown are the model's own numbers).

import { AIRCRAFT } from './config.js';
import { groundHeight } from './world.js';

const MS_TO_KT = 1.94384;
const M_TO_FT = 3.28084;

export function headingDeg(flight) {
  let deg = (flight.heading * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  return deg;
}

function panel(ctx, x, y, w, h, alpha = 0.55) {
  ctx.fillStyle = `rgba(10, 16, 22, ${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
}

function bar(ctx, x, y, w, h, frac, color, label, text) {
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
  ctx.fillStyle = '#eef3f6';
  ctx.font = `600 ${Math.round(h * 0.92)}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`${label} ${text}`, x, y - 4);
}

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  drawFlight(flight, mission, camera) {
    const { ctx } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const u = h / 800; // scale unit so the layout survives resizing

    this.drawCompass(flight, w / 2, 16 * u, u);
    this.drawMissionPanel(flight, mission, 18 * u, 16 * u, u);
    this.drawHorizon(flight, 128 * u, h - 128 * u, 96 * u);
    this.drawGauges(flight, w - 210 * u, h - 128 * u, u);
    this.drawBars(flight, w - 330 * u, 16 * u, u);
    this.drawTargetMarker(flight, mission, camera, u);
    this.drawWarnings(flight, w / 2, h * 0.3, u);
  }

  drawCompass(flight, cx, y, u) {
    const { ctx } = this;
    const width = 340 * u;
    panel(ctx, cx - width / 2, y, width, 40 * u, 0.5);
    const deg = headingDeg(flight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - width / 2 + 6, y, width - 12, 40 * u);
    ctx.clip();
    ctx.fillStyle = '#eef3f6';
    ctx.font = `600 ${15 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (let d = -60; d <= 60; d += 5) {
      const shown = ((Math.round((deg + d) / 5) * 5) % 360 + 360) % 360;
      const x = cx + ((shown - deg + 540) % 360 - 180) * (width / 120);
      if (x < cx - width / 2 || x > cx + width / 2) continue;
      if (shown % 30 === 0) {
        const label = shown === 0 ? 'N' : shown === 90 ? 'E' : shown === 180 ? 'S' : shown === 270 ? 'W' : String(shown / 10).padStart(2, '0');
        ctx.fillText(label, x, y + 25 * u);
      } else {
        ctx.fillRect(x, y + 26 * u, 1.5, 8 * u);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#ffb020';
    ctx.beginPath();
    ctx.moveTo(cx - 7 * u, y + 40 * u);
    ctx.lineTo(cx + 7 * u, y + 40 * u);
    ctx.lineTo(cx, y + 48 * u);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${17 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${String(Math.round(deg)).padStart(3, '0')}°`, cx, y + 66 * u);
  }

  drawMissionPanel(flight, mission, x, y, u) {
    const { ctx } = this;
    panel(ctx, x, y, 252 * u, 118 * u, 0.5);
    ctx.fillStyle = '#eef3f6';
    ctx.textAlign = 'left';
    ctx.font = `700 ${16 * u}px system-ui, sans-serif`;
    ctx.fillText(mission.sortie.name.split('—')[1]?.trim() || mission.sortie.name, x + 12 * u, y + 26 * u);
    ctx.font = `600 ${19 * u}px system-ui, sans-serif`;
    const ringLabel = mission.nextRing >= mission.sortie.rings.length
      ? 'RINGS DONE'
      : `RING ${mission.nextRing + 1} / ${mission.sortie.rings.length}`;
    ctx.fillText(ringLabel, x + 12 * u, y + 54 * u);
    ctx.font = `500 ${15 * u}px system-ui, sans-serif`;
    const mins = Math.floor(flight.time / 60);
    const secs = Math.floor(flight.time % 60);
    ctx.fillText(`TIME ${mins}:${String(secs).padStart(2, '0')}   SCORE ${mission.score}`, x + 12 * u, y + 80 * u);
    if (mission.nextRingPos) {
      const dist = Math.round(mission.nextRingPos.dist);
      ctx.fillText(`NEXT RING ${dist} m`, x + 12 * u, y + 104 * u);
    } else {
      ctx.fillStyle = '#ffb020';
      ctx.fillText('ALL RINGS — LAND ON THE RUNWAY', x + 12 * u, y + 104 * u);
    }
  }

  drawHorizon(flight, cx, cy, r) {
    const { ctx } = this;
    ctx.save();
    panel(ctx, cx - r - 8, cy - r - 8, (r + 8) * 2, (r + 8) * 2, 0.5);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-flight.roll);
    const pitchPx = (flight.pitch * r) / 0.5;
    ctx.fillStyle = '#5b9bd5';
    ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
    ctx.fillStyle = '#8a6b42';
    ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    for (const p of [-0.3, -0.15, 0.15, 0.3]) {
      const yy = (p * r) / 0.5 + pitchPx;
      const len = p === 0 ? r * 1.6 : r * 0.4;
      ctx.beginPath();
      ctx.moveTo(-len / 2, yy);
      ctx.lineTo(len / 2, yy);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed aircraft symbol and bezel.
    ctx.strokeStyle = '#ffb020';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy);
    ctx.lineTo(cx - r * 0.16, cy);
    ctx.lineTo(cx - r * 0.16, cy + r * 0.12);
    ctx.moveTo(cx + r * 0.55, cy);
    ctx.lineTo(cx + r * 0.16, cy);
    ctx.lineTo(cx + r * 0.16, cy + r * 0.12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#eef3f6';
    ctx.font = `600 ${13 * (r / 96)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('ATT', cx, cy + r + 22 * (r / 96));
  }

  gauge(cx, cy, r, frac, label, digital, color) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(10,16,22,0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = i / 10 <= frac ? color : 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
      ctx.lineTo(cx + Math.cos(a) * r * 0.96, cy + Math.sin(a) * r * 0.96);
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffb020';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.stroke();
    ctx.fillStyle = '#eef3f6';
    ctx.font = `700 ${r * 0.34}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(digital, cx, cy + r * 0.52);
    ctx.font = `600 ${r * 0.2}px system-ui, sans-serif`;
    ctx.fillText(label, cx, cy + r * 0.78);
  }

  drawGauges(flight, cx, cy, u) {
    const kt = flight.speed * MS_TO_KT;
    const altFt = flight.z * M_TO_FT;
    const aglFt = (flight.z - groundHeight(flight.x, flight.y)) * M_TO_FT;
    this.gauge(cx - 62 * u, cy, 52 * u, kt / 160, 'SPD KT', String(Math.round(kt)), '#7fd08a');
    this.gauge(cx + 62 * u, cy, 52 * u, altFt / 3000, 'ALT FT', String(Math.round(altFt)), '#7fb8e8');
    const { ctx } = this;
    ctx.fillStyle = '#eef3f6';
    ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const vs = Math.round(flight.verticalSpeed * M_TO_FT * 60);
    ctx.fillText(`V/S ${vs >= 0 ? '+' : ''}${vs} FPM   AGL ${Math.max(0, Math.round(aglFt))} FT`, cx, cy + 84 * u);
  }

  drawBars(flight, x, y, u) {
    const wbar = 220 * u;
    bar(this.ctx, x, y + 26 * u, wbar, 13 * u, flight.throttle, '#ffb020', 'THR', `${Math.round(flight.throttle * 100)}%`);
    const fuelColor = flight.fuel < 20 ? '#e4572e' : '#7fd08a';
    bar(this.ctx, x, y + 66 * u, wbar, 13 * u, flight.fuel / 100, fuelColor, 'FUEL', `${Math.round(flight.fuel)}`);
    const dmgColor = flight.damage > 50 ? '#e4572e' : '#b8c4cc';
    bar(this.ctx, x, y + 106 * u, wbar, 13 * u, flight.damage / 100, dmgColor, 'DMG', `${Math.round(flight.damage)}%`);
  }

  drawTargetMarker(flight, mission, camera, u) {
    if (!mission.nextRingPos) return;
    const { ctx } = this;
    const p = camera.project(mission.nextRingPos.x, mission.nextRingPos.y, mission.nextRingPos.z);
    if (p.depth < 4) return;
    const x = Math.max(30, Math.min(this.canvas.width - 30, p.x));
    const y = Math.max(60, Math.min(this.canvas.height - 30, p.y));
    ctx.strokeStyle = '#ffb020';
    ctx.lineWidth = 2.5;
    const r = 15 * u;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffb020';
    ctx.font = `700 ${13 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(mission.nextRingPos.dist)} m`, x, y + r + 15 * u);
  }

  drawWarnings(flight, cx, y, u) {
    const { ctx } = this;
    const warnings = [];
    if (flight.stalled) warnings.push('STALL');
    if (flight.fuel <= 0) warnings.push('FUEL EMPTY');
    else if (flight.fuel < 18) warnings.push('LOW FUEL');
    if (flight.damage > 60) warnings.push('AIRFRAME DAMAGE');
    const agl = flight.z - groundHeight(flight.x, flight.y);
    if (flight.airborne && agl < 26 && flight.verticalSpeed < -6) warnings.push('PULL UP');
    if (!warnings.length) return;
    ctx.font = `800 ${26 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    warnings.forEach((text, i) => {
      ctx.fillStyle = i === 0 ? '#ff5a3c' : '#ffb020';
      ctx.fillText(text, cx, y + i * 34 * u);
    });
  }

  drawTitle(world, flight, selected, muted) {
    const { ctx } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const u = h / 800;
    ctx.fillStyle = 'rgba(8, 14, 20, 0.45)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${64 * u}px Georgia, serif`;
    ctx.fillText('VALLEY CIRCUIT', w / 2, h * 0.2);
    ctx.font = `500 ${20 * u}px system-ui, sans-serif`;
    ctx.fillStyle = '#dceefb';
    ctx.fillText('A low-and-slow flight rally over one green valley', w / 2, h * 0.2 + 38 * u);

    const cardW = 300 * u;
    const gap = 22 * u;
    const total = cardW * 3 + gap * 2;
    world.sorties.forEach((sortie, i) => {
      const x = w / 2 - total / 2 + i * (cardW + gap);
      const y = h * 0.36;
      panel(ctx, x, y, cardW, 168 * u, i === selected ? 0.82 : 0.6);
      if (i === selected) {
        ctx.strokeStyle = '#ffb020';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, 168 * u, 10);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${19 * u}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(sortie.name, x + 16 * u, y + 34 * u);
      ctx.font = `400 ${14.5 * u}px system-ui, sans-serif`;
      ctx.fillStyle = '#cfe0ec';
      wrapText(ctx, sortie.brief, x + 16 * u, y + 62 * u, cardW - 32 * u, 20 * u);
      ctx.fillStyle = '#ffb020';
      ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
      ctx.fillText(`${sortie.rings.length} RINGS · PAR ${Math.floor(sortie.parTime / 60)}:${String(sortie.parTime % 60).padStart(2, '0')} · KEY ${i + 1}`, x + 16 * u, y + 148 * u);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${19 * u}px system-ui, sans-serif`;
    ctx.fillText('ENTER or CLICK — take off', w / 2, h * 0.68);
    ctx.font = `400 ${15.5 * u}px system-ui, sans-serif`;
    ctx.fillStyle = '#cfe0ec';
    ctx.fillText('Arrows pitch & roll · W/S throttle · Space brake · mouse steers, wheel is throttle', w / 2, h * 0.68 + 30 * u);
    ctx.fillText(`R restart · P pause · M sound (${muted ? 'off' : 'on'}) · Fly the rings in order, then land on the runway`, w / 2, h * 0.68 + 56 * u);
    ctx.fillText(`Stall below ${Math.round(AIRCRAFT.stallSpeed * MS_TO_KT)} kt — keep speed up in turns`, w / 2, h * 0.68 + 82 * u);
  }

  drawPaused() {
    const { ctx } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.fillStyle = 'rgba(8, 14, 20, 0.55)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${44 * (h / 800)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', w / 2, h / 2);
    ctx.font = `500 ${17 * (h / 800)}px system-ui, sans-serif`;
    ctx.fillText('P — resume', w / 2, h / 2 + 40 * (h / 800));
  }

  drawResult(flight, sortie, breakdown, outcome) {
    const { ctx } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const u = h / 800;
    const pw = 520 * u;
    const ph = 430 * u;
    const x = w / 2 - pw / 2;
    const y = h / 2 - ph / 2;
    panel(ctx, x, y, pw, ph, 0.82);
    ctx.textAlign = 'center';
    ctx.fillStyle = outcome.landed ? '#7fd08a' : '#ff5a3c';
    ctx.font = `800 ${34 * u}px system-ui, sans-serif`;
    ctx.fillText(outcome.landed ? 'SORTIE COMPLETE' : 'SORTIE OVER', w / 2, y + 52 * u);
    ctx.fillStyle = '#eef3f6';
    ctx.font = `500 ${16 * u}px system-ui, sans-serif`;
    ctx.fillText(sortie.name, w / 2, y + 80 * u);
    if (!outcome.landed && outcome.reason) {
      ctx.fillStyle = '#ffb020';
      wrapText(ctx, outcome.reason, x + 40 * u, y + 112 * u, pw - 80 * u, 22 * u, 'center');
    }
    const rows = [
      [`Rings (${outcome.ringsFlown}/${sortie.rings.length})`, breakdown.ringPoints],
      ['Time bonus', breakdown.timeBonus],
      ['Landing bonus', breakdown.landingBonus],
      ['Damage penalty', -breakdown.damagePenalty],
    ];
    ctx.font = `500 ${18 * u}px system-ui, sans-serif`;
    rows.forEach(([label, value], i) => {
      const ry = y + 168 * u + i * 36 * u;
      ctx.fillStyle = '#cfe0ec';
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 46 * u, ry);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'right';
      ctx.fillText(String(value), x + pw - 46 * u, ry);
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(x + 46 * u, y + 322 * u);
    ctx.lineTo(x + pw - 46 * u, y + 322 * u);
    ctx.stroke();
    ctx.fillStyle = '#ffb020';
    ctx.font = `800 ${30 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('TOTAL', x + 46 * u, y + 362 * u);
    ctx.textAlign = 'right';
    ctx.fillText(String(breakdown.total), x + pw - 46 * u, y + 362 * u);
    ctx.fillStyle = '#cfe0ec';
    ctx.font = `500 ${15 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('R — fly it again · ENTER — back to the airfield', w / 2, y + ph - 18 * u);
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, align = 'left') {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = align;
  const drawX = align === 'center' ? x + maxWidth / 2 : x;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, drawX, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, drawX, yy);
  ctx.textAlign = prevAlign;
}

// hud.js — the instruments and screens, all drawn on the canvas so the
// screenshots show them lit: a row of round gauges, airspeed and altitude
// tapes, a heading compass, a sortie checklist, a mini-map and airframe
// panel, the dispatcher Mara's decision call, and the title / pause /
// crash / win screens.

import { knots, feet, headingDeg } from './flight.js';
import { RUNWAY, TOWN, WATER_LEVEL } from './terrain.js';

export const QUANT_LINE = '3 SORTIES · 8 RINGS · 2 ENDINGS · PROVED FLYABLE';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 20, 32, 0.62)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
}

function text(ctx, str, x, y, size, color, align = 'left', bold = false) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// Airspeed tape (left) and altitude tape (right).
function drawTapes(ctx, width, height, flight) {
  const kt = knots(flight.speed);
  const alt = feet(flight.y);
  panel(ctx, 14, 150, 110, 300);
  text(ctx, 'AIRSPEED', 69, 168, 10, '#9fc6e8', 'center', true);
  for (let d = -60; d <= 60; d += 20) {
    const v = kt + d;
    if (v < 0) continue;
    const y = 300 - d * 2.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(26, y); ctx.stroke();
    text(ctx, String(v), 66, y, 13, '#dfeefc', 'center');
  }
  ctx.fillStyle = '#ffb020';
  ctx.fillRect(14, 292, 110, 24);
  text(ctx, `${kt} kt`, 69, 304, 17, '#101820', 'center', true);
  panel(ctx, width - 124, 150, 110, 300);
  text(ctx, 'ALTITUDE', width - 69, 168, 10, '#9fc6e8', 'center', true);
  for (let d = -600; d <= 600; d += 200) {
    const v = alt + d;
    if (v < 0) continue;
    const y = 300 - d * 0.22;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(width - 26, y); ctx.lineTo(width - 14, y); ctx.stroke();
    text(ctx, String(v), width - 66, y, 13, '#dfeefc', 'center');
  }
  ctx.fillStyle = '#ffb020';
  ctx.fillRect(width - 124, 292, 110, 24);
  text(ctx, `${alt} ft`, width - 69, 304, 17, '#101820', 'center', true);
}

// Heading compass strip across the top.
function drawCompass(ctx, width, flight) {
  const hdg = headingDeg(flight.heading);
  panel(ctx, width / 2 - 190, 14, 380, 44);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const h = (Math.round(hdg) + d + 360) % 360;
    const x = width / 2 + d * 2.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, 52); ctx.stroke();
    const label = names[h] || String(h);
    text(ctx, label, x, 30, d === 0 ? 15 : 12, d === 0 ? '#ffb020' : '#dfeefc', 'center', d === 0);
  }
  ctx.fillStyle = '#ffb020';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 6, 58); ctx.lineTo(width / 2 + 6, 58); ctx.lineTo(width / 2, 66);
  ctx.closePath(); ctx.fill();
}

// ---- The gauge row: seven round instruments along the bottom ----

function gaugeFace(ctx, cx, cy, r, label) {
  ctx.fillStyle = 'rgba(8, 20, 32, 0.78)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  text(ctx, label, cx, cy + r + 12, 11, '#9fc6e8', 'center', true);
}

function gaugeNeedle(ctx, cx, cy, r, angle, color = '#ffb020') {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.sin(angle) * (r - 8), cy - Math.cos(angle) * (r - 8));
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
}

function gaugeTicks(ctx, cx, cy, r, count, from, to) {
  for (let i = 0; i <= count; i++) {
    const a = from + ((to - from) * i) / count;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * (r - 4), cy - Math.cos(a) * (r - 4));
    ctx.lineTo(cx + Math.sin(a) * (r - 10), cy - Math.cos(a) * (r - 10));
    ctx.stroke();
  }
}

function drawGaugeRow(ctx, width, height, flight, ms) {
  // A dark strip behind the gauges so their labels read over any terrain.
  ctx.fillStyle = 'rgba(8, 20, 32, 0.55)';
  ctx.fillRect(330, height - 102, 700, 102);
  const y = height - 62, r = 30;
  const xs = [380, 480, 580, 680, 780, 880, 980];
  const kt = knots(flight.speed);
  const alt = feet(flight.y);
  const hdg = headingDeg(flight.heading);
  const vsi = Math.round(flight.vSpeed * 196.85); // ft/min

  // 1. Airspeed.
  gaugeFace(ctx, xs[0], y, r, 'AIRSPEED');
  gaugeTicks(ctx, xs[0], y, r, 5, -2.1, 2.1);
  gaugeNeedle(ctx, xs[0], y, r, -2.1 + (Math.min(160, kt) / 160) * 4.2);
  text(ctx, `${kt}`, xs[0], y + 12, 13, '#ffffff', 'center', true);
  // 2. Attitude.
  gaugeFace(ctx, xs[1], y, r, 'ATTITUDE');
  ctx.save();
  ctx.beginPath(); ctx.arc(xs[1], y, r - 3, 0, Math.PI * 2); ctx.clip();
  ctx.translate(xs[1], y);
  ctx.rotate(-flight.bank);
  const pp = flight.pitch * 90;
  ctx.fillStyle = '#5aa3d8';
  ctx.fillRect(-r, -r - pp, r * 2, r + pp);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-r, -pp, r * 2, r + pp);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-r, -pp); ctx.lineTo(r, -pp); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(xs[1] - 16, y); ctx.lineTo(xs[1] - 5, y);
  ctx.moveTo(xs[1] + 5, y); ctx.lineTo(xs[1] + 16, y);
  ctx.stroke();
  // 3. Altitude.
  gaugeFace(ctx, xs[2], y, r, 'ALTITUDE');
  gaugeTicks(ctx, xs[2], y, r, 5, -2.1, 2.1);
  gaugeNeedle(ctx, xs[2], y, r, -2.1 + (Math.min(2000, alt) / 2000) * 4.2);
  text(ctx, `${alt}`, xs[2], y + 12, 12, '#ffffff', 'center', true);
  // 4. Turn coordinator: a little plane that banks, plus a slip ball.
  gaugeFace(ctx, xs[3], y, r, 'TURN');
  ctx.save();
  ctx.translate(xs[3], y);
  ctx.rotate(-flight.bank * 0.7);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.stroke();
  ctx.restore();
  const ballX = xs[3] + Math.max(-14, Math.min(14, -flight.bank * 22));
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(xs[3], y + 20, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ballX, y + 20, 4, 0, Math.PI * 2); ctx.fill();
  // 5. Heading.
  gaugeFace(ctx, xs[4], y, r, 'HEADING');
  ctx.save();
  ctx.translate(xs[4], y);
  ctx.rotate(-flight.heading);
  text(ctx, 'N', 0, -r + 12, 11, '#ffb020', 'center', true);
  text(ctx, 'E', r - 12, 0, 11, '#dfeefc', 'center', true);
  text(ctx, 'S', 0, r - 12, 11, '#dfeefc', 'center', true);
  text(ctx, 'W', -r + 12, 0, 11, '#dfeefc', 'center', true);
  ctx.restore();
  text(ctx, `${Math.round(hdg)}°`, xs[4], y + 12, 12, '#ffffff', 'center', true);
  // 6. Vertical speed.
  gaugeFace(ctx, xs[5], y, r, 'VERT SPEED');
  gaugeTicks(ctx, xs[5], y, r, 4, -2.1, 2.1);
  gaugeNeedle(ctx, xs[5], y, r, Math.max(-2.1, Math.min(2.1, (vsi / 2000) * 2.1)));
  text(ctx, `${vsi}`, xs[5], y + 12, 11, '#ffffff', 'center', true);
  // 7. Fuel (arc) + throttle needle.
  gaugeFace(ctx, xs[6], y, r, 'FUEL · THR');
  ctx.strokeStyle = flight.fuel < 20 ? '#e84c3d' : '#7ed957';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(xs[6], y, r - 7, -Math.PI * 0.75, -Math.PI * 0.75 + (flight.fuel / 100) * Math.PI * 1.5);
  ctx.stroke();
  gaugeNeedle(ctx, xs[6], y, r - 4, -2.1 + flight.throttle * 4.2, '#37c8e8');
  text(ctx, `${Math.round(flight.fuel)}%`, xs[6], y + 12, 12, '#ffffff', 'center', true);
}

// ---- Left: sortie checklist + score. Right: mini-map + airframe ----

function drawChecklist(ctx, flight, ms) {
  const x = 18, y = 468, w = 200, h = 252;
  panel(ctx, x, y, w, h);
  text(ctx, 'SORTIE CHECKLIST', x + 12, y + 16, 12, '#9fc6e8', 'left', true);
  const m = ms.mission;
  const rows = m.rings.map((ring, i) => ({
    label: m.objective === 'land' ? `MARKER ${i + 1}` : `RING ${i + 1}`,
    done: i < ms.ringIndex,
  }));
  if (m.objective === 'land' || ms.limpHome) {
    rows.push({ label: 'LAND ON STRIP', done: ms.landedOk });
  }
  rows.forEach((row, i) => {
    const ry = y + 40 + i * 18;
    text(ctx, row.done ? '✓' : '○', x + 14, ry, 14, row.done ? '#7ed957' : '#8fa8bc', 'left', true);
    text(ctx, row.label, x + 36, ry, 13, row.done ? '#ffffff' : '#c8d8e6', 'left');
  });
  const scoreY = y + 40 + rows.length * 18 + 10;
  text(ctx, 'SCORE', x + 12, scoreY, 12, '#9fc6e8', 'left', true);
  text(ctx, String(ms.ringsHit * 100), x + 12, scoreY + 22, 24, '#ffb020', 'left', true);
  text(ctx, 'RINGS PAY +6 FUEL', x + 12, y + h - 14, 11, '#7ed957', 'left', true);
}

function drawSidePanel(ctx, width, flight, ms) {
  const x = width - 218, y = 468, w = 200, h = 150;
  panel(ctx, x, y, w, h);
  text(ctx, 'VALLEY MAP', x + 12, y + 16, 12, '#9fc6e8', 'left', true);
  const mx = x + 10, my = y + 30, mw = w - 20, mh = h - 40;
  const toMap = (wx, wz) => [mx + ((wx + 2900) / 5800) * mw, my + ((wz + 2900) / 5800) * mh];
  ctx.fillStyle = '#24351f';
  ctx.fillRect(mx, my, mw, mh);
  // Lake in the west.
  ctx.fillStyle = '#2e5f86';
  ctx.fillRect(mx, my, mw * 0.22, mh);
  // Runway strip.
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z - RUNWAY.length / 2);
  const [, ry2] = toMap(RUNWAY.x, RUNWAY.z + RUNWAY.length / 2);
  ctx.fillStyle = '#3a3f45';
  ctx.fillRect(rx - 2, ry, 4, ry2 - ry);
  // Town.
  const [tx, ty] = toMap(TOWN.x, TOWN.z);
  ctx.fillStyle = '#c98a3d';
  ctx.fillRect(tx - 3, ty - 3, 6, 6);
  // Rings.
  ms.mission.rings.forEach((ring, i) => {
    const [px, py] = toMap(ring.x, ring.z);
    ctx.strokeStyle = i === ms.ringIndex ? '#ffb020' : i < ms.ringIndex ? '#7ed957' : '#37c8e8';
    ctx.lineWidth = i === ms.ringIndex ? 2 : 1;
    ctx.beginPath(); ctx.arc(px, py, i === ms.ringIndex ? 4 : 3, 0, Math.PI * 2); ctx.stroke();
  });
  // The plane.
  const [px, py] = toMap(flight.x, flight.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-flight.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, 'N', x + w - 14, y + 16, 11, '#9fc6e8', 'center', true);

  // Airframe strip below the map.
  const ay = y + h + 10;
  panel(ctx, x, ay, w, 76);
  text(ctx, 'AIRFRAME', x + 12, ay + 14, 12, '#9fc6e8', 'left', true);
  text(ctx, 'SOUND', x + w - 12, ay + 14, 12, '#7ed957', 'right', true);
  // Top-view silhouette with the fuel state in it.
  ctx.strokeStyle = '#dfeefc';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 100, ay + 28); ctx.lineTo(x + 100, ay + 58);
  ctx.moveTo(x + 78, ay + 40); ctx.lineTo(x + 122, ay + 40);
  ctx.stroke();
  text(ctx, `FUEL ${Math.round(flight.fuel)}%  ·  THR ${Math.round(flight.throttle * 100)}%`, x + 12, ay + 62, 12, '#dfeefc', 'left');
}

// ---- Mara's decision call ----

export function drawDecision(ctx, width, decision) {
  const x = width / 2 - 310, y = 130, w = 620, h = 176;
  panel(ctx, x, y, w, h);
  ctx.fillStyle = 'rgba(255,176,32,0.14)';
  ctx.fillRect(x, y, w, h);
  text(ctx, 'MARA, VALLEY DISPATCH', x + 18, y + 20, 12, '#ffb020', 'left', true);
  text(ctx, '“Halfway there. Wind’s rising over the ridge — your call, pilot.”', x + 18, y + 44, 15, '#ffffff', 'left');
  text(ctx, 'YOUR CALL', x + 18, y + 76, 22, '#ffffff', 'left', true);
  // Countdown bar.
  const bw = 150;
  ctx.fillStyle = '#22384a';
  ctx.fillRect(x + w - bw - 18, y + 62, bw, 14);
  ctx.fillStyle = decision.t > 3 ? '#ffb020' : '#e84c3d';
  ctx.fillRect(x + w - bw - 18, y + 62, bw * (decision.t / 8), 14);
  text(ctx, `${Math.ceil(decision.t)}s`, x + w - bw - 26, y + 69, 15, '#ffffff', 'right', true);
  // The two numbered options.
  text(ctx, '1  LIMP HOME', x + 18, y + 110, 17, '#7ed957', 'left', true);
  text(ctx, 'fly the strip, bank the landing bonus', x + 150, y + 110, 14, '#dfeefc', 'left');
  text(ctx, '2  PRESS ON', x + 18, y + 140, 17, '#ff7a3c', 'left', true);
  text(ctx, 'all rings, +25% score — the wind is yours to beat', x + 150, y + 140, 14, '#dfeefc', 'left');
  text(ctx, 'press 1 or 2 — or click', x + 18, y + 166, 12, '#9fc6e8', 'left');
}

// Mission objective line under the compass.
export function drawObjective(ctx, width, mission, progress) {
  panel(ctx, width / 2 - 260, 66, 520, 30);
  text(ctx, progress, width / 2, 81, 15, '#ffffff', 'center', true);
}

// Big centre flash message (ring passed, warnings, results).
export function drawFlash(ctx, width, height, flash) {
  if (!flash || !flash.text) return;
  const alpha = Math.min(1, flash.left * 2);
  ctx.globalAlpha = alpha;
  text(ctx, flash.text, width / 2, height * 0.30, 34, flash.color || '#ffffff', 'center', true);
  if (flash.sub) text(ctx, flash.sub, width / 2, height * 0.30 + 36, 18, '#e8f2fa', 'center');
  ctx.globalAlpha = 1;
}

// Warning strip: stall, low fuel, terrain.
export function drawWarnings(ctx, width, height, flight, groundClearance) {
  const warns = [];
  if (flight.speed < 28 && flight.y > 40) warns.push('STALL — NOSE DOWN, ADD POWER');
  if (flight.fuel < 20 && flight.fuel > 0) warns.push('LOW FUEL');
  if (flight.fuel <= 0) warns.push('FUEL EMPTY — GLIDING');
  if (groundClearance < 30 && flight.y > 40) warns.push('TERRAIN — PULL UP');
  if (warns.length === 0) return;
  panel(ctx, width / 2 - 210, height - 150, 420, 34);
  text(ctx, warns.join('   ·   '), width / 2, height - 133, 15, '#ff5a4e', 'center', true);
}

export function drawHud(ctx, width, height, flight, mission, ms, progress, flash, clearance) {
  drawTapes(ctx, width, height, flight);
  drawCompass(ctx, width, flight);
  drawGaugeRow(ctx, width, height, flight, ms);
  drawChecklist(ctx, flight, ms);
  drawSidePanel(ctx, width, flight, ms);
  drawObjective(ctx, width, mission, progress);
  if (ms.decision) drawDecision(ctx, width, ms.decision);
  drawFlash(ctx, width, height, flash);
  drawWarnings(ctx, width, height, flight, clearance);
}

// ---- Screens ----

function screenBase(ctx, width, height, title, lines) {
  ctx.fillStyle = 'rgba(6, 16, 26, 0.62)';
  ctx.fillRect(0, 0, width, height);
  text(ctx, title, width / 2, 150, 54, '#ffffff', 'center', true);
  lines.forEach((line, i) => {
    text(ctx, line.text, width / 2, 230 + i * 34, 20, line.color || '#dfeefc', 'center', !!line.bold);
  });
}

export function drawTitle(ctx, width, height, missions, selected) {
  screenBase(ctx, width, height, 'SKYHOOK VALLEY', [
    { text: 'Alpine Airlift — fly rings, earn fuel, choose your ending', bold: true },
    { text: 'Every ring pays +6 fuel. Mara calls the shots from the valley floor.' },
    { text: '' },
  ]);
  missions.forEach((m, i) => {
    const y = 330 + i * 74;
    const sel = i === selected;
    ctx.fillStyle = sel ? 'rgba(255,176,32,0.92)' : 'rgba(255,255,255,0.10)';
    ctx.fillRect(width / 2 - 300, y, 600, 58);
    text(ctx, `${i + 1}. ${m.name}`, width / 2 - 280, y + 20, 22, sel ? '#101820' : '#ffffff', 'left', true);
    text(ctx, m.blurb, width / 2 - 280, y + 42, 15, sel ? '#3a2c10' : '#bcd6ea', 'left');
  });
  text(ctx, 'Arrows / WASD — pitch & bank · Shift — throttle · Space — brake · P — pause · 1/2/3 — pick a mission', width / 2, 590, 16, '#9fc6e8', 'center');
  text(ctx, 'Click a mission or press Enter to fly', width / 2, 626, 16, '#ffffff', 'center', true);
  text(ctx, QUANT_LINE, width / 2, 668, 15, '#ffb020', 'center', true);
}

export function drawPaused(ctx, width, height) {
  screenBase(ctx, width, height, 'PAUSED', [
    { text: 'Press P or click Resume to keep flying', bold: true },
  ]);
}

export function drawEnd(ctx, width, height, end) {
  const title = end.win ? end.title : 'CRASHED';
  const color = end.win ? '#7ed957' : '#ff5a4e';
  screenBase(ctx, width, height, title, [
    { text: end.line, color, bold: true },
    { text: end.detail },
    { text: `Score ${end.score}   ·   ${end.time}s in the air   ·   ${Math.round(end.fuel)}% fuel left` },
    { text: '' },
    { text: 'Press R to fly again, or Esc for the mission list', bold: true },
  ]);
  text(ctx, QUANT_LINE, width / 2, height - 60, 15, '#ffb020', 'center', true);
}

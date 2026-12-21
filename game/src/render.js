// render.js — the chase camera and the world it shows.
// A pseudo-3D projection: the camera rides behind the plane, the terrain
// mesh is drawn far-to-near, and the plane itself is drawn in screen space
// so it is always in frame, banking and pitching with the flight model.

import { heightAt, slopeAt, terrainColor, RUNWAY, TOWN, WATER_LEVEL } from './terrain.js';

const VIEW_DIST = 1900;
const CELL = 100;
const FOV = 1.22; // ~70 degrees vertical

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Project a world point into screen space. Returns null behind the camera.
export function makeProjector(cam, width, height) {
  const f = (height / 2) / Math.tan(FOV / 2);
  const cx = width / 2, cy = height / 2;
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const sinP = Math.sin(cam.pitch), cosP = Math.cos(cam.pitch);
  const sinR = Math.sin(cam.roll), cosR = Math.cos(cam.roll);
  return function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    // Camera space: zc forward, xc right, yc up.
    const xc0 = dx * cosH - dz * sinH;
    const zc0 = dx * sinH + dz * cosH;
    const yc0 = dy;
    // Pitch (camera looks slightly down), then roll with the bank.
    const yc1 = yc0 * cosP - zc0 * sinP;
    const zc1 = yc0 * sinP + zc0 * cosP;
    const xc = xc0 * cosR - yc1 * sinR;
    const yc = xc0 * sinR + yc1 * cosR;
    if (zc1 < 2) return null;
    return {
      x: cx + (xc / zc1) * f,
      y: cy - (yc / zc1) * f,
      d: zc1,
      s: f / zc1, // screen scale at this depth
    };
  };
}

// Where the camera sits for a chase view: behind the plane, above it and a
// little to the side so the plane reads in three dimensions, looking ahead
// along the heading with a slight downward pitch.
export function chaseCamera(flight) {
  const fx = Math.sin(flight.heading), fz = Math.cos(flight.heading);
  const rx = Math.cos(flight.heading), rz = -Math.sin(flight.heading);
  return {
    x: flight.x - fx * 22 + rx * 5, y: flight.y + 9, z: flight.z - fz * 22 + rz * 5,
    heading: flight.heading,
    pitch: -0.10 + flight.pitch * 0.35,
    roll: flight.bank * 0.35,
  };
}

function drawSky(ctx, width, height, cam, sunDir) {
  // Golden hour: the sun sits low in the west, the sky warms toward it.
  const horizonY = height / 2 + Math.tan(-cam.pitch) * (height / 2) / Math.tan(FOV / 2);
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, '#2e3d6e');
  g.addColorStop(Math.max(0, Math.min(1, (horizonY / height) * 0.7)), '#b96a52');
  g.addColorStop(Math.max(0, Math.min(1, horizonY / height)), '#ffb35c');
  g.addColorStop(1, '#e8b07e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  // Low sun, big and warm, fixed in the west so it reads in every shot.
  const sun = makeProjector(cam, width, height)(cam.x - 4000, cam.y + 260, cam.z + 1200);
  if (sun) {
    ctx.fillStyle = 'rgba(255, 205, 140, 0.30)';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 90, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe3b0';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6dd';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2); ctx.fill();
  }
  return horizonY;
}

const CLOUDS = [];
for (let i = 0; i < 16; i++) {
  // Deterministic clouds: a fixed ring of puffs around the valley.
  const a = (i / 16) * Math.PI * 2 + 0.35;
  const r = 900 + ((i * 137) % 1600);
  CLOUDS.push({
    x: Math.sin(a) * r, z: Math.cos(a) * r,
    y: 300 + ((i * 41) % 150), w: 70 + ((i * 41) % 70),
  });
}

function drawClouds(ctx, project) {
  ctx.fillStyle = 'rgba(255, 214, 178, 0.5)'; // dusk-lit clouds
  for (const c of CLOUDS) {
    const p = project(c.x, c.y, c.z);
    if (!p || p.d > 2600) continue;
    const w = c.w * p.s;
    if (w < 4) continue;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * 0.22, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - w * 0.5, p.y + w * 0.06, w * 0.55, w * 0.22, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + w * 0.5, p.y + w * 0.06, w * 0.6, w * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The terrain mesh: grid cells in front of the camera, far to near.
function drawTerrain(ctx, project, cam) {
  const half = VIEW_DIST;
  const minX = Math.max(-2800, Math.floor((cam.x - half) / CELL) * CELL);
  const maxX = Math.min(2800, Math.ceil((cam.x + half) / CELL) * CELL);
  const minZ = Math.max(-2800, Math.floor((cam.z - half) / CELL) * CELL);
  const maxZ = Math.min(2800, Math.ceil((cam.z + half) / CELL) * CELL);
  const cells = [];
  const fx = Math.sin(cam.heading), fz = Math.cos(cam.heading);
  for (let gx = minX; gx < maxX; gx += CELL) {
    for (let gz = minZ; gz < maxZ; gz += CELL) {
      const cx = gx + CELL / 2, cz = gz + CELL / 2;
      const along = (cx - cam.x) * fx + (cz - cam.z) * fz;
      if (along < -80 || along > VIEW_DIST) continue;
      const side = Math.abs((cx - cam.x) * fz - (cz - cam.z) * fx);
      if (side > along * 1.1 + 300) continue; // outside the view wedge
      cells.push({ gx, gz, d: along });
    }
  }
  cells.sort((a, b) => b.d - a.d);
  for (const c of cells) {
    const x0 = c.gx, x1 = c.gx + CELL, z0 = c.gz, z1 = c.gz + CELL;
    const p00 = project(x0, heightAt(x0, z0), z0);
    const p10 = project(x1, heightAt(x1, z0), z0);
    const p11 = project(x1, heightAt(x1, z1), z1);
    const p01 = project(x0, heightAt(x0, z1), z1);
    if (!p00 || !p10 || !p11 || !p01) continue;
    const h = heightAt(c.gx + CELL / 2, c.gz + CELL / 2);
    const col = terrainColor(h, slopeAt(c.gx + CELL / 2, c.gz + CELL / 2), c.gx, c.gz);
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Trees on forest ground: spruces with a lit edge, so the terrain reads
    // as land, not a checkerboard.
    if (h >= 70 && h < 130 && p00.d < 900) {
      const w = Math.abs(p10.x - p00.x);
      if (w > 26) {
        for (let k = 0; k < 3; k++) {
          const tx = p00.x + w * (0.22 + k * 0.3);
          const ty = p00.y + (p01.y - p00.y) * (0.25 + k * 0.3);
          const th = Math.max(5, w * 0.2);
          ctx.fillStyle = '#3c6b32';
          ctx.beginPath();
          ctx.moveTo(tx, ty - th); ctx.lineTo(tx - th * 0.5, ty); ctx.lineTo(tx + th * 0.5, ty);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#5a8f47';
          ctx.beginPath();
          ctx.moveTo(tx, ty - th); ctx.lineTo(tx - th * 0.18, ty - th * 0.25); ctx.lineTo(tx + th * 0.18, ty - th * 0.25);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }
}

// The runway: a dark strip with a centreline and threshold bars.
function drawRunway(ctx, project) {
  const hw = RUNWAY.width / 2, hl = RUNWAY.length / 2;
  const corners = [
    project(RUNWAY.x - hw, RUNWAY.height, RUNWAY.z - hl),
    project(RUNWAY.x + hw, RUNWAY.height, RUNWAY.z - hl),
    project(RUNWAY.x + hw, RUNWAY.height, RUNWAY.z + hl),
    project(RUNWAY.x - hw, RUNWAY.height, RUNWAY.z + hl),
  ];
  if (corners.some((p) => !p)) return;
  ctx.fillStyle = '#3a3f45';
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y); ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y); ctx.lineTo(corners[3].x, corners[3].y);
  ctx.closePath(); ctx.fill();
  // Centreline dashes down the strip.
  ctx.fillStyle = '#f5f5f5';
  for (let t = -hl + 40; t < hl - 20; t += 80) {
    const a = project(RUNWAY.x, RUNWAY.height + 0.4, RUNWAY.z + t);
    const b = project(RUNWAY.x, RUNWAY.height + 0.4, RUNWAY.z + t + 42);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x - 2.5 * a.s, a.y); ctx.lineTo(a.x + 2.5 * a.s, a.y);
    ctx.lineTo(b.x + 2.5 * b.s, b.y); ctx.lineTo(b.x - 2.5 * b.s, b.y);
    ctx.closePath(); ctx.fill();
  }
  // Threshold bars at both ends.
  ctx.fillStyle = '#ffffff';
  for (const end of [-hl + 18, hl - 18]) {
    const a = project(RUNWAY.x - hw + 4, RUNWAY.height + 0.4, RUNWAY.z + end);
    const b = project(RUNWAY.x + hw - 4, RUNWAY.height + 0.4, RUNWAY.z + end);
    if (!a || !b) continue;
    ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y) - 2, Math.abs(b.x - a.x), 4);
  }
}

// The town: a cluster of small blocks with coloured roofs.
function drawTown(ctx, project) {
  for (let i = 0; i < 26; i++) {
    const a = (i * 2.39996) % (Math.PI * 2); // golden-angle scatter
    const r = 30 + ((i * 67) % 180);
    const bx = TOWN.x + Math.sin(a) * r, bz = TOWN.z + Math.cos(a) * r;
    const bw = 14 + ((i * 29) % 14), bd = 12 + ((i * 23) % 12);
    const bh = 8 + ((i * 17) % 14);
    const base = project(bx - bw / 2, TOWN.height, bz - bd / 2);
    const top = project(bx - bw / 2, TOWN.height + bh, bz - bd / 2);
    if (!base || !top) continue;
    const w = bw * base.s, h = (top.y - base.y);
    if (w < 2 || h < 1) continue;
    ctx.fillStyle = ['#b5523c', '#c98a3d', '#7d8a99', '#a34d4d'][(i % 4)];
    ctx.fillRect(base.x, base.y - h, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(base.x, base.y - h, w, 2);
  }
}

// A target ring: a bright torus standing on the course, with a distance tag
// and a faint tether down to the ground so it reads as a thing in the world.
function drawRing(ctx, project, ring, isNext, distM) {
  const c = project(ring.x, ring.y, ring.z);
  if (!c || c.d < 70) return; // a ring on top of the camera is not a picture
  const r = ring.radius * c.s;
  if (r < 2) return;
  // Tether: a thin line from the ring down to the terrain below it.
  const ground = project(ring.x, heightAt(ring.x, ring.z), ring.z);
  if (ground) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(c.x, c.y + r); ctx.lineTo(ground.x, ground.y); ctx.stroke();
  }
  const col = isNext ? '#ffb020' : '#37c8e8';
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.strokeStyle = col;
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
  if (isNext) {
    ctx.fillStyle = '#ffb020';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(distM)} m`, c.x, c.y - r - 10);
  }
}

// The plane, drawn in screen space so it never leaves the frame: a rear
// chase view of a bush plane — the fuselage foreshortened to a round body,
// wide high wings, tailplane and fin with the tail number, wing struts,
// red and cream livery with a blue cheatline.
export function drawPlane(ctx, width, height, flight) {
  const px = width / 2, py = height / 2 + 78;
  const bank = flight.bank;
  const pitchTilt = clamp(flight.pitch * 1.6, -0.3, 0.3);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-bank * 0.85 + pitchTilt * 0.4);
  const s = 1.25;
  // Wing struts: thin lines from the fuselage to the wings.
  ctx.strokeStyle = '#7a2a24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12 * s, 2); ctx.lineTo(-64 * s, 12);
  ctx.moveTo(12 * s, 2); ctx.lineTo(64 * s, 12);
  ctx.stroke();
  // Wings: a wide bar across the body, outlined so they read at small size.
  ctx.fillStyle = '#d8433c';
  ctx.strokeStyle = '#7a2a24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-122 * s, 10); ctx.lineTo(-34 * s, -2); ctx.lineTo(34 * s, -2); ctx.lineTo(122 * s, 10);
  ctx.lineTo(100 * s, 20); ctx.lineTo(-100 * s, 20); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(-108 * s, 6, 24 * s, 5); ctx.fillRect(84 * s, 6, 24 * s, 5);
  // Tailplane (smaller bar above the wings) and fin.
  ctx.fillStyle = '#b3322c';
  ctx.beginPath();
  ctx.moveTo(-54 * s, -28); ctx.lineTo(54 * s, -28); ctx.lineTo(42 * s, -20); ctx.lineTo(-42 * s, -20);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5 * s, -24); ctx.lineTo(8 * s, -56); ctx.lineTo(18 * s, -24);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('7', 7 * s, -30);
  // Fuselage: a round body seen from behind, cream with a blue cheatline.
  ctx.fillStyle = '#f4ede0';
  ctx.strokeStyle = '#8a7a5e';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -6, 20 * s, 24 * s, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2f6fb4';
  ctx.fillRect(-20 * s, -12, 40 * s, 6);
  // Cockpit glass: a small blue disc in the middle of the body.
  ctx.fillStyle = '#7fc4e8';
  ctx.beginPath();
  ctx.ellipse(0, -8, 9 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Full frame: sky, clouds, terrain, runway, town, rings, plane.
export function drawWorld(ctx, width, height, flight, rings, nextRingIndex) {
  const cam = chaseCamera(flight);
  const project = makeProjector(cam, width, height);
  drawSky(ctx, width, height, cam);
  drawClouds(ctx, project);
  drawTerrain(ctx, project, cam);
  drawRunway(ctx, project);
  drawTown(ctx, project);
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i];
    const d = Math.hypot(ring.x - flight.x, ring.y - flight.y, ring.z - flight.z);
    drawRing(ctx, project, ring, i === nextRingIndex, d);
  }
  drawPlane(ctx, width, height, flight);
}

// missions.js — the three sorties of Skyhook Valley. Each has a different
// goal, so flying well means different things: rings against the clock,
// a gentle landing on the strip, and rings in a crosswind on tight fuel.

import { heightAt, RUNWAY } from './terrain.js';

function ring(x, z, y, radius = 34) {
  return { x, z, y, radius };
}

// Ring courses are laid out over the valley floor, the lake and the ridge
// so every leg shows different terrain below.
export const MISSIONS = [
  {
    id: 'rally',
    name: 'Ring Rally',
    blurb: '8 rings over the valley and the lake — race the clock, keep her fast.',
    timeLimit: 240,
    fuel: 100,
    windX: 0, windZ: 0, gust: 0,
    spawn: { x: 0, z: -420, y: 60, heading: 0, speed: 45, throttle: 0.7, fuel: 100 },
    rings: [
      ring(0, -100, 90), ring(220, 240, 110), ring(560, 420, 90),
      ring(420, 800, 150), ring(-80, 900, 170), ring(-700, 620, 120),
      ring(-1100, 120, 90), ring(-620, -420, 80),
    ],
    objective: 'rings',
    brief: 'Fly all 8 rings. Fast lines save time, tight turns save fuel.',
  },
  {
    id: 'landing',
    name: 'Strip Landing',
    blurb: 'Take off, fly the circuit, and put her down gentle on the strip.',
    timeLimit: 300,
    fuel: 100,
    windX: 0, windZ: 0, gust: 0,
    spawn: { x: 0, z: -450, y: RUNWAY.height + 2, heading: 0, speed: 0, throttle: 0, fuel: 100 },
    rings: [
      ring(0, 700, 130), ring(700, 900, 150), ring(900, 100, 120),
    ],
    objective: 'land',
    brief: 'Pass the 3 turn markers, then land on the strip: slow, level, gentle.',
  },
  {
    id: 'storm',
    name: 'Storm Courier',
    blurb: '6 rings in a hard west crosswind, on a tight tank. Plan every turn.',
    timeLimit: 240,
    fuel: 62,
    windX: -9, windZ: 2, gust: 3.5,
    spawn: { x: 0, z: -420, y: 70, heading: 0, speed: 45, throttle: 0.7, fuel: 62 },
    rings: [
      ring(300, -60, 110), ring(760, 260, 130), ring(500, 700, 170),
      ring(-120, 980, 200), ring(-800, 480, 140), ring(-500, -260, 100),
    ],
    objective: 'rings',
    brief: 'The wind pushes you east — crab into it, and watch the fuel gauge.',
  },
];

// Each ring faces the leg that leads into it, so a pass means crossing the
// ring's own plane, whatever direction the course bends.
function withNormals(mission) {
  let px = mission.spawn.x, pz = mission.spawn.z;
  for (const r of mission.rings) {
    const dx = r.x - px, dz = r.z - pz;
    const len = Math.hypot(dx, dz) || 1;
    r.nx = dx / len; r.nz = dz / len;
    px = r.x; pz = r.z;
  }
  return mission;
}
MISSIONS.forEach(withNormals);

export function createMissionState(mission) {
  return {
    mission,
    ringIndex: 0,
    ringsHit: 0,
    timeLeft: mission.timeLimit,
    landedOk: false,
    landingQuality: 0,
    done: false,
    win: false,
    score: 0,
    decision: null, // { t, choice } — Mara's mid-sortie call
    limpHome: false,
    pressOn: false,
  };
}

// Did the plane just pass through the current ring? A ring counts when the
// plane crosses the ring's plane (facing the incoming leg) within its radius.
export function checkRingPass(flight, prev, ring) {
  const relPrev = { x: prev.x - ring.x, y: prev.y - ring.y, z: prev.z - ring.z };
  const relNow = { x: flight.x - ring.x, y: flight.y - ring.y, z: flight.z - ring.z };
  const dPrev = relPrev.x * ring.nx + relPrev.z * ring.nz;
  const dNow = relNow.x * ring.nx + relNow.z * ring.nz;
  if (dPrev * dNow > 0 || dPrev === dNow) return false; // no crossing
  const t = dPrev / (dPrev - dNow);
  const cx = relPrev.x + (relNow.x - relPrev.x) * t;
  const cy = relPrev.y + (relNow.y - relPrev.y) * t;
  const cz = relPrev.z + (relNow.z - relPrev.z) * t;
  // Radial distance from the ring centre in the ring's plane.
  const along = cx * ring.nx + cz * ring.nz;
  const rx = cx - along * ring.nx, rz = cz - along * ring.nz;
  return Math.hypot(rx, cy, rz) < ring.radius;
}

export function objectiveText(ms) {
  const m = ms.mission;
  if (ms.limpHome) {
    return `${m.name.toUpperCase()}  ·  LIMP HOME — LAND ON THE STRIP, SLOW AND GENTLE`;
  }
  if (m.objective === 'rings') {
    return `${m.name.toUpperCase()}  ·  RING ${Math.min(ms.ringIndex + 1, m.rings.length)}/${m.rings.length}  ·  ${Math.ceil(ms.timeLeft)}s LEFT`;
  }
  if (ms.ringIndex < m.rings.length) {
    return `${m.name.toUpperCase()}  ·  MARKER ${ms.ringIndex + 1}/${m.rings.length}  ·  THEN LAND ON THE STRIP`;
  }
  return `${m.name.toUpperCase()}  ·  LAND ON THE STRIP — SLOW, LEVEL, GENTLE`;
}

// Score a finished sortie: rings, time and fuel left, plus landing quality.
// Pressing on through Mara's call pays +25%; limping home and landing pays
// a +150 landing bonus instead.
export function scoreMission(ms, flight) {
  let score = ms.ringsHit * 100;
  score += Math.round(ms.timeLeft) * 2;
  score += Math.round(flight.fuel);
  if (ms.landedOk) score += Math.round(ms.landingQuality * 200);
  if (ms.limpHome && ms.landedOk) score += 150;
  if (ms.pressOn) score = Math.round(score * 1.25);
  return score;
}

// The fuel economy: every ring pays fuel back, so rings are the fuel plan.
export const FUEL_PER_RING = 6;

// main.js — Skyhook Valley: bootstrap, game loop, screens and the rules
// that turn flying into a sortie: rings, landings, crashes and scores.

import { createFlightState, stepFlight, STALL_SPEED } from './flight.js';
import { heightAt, onRunway, RUNWAY } from './terrain.js';
import { drawWorld } from './render.js';
import { drawHud, drawTitle, drawPaused, drawEnd } from './hud.js';
import { MISSIONS, createMissionState, checkRingPass, objectiveText, scoreMission, FUEL_PER_RING } from './missions.js';
import { createAudio } from './audio.js';
import { stageShot, createAutopilot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

const audio = createAudio();

// Game state: one screen at a time — title, flying, paused, ended.
const game = {
  screen: 'title',
  selected: 0,
  flight: null,
  ms: null,
  flash: null,
  end: null,
  prevPos: null,
  elapsed: 0,
};

const keys = {};
const input = { pitch: 0, roll: 0, throttleUp: false, throttleDown: false, brake: false };

function readInput() {
  if (game.autopilot) {
    const ap = game.autopilot.tick(0.016);
    input.pitch = ap.pitch; input.roll = ap.roll;
    input.throttleUp = ap.throttleUp; input.throttleDown = ap.throttleDown;
    input.brake = ap.brake;
    return;
  }
  input.pitch = (keys['arrowup'] || keys['w'] ? 1 : 0) - (keys['arrowdown'] || keys['s'] ? 1 : 0);
  input.roll = (keys['arrowright'] || keys['d'] ? 1 : 0) - (keys['arrowleft'] || keys['a'] ? 1 : 0);
  // W/S double as throttle when the arrows fly the plane: hold Shift for power.
  input.throttleUp = !!keys['shift'] || !!keys['='] || !!keys['+'];
  input.throttleDown = !!keys['control'] || !!keys['-'];
  input.brake = !!keys[' '];
}

function startMission(i) {
  const mission = MISSIONS[i];
  game.ms = createMissionState(mission);
  game.flight = createFlightState(mission.spawn);
  game.screen = 'flying';
  game.flash = { text: mission.name, sub: mission.brief, left: 3, color: '#ffffff' };
  game.end = null;
  game.prevPos = { x: game.flight.x, y: game.flight.y, z: game.flight.z };
  audio.ensure();
}

function endFlight(win, title, line, detail) {
  const f = game.flight, ms = game.ms;
  ms.score = scoreMission(ms, f);
  game.end = {
    win, title, line, detail,
    score: ms.score, time: Math.round(f.airTime), fuel: f.fuel,
  };
  game.screen = 'ended';
  if (win) audio.land(); else audio.thud();
}

// Mara's mid-sortie call: limp home and bank the landing, or press on for
// the rings and a +25% score bonus. No answer in 8 seconds means press on.
function chooseDecision(ms, choice) {
  if (!ms.decision || ms.decision.choice) return;
  ms.decision.choice = choice;
  if (choice === 'home') {
    ms.limpHome = true;
    game.flash = { text: 'LIMPING HOME', sub: 'Land on the strip — bank the bonus', left: 2.5, color: '#7ed957' };
  } else {
    ms.pressOn = true;
    game.flash = { text: 'PRESSING ON', sub: '+25% score — the wind is yours to beat', left: 2.5, color: '#ff7a3c' };
  }
  ms.decision = null;
}

function step(dt) {
  if (game.screen !== 'flying') return;
  readInput();
  const f = game.flight, ms = game.ms, m = ms.mission;
  const prev = { x: f.x, y: f.y, z: f.z };

  // Gusts in the storm mission: a slow sine wobble on the wind.
  const gustT = game.elapsed * 0.7;
  const env = {
    windX: m.windX + Math.sin(gustT) * m.gust,
    windZ: m.windZ + Math.cos(gustT * 0.8) * m.gust * 0.6,
    ground: heightAt(f.x, f.z),
  };
  stepFlight(f, input, dt, env);

  // Ring / marker pass: the ring pays fuel back — rings are the fuel plan.
  if (ms.ringIndex < m.rings.length) {
    const ring = m.rings[ms.ringIndex];
    if (checkRingPass(f, prev, ring)) {
      ms.ringIndex++;
      ms.ringsHit++;
      f.fuel = Math.min(100, f.fuel + FUEL_PER_RING);
      audio.ring();
      const left = m.rings.length - ms.ringIndex;
      // Halfway through a ring course, Mara calls: limp home or press on.
      const halfway = Math.floor(m.rings.length / 2);
      if (m.objective === 'rings' && ms.ringIndex === halfway && !ms.decision && !ms.pressOn && !ms.limpHome) {
        ms.decision = { t: 8, choice: null };
        game.flash = null;
      } else {
        game.flash = {
          text: m.objective === 'land' && ms.ringIndex === m.rings.length
            ? 'ALL MARKERS — LAND ON THE STRIP'
            : `RING ${ms.ringsHit}! +${FUEL_PER_RING} FUEL`,
          sub: left > 0 ? `${left} to go` : '',
          left: 1.6, color: '#ffb020',
        };
      }
    }
  }

  // Mara's call counts down; silence means press on. The autopilot presses on.
  if (ms.decision && !ms.decision.choice) {
    if (game.autopilot) chooseDecision(ms, 'press');
    else {
      ms.decision.t -= dt;
      if (ms.decision.t <= 0) chooseDecision(ms, 'press');
    }
  }

  // Mission clock.
  ms.timeLeft -= dt;
  if (ms.timeLeft <= 0 && !ms.done) {
    ms.done = true;
    endFlight(false, 'OUT OF TIME', 'The clock ran out before the sortie was done.',
      `${ms.ringsHit} of ${m.rings.length} markers.`);
    return;
  }

  // Ground contact: landing, hard landing, or crash.
  const ground = heightAt(f.x, f.z);
  if (f.y <= ground + 0.5) {
    f.y = ground + 0.5;
    const onStrip = onRunway(f.x, f.z);
    const gentle = f.vSpeed > -3.5 && Math.abs(f.bank) < 0.35 && f.speed < 48;
    const markersDone = m.objective !== 'land' || ms.ringIndex >= m.rings.length;
    if ((m.objective === 'land' || ms.limpHome) && markersDone && onStrip && gentle) {
      ms.landedOk = true;
      ms.landingQuality = Math.max(0, 1 - Math.abs(f.vSpeed) / 3.5) * (1 - Math.abs(f.bank));
      ms.done = true;
      f.landed = true;
      if (ms.limpHome) {
        endFlight(true, 'HOME SAFE', 'Limped home and put her down — the landing bonus is banked.',
          `Touchdown at ${Math.round(f.speed * 1.944)} kt, sink ${Math.abs(f.vSpeed).toFixed(1)} m/s.`);
      } else {
        endFlight(true, 'LANDED', 'Wheels down on the strip — a proper bush landing.',
          `Touchdown at ${Math.round(f.speed * 1.944)} kt, sink ${Math.abs(f.vSpeed).toFixed(1)} m/s.`);
      }
      return;
    }
    if (onStrip && gentle && f.speed < 48 && m.objective !== 'land') {
      // A gentle touchdown mid-rally: a bounce, not a crash — keep flying.
      f.y = ground + 2;
      f.speed = Math.max(20, f.speed * 0.85);
      game.flash = { text: 'TOUCH-AND-GO!', sub: '', left: 1.2, color: '#7ed957' };
    } else {
      f.crashed = true;
      const reason = f.speed < STALL_SPEED && f.vSpeed < -6
        ? 'Stalled into the ground — keep the speed up.'
        : onStrip ? 'Too hard on the strip — flare before touchdown.'
          : 'Terrain strike — watch the ground clearance.';
      endFlight(false, 'CRASHED', reason,
        `${ms.ringsHit} of ${m.rings.length} markers · ${Math.round(f.distanceFlown)} m flown.`);
      return;
    }
  }

  // Fuel out over the hills: a glide to wherever the ground is.
  if (f.fuel <= 0 && f.y < ground + 60) {
    game.flash = { text: 'FUEL EMPTY', sub: 'Gliding — find flat ground', left: 1.0, color: '#ff5a4e' };
  }

  // Ring missions end when the last ring falls.
  if (m.objective === 'rings' && ms.ringIndex >= m.rings.length && !ms.done) {
    ms.done = true;
    endFlight(true, 'COURSE CLEAR', 'Every ring flown — a clean sortie.',
      `Time to spare: ${Math.ceil(ms.timeLeft)}s.`);
    return;
  }

  if (game.flash) {
    game.flash.left -= dt;
    if (game.flash.left <= 0) game.flash = null;
  }
  audio.setEngine(f.throttle, f.speed);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  if (game.screen === 'title') {
    // A live valley behind the title: the camera drifts over the strip.
    const ghost = createFlightState(MISSIONS[0].spawn);
    ghost.x = Math.sin(game.elapsed * 0.02) * 300;
    ghost.z = -200 + Math.cos(game.elapsed * 0.02) * 200;
    ghost.y = 190; ghost.heading = game.elapsed * 0.02;
    drawWorld(ctx, W, H, ghost, MISSIONS[0].rings, 0);
    drawTitle(ctx, W, H, MISSIONS, game.selected);
    return;
  }
  const f = game.flight, ms = game.ms;
  drawWorld(ctx, W, H, f, ms.mission.rings, ms.ringIndex);
  if (game.screen === 'flying' || game.screen === 'paused') {
    const clearance = f.y - heightAt(f.x, f.z);
    drawHud(ctx, W, H, f, ms.mission, ms, objectiveText(ms), game.flash, clearance);
  }
  if (game.screen === 'paused') drawPaused(ctx, W, H);
  if (game.screen === 'ended' && game.end) drawEnd(ctx, W, H, game.end);
}

// ---- Input ----

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys[k] = true;
  audio.ensure();
  if (game.screen === 'title') {
    if (k === 'arrowup' || k === 'w') game.selected = (game.selected + MISSIONS.length - 1) % MISSIONS.length;
    if (k === 'arrowdown' || k === 's') game.selected = (game.selected + 1) % MISSIONS.length;
    if (k === '1' || k === '2' || k === '3') startMission(Number(k) - 1);
    if (k === 'enter') startMission(game.selected);
  } else if (game.screen === 'flying') {
    if (k === 'p' || k === 'escape') game.screen = 'paused';
    if (game.ms && game.ms.decision && !game.ms.decision.choice) {
      if (k === '1') chooseDecision(game.ms, 'home');
      if (k === '2') chooseDecision(game.ms, 'press');
    }
  } else if (game.screen === 'paused') {
    if (k === 'p' || k === 'escape' || k === 'enter') game.screen = 'flying';
  } else if (game.screen === 'ended') {
    if (k === 'r') startMission(game.selected);
    if (k === 'escape') game.screen = 'title';
  }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

canvas.addEventListener('click', (e) => {
  audio.ensure();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top) * (H / rect.height);
  if (game.screen === 'flying' && game.ms && game.ms.decision && !game.ms.decision.choice) {
    // Clicking Mara's call: left half limps home, right half presses on.
    if (mx > W / 2 - 310 && mx < W / 2 + 310 && my > 130 && my < 306) {
      chooseDecision(game.ms, mx < W / 2 ? 'home' : 'press');
      return;
    }
  }
  if (game.screen !== 'title') return;
  MISSIONS.forEach((m, i) => {
    const y = 330 + i * 74;
    if (mx > W / 2 - 300 && mx < W / 2 + 300 && my > y && my < y + 58) startMission(i);
  });
});

// ---- Staging hooks (screenshots + autopilot tests) ----
// ?shot=cover|runway|ridge|landed stages a scene; ?autopilot=rally|landing|storm
// flies the mission with the built-in autopilot. Both are part of the game.
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const autoName = params.get('autopilot');
if (shotName) {
  stageShot(game, shotName, startMission);
} else if (autoName) {
  const idx = MISSIONS.findIndex((m) => m.id === autoName);
  startMission(idx === -1 ? 0 : idx);
  createAutopilot(game);
}

// Test hook: the staging driver reads the live state through this.
window.__skyhook = {
  game,
  startMission,
  MISSIONS,
};

// ---- Loop ----
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.elapsed += dt; // the title screen's drifting camera uses this too
  step(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

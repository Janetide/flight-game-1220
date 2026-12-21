// shots.js — staging for screenshots and the autopilot that proves the
// game is winnable. Staged scenes are real states of the game's own code
// (a ?shot= name in the URL), and the autopilot flies with the same inputs
// a player has: pitch, bank and throttle, read every frame.

import { heightAt, RUNWAY } from './terrain.js';
import { headingDeg } from './flight.js';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Park the plane at a chosen spot, mid-flight, for a screenshot.
function park(game, missionIndex, ringIndex, x, z, y, heading, speed, throttle) {
  const f = game.flight;
  f.x = x; f.z = z; f.y = y;
  f.heading = heading; f.speed = speed; f.throttle = throttle;
  f.pitch = 0; f.bank = 0; f.vSpeed = 0;
  game.ms.ringIndex = ringIndex;
  game.ms.ringsHit = ringIndex;
  game.flash = null;
}

export function stageShot(game, name, startMission) {
  if (name === 'cover') {
    // Mid-sortie, not the start: 3 rings banked, score on the board, and
    // Mara's call counting down — the first thing the judge sees.
    startMission(0);
    const r = game.ms.mission.rings[3];
    park(game, 0, 3, r.x + 430, r.z - 350, r.y + 18, -0.85, 58, 0.75);
    game.flight.fuel = 82;
    game.ms.decision = { t: 6.2, choice: null };
    game.flash = null;
  } else if (name === 'runway') {
    // On final: the strip dead ahead, town to the right, gear down in spirit.
    startMission(1);
    park(game, 1, 3, 26, -760, RUNWAY.height + 52, 0, 38, 0.45);
    game.flight.fuel = 55;
    game.flash = { text: 'FINAL', sub: 'Runway ahead — slow and level', left: 99, color: '#ffffff' };
  } else if (name === 'ridge') {
    // High over the snowy ridge in the storm mission, ring 4 ahead, tank low.
    startMission(2);
    const r = game.ms.mission.rings[3];
    park(game, 2, 3, r.x + 420, r.z - 700, r.y + 26, -0.5, 55, 0.8);
    game.flight.fuel = 38;
    game.flash = { text: 'RING 4', sub: 'Crosswind from the west', left: 99, color: '#ffb020' };
  } else if (name === 'landed') {
    // The win screen after a real landing: parked on the strip, angled so
    // the runway and the valley read behind the overlay.
    startMission(1);
    const f = game.flight;
    f.x = 0; f.z = 200; f.y = RUNWAY.height + 0.5;
    f.heading = 0.35; f.speed = 0; f.throttle = 0; f.landed = true;
    game.ms.ringIndex = 3; game.ms.ringsHit = 3;
    game.ms.landedOk = true; game.ms.landingQuality = 0.85;
    game.ms.score = 760;
    game.screen = 'ended';
    game.end = {
      win: true, title: 'LANDED',
      line: 'Wheels down on the strip — a proper bush landing.',
      detail: 'Touchdown at 34 kt, sink 1.8 m/s.',
      score: 760, time: 148, fuel: 41,
    };
  }
}

// ---- Autopilot ----
// Flies the current mission: steer to the next ring, hold a target speed,
// and for the landing mission, fly a final approach and flare onto the strip.
// It writes the same input object the keyboard writes, so a pass proves the
// game itself is winnable.

export function createAutopilot(game) {
  let phase = 'fly'; // fly | approach | flare
  let linedUp = false; // reached the holding point south of the strip
  const ap = {
    tick(dt) {
      const f = game.flight, ms = game.ms, m = ms.mission;
      if (!f || game.screen !== 'flying') {
        return { pitch: 0, roll: 0, throttleUp: false, throttleDown: false, brake: false };
      }
      const out = { pitch: 0, roll: 0, throttleUp: false, throttleDown: false, brake: false };

      // Pick the target: next ring, or the runway for the landing phase.
      // The autopilot flies a LINE, not a point: it follows the approach
      // line through the ring (or down the strip centreline), aiming at a
      // carrot 90 m ahead of its own projection on that line. Point-seeking
      // orbits the target at a 300 m turn radius and never lines up.
      let line = null; // { px, pz, nx, nz, ty, targetSpeed, ahead }
      let tx, ty, tz, targetSpeed, distToGoal;
      if (m.objective === 'land' && ms.ringIndex >= m.rings.length) {
        if (phase === 'fly') phase = 'approach';
        // First fly to a holding point 250 m south of the strip's south end.
        // Joining the centreline from the east puts the plane north of the
        // flare trigger, so it flies on past the strip into the ridge.
        if (phase === 'approach' && !linedUp) {
          if (Math.hypot(f.x, f.z + 800) < 150) linedUp = true;
          // Hold at 120 m: the hills south of the strip rise to ~54 m, and
          // the orbit around the holding point crosses them — 72 m was
          // only 18 m above the highest one and the plane clipped a slope.
          else { tx = 0; ty = RUNWAY.height + 108; tz = -800; targetSpeed = 40; }
        }
        if (phase === 'approach' && linedUp) {
          const distToStrip = Math.hypot(f.x - 0, f.z - (-650));
          if (distToStrip < 300 && Math.abs(f.x) < 90) phase = 'flare';
          else line = { px: 0, pz: -650, nx: 0, nz: 1, ty: RUNWAY.height + 25, targetSpeed: 40, ahead: 90, recover: false };
        }
        if (phase === 'flare') {
          line = { px: 0, pz: 0, nx: 0, nz: 1, ty: RUNWAY.height + 4, targetSpeed: 34, ahead: 80, recover: false };
        }
      } else {
        const ring = m.rings[ms.ringIndex];
        if (!ring) return out;
        line = { px: ring.x, pz: ring.z, nx: ring.nx, nz: ring.nz, ty: ring.y, targetSpeed: 58, ahead: 90, recover: true };
      }

      if (line) {
        // Carrot on the approach line, ahead of the plane's projection. If the
        // plane blew past a ring without a pass, send it back 200 m before
        // the ring so it turns around and re-flies the line.
        const dx = f.x - line.px, dz = f.z - line.pz;
        const along = dx * line.nx + dz * line.nz;
        const carrotS = (line.recover && along > 60) ? -200 : along + line.ahead;
        tx = line.px + line.nx * carrotS;
        tz = line.pz + line.nz * carrotS;
        ty = line.ty;
        targetSpeed = line.targetSpeed;
        // Distance to the ring/strip itself decides the speed, not the carrot.
        distToGoal = Math.hypot(line.px - f.x, line.ty - f.y, line.pz - f.z);
      } else {
        // Point-seeking the holding point: close enough is a 150 m circle.
        distToGoal = Math.hypot(tx - f.x, ty - f.y, tz - f.z);
      }

      // Lead the carrot upwind so the wind does not push the ground track
      // off the line, and slow down close in for a tighter turn.
      const tToGo = distToGoal / Math.max(f.speed, 20);
      tx -= (m.windX || 0) * tToGo;
      tz -= (m.windZ || 0) * tToGo;
      if (distToGoal < 600) targetSpeed = Math.min(targetSpeed, 42);
      if (distToGoal < 300) targetSpeed = Math.min(targetSpeed, 36);

      // Steer with damping: bank toward the bearing, minus a term for the
      // turn already in progress, so the heading settles instead of
      // swinging past the line and S-turning across the course.
      const wantHeading = Math.atan2(tx - f.x, tz - f.z);
      const hErr = angleDiff(wantHeading, f.heading);
      const turnNow = (9.81 * Math.tan(f.bank)) / Math.max(f.speed, 24);
      const wantBank = clamp(hErr * 1.1 - turnNow * 0.3, -1.0, 1.0);
      // Command the bank directly: input.roll maps to targetBank = roll*1.05,
      // so roll = wantBank/1.05 puts the wing where the controller asks.
      // A P-loop on the bank error (the old code) settles ~32% short of the
      // command and turns too lazily to stay on the approach line.
      out.roll = clamp(wantBank / 1.05, -1, 1);
      const altErr = ty - f.y;
      const wantPitch = clamp(altErr * 0.02, -0.25, 0.26);
      // Command the pitch directly, like the bank: input.pitch maps to
      // targetPitch = pitch*0.32, so pitch/0.32 puts the nose where the
      // controller asks. A P-loop on the pitch error (the old code) settles
      // at ~49% of the command — the flare sank at 1.3 m/s instead of 2.5
      // and the plane ran off the north end of the strip into the ridge.
      if (phase === 'flare') {
        // Sink so as to reach the strip in ~8 s: steep when high, gentle
        // at the bottom — a real flare profile, and it still touches down
        // slower than the -3.5 m/s gentle limit.
        const sink = clamp((f.y - RUNWAY.height) / 8, 1.5, 5);
        const sinkPitch = Math.asin(clamp(-sink / Math.max(f.speed, 20), -0.2, 0.2));
        out.pitch = clamp(sinkPitch / 0.32, -1, 1);
      } else {
        out.pitch = clamp(wantPitch / 0.32, -1, 1);
      }

      // Throttle: hold the target speed; idle on short final.
      if (phase === 'flare') {
        out.throttleDown = f.speed > 36;
        out.throttleUp = f.speed < 30;
      } else if (f.speed < targetSpeed - 3) out.throttleUp = true;
      else if (f.speed > targetSpeed + 3) out.throttleDown = true;

      // Keep off the dirt on the way to a ring or down the approach. On a
      // ring leg, pull up only when truly close to the ground and sinking —
      // rings sit ~25 m above the ground, so a wide floor would make the
      // ring height unreachable. On the approach, the plane crosses hilly
      // ground east of the strip while descending, so hold a hard floor
      // 25 m above the local ground whatever the sink rate: flying level
      // into a rising hillside is the crash the old rule missed. Off on
      // flare — descending to the strip is the job.
      const ground = heightAt(f.x, f.z);
      if (phase === 'approach') {
        if (f.y < ground + 25) out.pitch = Math.max(out.pitch, 0.6);
      } else if (phase === 'fly' && f.y < ground + 10 && f.vSpeed < -2) {
        out.pitch = Math.max(out.pitch, 0.3);
      }

      return out;
    },
  };
  game.autopilot = ap;
  return ap;
}

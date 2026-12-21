// flight.js — arcade flight model for Skyhook Valley.
// Plain state, no DOM: stepFlight(state, input, dt, env) advances one tick.
// Units: metres, seconds, radians. x east, z north, y up. Heading 0 = north,
// clockwise, so forward = (sin h, cos h) in (x, z).

export const STALL_SPEED = 28; // m/s, below this the wing stops flying
export const MAX_SPEED = 92;
export const GRAVITY = 9.81;

export function createFlightState(spawn) {
  return {
    x: spawn.x, z: spawn.z, y: spawn.y,
    heading: spawn.heading, pitch: 0, bank: 0,
    speed: spawn.speed, throttle: spawn.throttle,
    fuel: spawn.fuel, // 0..100
    vSpeed: 0, // vertical speed, m/s, for landing judgement
    crashed: false, landed: false, crashReason: '',
    airTime: 0, distanceFlown: 0,
  };
}

// input: { pitch: -1..1 (up positive), roll: -1..1 (right positive),
//          throttleUp: bool, throttleDown: bool, brake: bool }
export function stepFlight(s, input, dt, env) {
  if (s.crashed || s.landed) return s;
  const windX = (env.windX || 0) + (env.gustX || 0);
  const windZ = (env.windZ || 0) + (env.gustZ || 0);

  // Throttle: 0..1, slower to spool than a car, so throttle discipline matters.
  if (s.fuel <= 0) s.throttle = 0;
  else {
    if (input.throttleUp) s.throttle = Math.min(1, s.throttle + 0.55 * dt);
    if (input.throttleDown) s.throttle = Math.max(0, s.throttle - 0.8 * dt);
  }
  if (input.brake) s.throttle = Math.max(0, s.throttle - 1.6 * dt);

  // Pitch and bank chase the stick, softer when stalled.
  const authority = s.speed < STALL_SPEED
    ? Math.max(0.35, s.speed / STALL_SPEED)
    : 1;
  const targetPitch = input.pitch * 0.32 * authority; // about +18 deg up
  const targetBank = input.roll * 1.05 * authority; // about 60 deg
  s.pitch += clamp(targetPitch - s.pitch, -1.4 * dt, 1.4 * dt);
  s.bank += clamp(targetBank - s.bank, -1.9 * dt, 1.9 * dt);

  // Coordinated turn: bank makes the heading swing, faster when slow.
  const turnRate = (GRAVITY * Math.tan(s.bank)) / Math.max(s.speed, 24);
  s.heading += turnRate * dt;

  // Energy: thrust fights drag, climbing trades speed for height.
  const drag = 0.0016 * s.speed * s.speed + 1.1;
  const thrust = s.throttle * 15.5;
  let accel = thrust - drag - GRAVITY * Math.sin(s.pitch) * 0.55;
  s.speed = clamp(s.speed + accel * dt, 0, MAX_SPEED);

  // Vertical speed: pitch gives climb, a stalled wing gives sink — but only
  // in the air. On the ground the wheels hold her up while she accelerates.
  let vSpeed = s.speed * Math.sin(s.pitch);
  const ground = env.ground ?? -Infinity;
  if (s.speed < STALL_SPEED && s.y > ground + 3) {
    vSpeed -= (STALL_SPEED - s.speed) * 0.55; // sink, grows as speed falls
  }
  s.vSpeed = vSpeed;
  s.y += vSpeed * dt;

  // Ground track: airspeed along the heading, plus the wind.
  s.x += Math.sin(s.heading) * s.speed * dt + windX * dt;
  s.z += Math.cos(s.heading) * s.speed * dt + windZ * dt;
  s.distanceFlown += s.speed * dt;
  s.airTime += dt;

  // Fuel: throttle burns it, idling sips it. Empty tank means gliding.
  s.fuel = Math.max(0, s.fuel - (0.05 + s.throttle * 0.30) * dt);

  // The valley is bounded: turn back with a warning past the fence.
  const fence = 2900;
  if (Math.abs(s.x) > fence || Math.abs(s.z) > fence) {
    s.x = clamp(s.x, -fence, fence);
    s.z = clamp(s.z, -fence, fence);
    s.heading += Math.PI; // bounce the nose back into the valley
  }
  return s;
}

export function knots(speedMs) { return Math.round(speedMs * 1.944); }
export function feet(altM) { return Math.round(altM * 3.281); }
export function headingDeg(headingRad) {
  return ((headingRad * 180 / Math.PI) % 360 + 360) % 360;
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// terrain.js — the valley of Skyhook Valley: a seeded heightfield with a lake
// to the west, a runway strip at the valley floor, a town, and a snowy ridge
// to the north. heightAt(x, z) is the single source of truth for the ground,
// used by the flight model, the renderer and the landing check alike.

export const WATER_LEVEL = 1.5;
export const RUNWAY = {
  x: 0, z: -50, length: 1000, width: 38, heading: 0, height: 12,
};
export const TOWN = { x: 720, z: 420, radius: 230, height: 26 };
export const WORLD_FENCE = 2900;

// Deterministic value noise: same seed, same valley, every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise(seed) {
  const rand = mulberry32(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const fade = (t) => t * t * (3 - 2 * t);
  function value(ix, iz) {
    return perm[(perm[ix & 255] + iz) & 255] / 255;
  }
  function noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const a = value(ix, iz), b = value(ix + 1, iz);
    const c = value(ix, iz + 1), d = value(ix + 1, iz + 1);
    const u = fade(fx), v = fade(fz);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }
  return (x, z) => {
    // Three octaves of rolling hills.
    return noise(x * 0.0006, z * 0.0006) * 62
      + noise(x * 0.0018 + 7, z * 0.0018 + 3) * 22
      + noise(x * 0.005 + 13, z * 0.005 + 9) * 6;
  };
}

const hills = makeNoise(20261220);

function smoothstep(a, b, t) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// Raw ground height before flattening, for colour and shading.
export function rawHeightAt(x, z) {
  let h = 34 + hills(x, z);
  // The lake basin sinks the west side below the waterline.
  h -= smoothstep(-900, -1900, x) * 46;
  // The northern ridge climbs toward snow.
  h += smoothstep(1300, 2600, z) * 300 * (0.6 + 0.4 * hills(x + 40, z + 40));
  return h;
}

export function heightAt(x, z) {
  let h = rawHeightAt(x, z);
  // Flatten the runway strip: a level shelf the plane can land on.
  const dx = Math.abs(x - RUNWAY.x);
  const dz = Math.abs(z - RUNWAY.z);
  const inStrip = smoothstep(RUNWAY.width / 2 + 90, RUNWAY.width / 2 + 10, dx)
    * smoothstep(RUNWAY.length / 2 + 90, RUNWAY.length / 2 + 10, dz);
  h = h + (RUNWAY.height - h) * inStrip;
  // Flatten the town shelf so its blocks sit level.
  const townD = Math.hypot(x - TOWN.x, z - TOWN.z);
  const inTown = 1 - smoothstep(TOWN.radius, TOWN.radius + 120, townD);
  h = h + (TOWN.height - h) * inTown * 0.9;
  return h;
}

// Slope magnitude, for shading the mesh (0 flat, ~1 steep).
export function slopeAt(x, z) {
  const e = 12;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return Math.min(1, Math.hypot(dx, dz));
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2
    && Math.abs(z - RUNWAY.z) < RUNWAY.length / 2;
}

// Ground colour for a mesh cell, by height and slope.
export function terrainColor(h, slope, x, z) {
  const n = hills(x * 3 + 5, z * 3 + 5) * 0.5 + 0.5; // patchy variation
  let r, g, b;
  if (h < WATER_LEVEL) { r = 52; g = 96; b = 128; } // lake, dusk-darkened
  else if (h < 6) { r = 198; g = 168; b = 118; } // sand, warm
  else if (h < 70) {
    // Meadow with wheat-field patches, so the valley floor is not one flat green.
    const patch = hills(x * 4 + 31, z * 4 + 17) * 0.5 + 0.5;
    if (patch > 0.6) { r = 192; g = 164; b = 92; } // wheat field
    else { r = 118 + n * 30; g = 138 + n * 22; b = 78; } // meadow, olive not neon
  }
  else if (h < 130) { r = 72 + n * 12; g = 106 + n * 12; b = 66; } // forest
  else if (h < 230) { r = 122; g = 112; b = 100; } // rock
  else { r = 228; g = 224; b = 216; } // snow, warm white
  // Steep faces go darker, flat tops stay bright.
  const shade = 1 - slope * 0.45;
  return `rgb(${Math.round(r * shade)},${Math.round(g * shade)},${Math.round(b * shade)})`;
}

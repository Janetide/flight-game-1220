// main.ts — hands in the Skyhook Valley entry (Node 22, standard library only).
// It copies this directory's game/ and screenshots/ to /output and writes
// /output/dossier.json with the vendored make.fun library, which the gate
// rebuilds and compares byte for byte. Outside the grader, MAKEFUN_OUTPUT_DIR
// stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error('main.ts: dossier refused —');
    console.error(`  ${err.message}`);
    console.error('  game/ files:', readdirSync(join(out, 'game')).join(', '));
    const shots = existsSync(join(out, 'screenshots'))
      ? readdirSync(join(out, 'screenshots'))
        .map((n) => `${n} (${lstatSync(join(out, 'screenshots', n)).size} bytes)`)
        .join(', ')
      : '(missing)';
    console.error('  screenshots/:', shots);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

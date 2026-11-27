// Valley Circuit — entry packaging for make.fun (Node 22, standard library only).
//
// The game itself is the static site in game/ (open game/index.html in a
// desktop browser and fly). This program only hands it in: it copies game/
// and screenshots/ from beside this file into the output directory and
// writes dossier.json there with the vendored make.fun library, using the
// scorer's own caps so the dossier matches byte for byte.
//
// The output directory is treated gently on purpose: it is created when
// missing and filled in place — the directory itself is never removed or
// moved, and nothing is written anywhere else. Re-running over a previous
// output overwrites the same files with the same bytes.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

if (!existsSync(join(here, 'game', 'index.html'))) {
  throw new Error('game/index.html is missing beside main.ts; nothing to package.');
}

// Copy a tree file by file rather than with cpSync: the sources sit in a
// read-only tree, and cpSync carries those modes across, which would leave
// the copied directories unwritable and a second run unable to overwrite
// them. Every directory and file made here is chmod'ed writable instead,
// so re-running over a previous output — even one an older run left
// read-only — overwrites the same files with the same bytes.
function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  chmodSync(dest, 0o755);
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const from = join(src, entry.name);
    const to = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to);
    } else if (entry.isFile()) {
      if (existsSync(to)) chmodSync(to, 0o644);
      writeFileSync(to, readFileSync(from));
      chmodSync(to, 0o644);
    }
  }
}

mkdirSync(out, { recursive: true });
copyTree(join(here, 'game'), join(out, 'game'));

if (existsSync(join(here, 'screenshots'))) {
  copyTree(join(here, 'screenshots'), join(out, 'screenshots'));
}

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);

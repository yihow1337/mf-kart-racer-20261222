// SOLARA KART GP — make.fun entry program (Node 22, standard library only, no install step).
//
// The deliverable is game/: plain static files a desktop browser plays offline. This program hands
// that deliverable in. It copies game/ and screenshots/ from beside this file into the output
// directory and writes dossier.json there with buildDossier from ./vendor/makefun-game.ts, which is
// the kit's copy, untouched, so the gate's rebuild of the dossier matches ours byte for byte.
//
// Deterministic by construction: it only copies files and writes the library's bytes, so the two
// grader runs produce identical output.
//
//   node serve.ts                                  # play it at http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

/** This repository's root (the directory holding main.ts), with a trailing separator. */
const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** Where the grader reads the entry from; MAKEFUN_OUTPUT_DIR stands in for /output off the grader. */
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * The scorer's caps, mirrored here so a local run refuses whatever the sealed gate would refuse:
 * the 160 KiB of dossier source text, at most 4 screenshots of at most 256 KiB each, and game/ held
 * to 993 entries, 48 MiB and 1,000-byte paths.
 */
const gateCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy one of the entry's directories into the output tree, recursively, keeping nothing else. */
function stageDirectory(name: 'game' | 'screenshots'): void {
  const source = join(repoRoot, name);
  mkdirSync(join(outputDir, name), { recursive: true });
  if (existsSync(source)) cpSync(source, join(outputDir, name), { recursive: true });
}

/** Every file under `dir`, relative to it, in a stable order — used only for the summary line below. */
function listFilesUnder(dir: string): string[] {
  const found: string[] = [];
  const pending = [''];
  while (pending.length > 0) {
    const relative = pending.pop() as string;
    const absolute = relative === '' ? dir : join(dir, relative);
    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) pending.push(path);
      else found.push(path);
    }
  }
  return found.sort();
}

/** Total bytes of the named files under `dir`. */
function totalBytes(dir: string, files: string[]): number {
  let bytes = 0;
  for (const file of files) {
    try {
      bytes += lstatSync(join(dir, file)).size;
    } catch {
      // A file that vanished mid-walk changes nothing the gate reads.
    }
  }
  return bytes;
}

stageDirectory('game');
stageDirectory('screenshots');

// A friendly heads-up before the library's own hard check: the gate wants 3 or 4 screenshots, the
// first by name the cover. This never changes the output, it only makes a local run easier to read.
const stagedShots = listFilesUnder(join(outputDir, 'screenshots'));
if (stagedShots.length < 3 || stagedShots.length > 4) {
  console.warn(`main.ts: screenshots/ has ${stagedShots.length} files; the gate wants 3 or 4 (cover first by name).`);
}

try {
  const dossier = buildDossier(outputDir, gateCaps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const gameFiles = listFilesUnder(join(outputDir, 'game'));
  console.log(
    `SOLARA KART GP handed in: ${gameFiles.length} game files (${totalBytes(join(outputDir, 'game'), gameFiles)} bytes), ` +
      `${stagedShots.length} screenshots (cover ${stagedShots[0] ?? 'none'}), dossier.json ${dossier.byteLength} bytes.`,
  );
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(`main.ts: dossier.json not written — ${error.message}`);
  console.error('Check game/ (993 entries, 48 MiB, index.html under 1 MiB) and screenshots/ (3-4 PNG/JPEG under 256 KiB each).');
  process.exitCode = 1;
}

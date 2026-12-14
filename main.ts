// Ashen Banner — hand-in program.
//
// The game itself is the static site in game/ beside this file:
// game/index.html plus plain ES modules, no library, no build step,
// no network request, playable offline in a desktop browser. It is
// a three-map turn-based tactics campaign — Ser Branna, Wren, Ilse
// and Brother Tam act in speed order with two actions each, every
// shot is previewed by a damage forecast, cover / high ground /
// flanking move the numbers, and an AI horde that flanks, takes
// cover and finishes the wounded stands between the squad and
// Warlord Vesskar at the Ashen Gate.
//
// This program (Node 22, standard library only) hands that site in:
// it copies game/ and screenshots/ into the output directory and
// writes dossier.json there, the summary the judge reads, using the
// vendored make.fun library in vendor/ exactly as shipped.
//
//   node serve.ts        play locally at http://localhost:8080
//   node main.ts         hand in (writes /output)
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//                        hand in locally, to read any refusal first
//
// Screenshots: put 3 or 4 PNG/JPEG files in screenshots/; the first
// by name is the cover. Ours are real renders of the game's own
// ?shot= scenes (see game/src/screenshot-scenes.js).

import { createHash } from 'node:crypto';
import {
  closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync,
  readFileSync, readdirSync, readSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError,
  GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps,
} from './vendor/makefun-game.ts';

// Paths are anchored to this file, not the caller's working
// directory, so the grader can invoke main.ts from anywhere.
const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps. text_max_bytes shapes the dossier itself; the
// rest mirror refusals the scorer would make anyway (at most 4
// screenshots of 256 KiB each; game/ at most 993 entries and 48 MiB
// in total, no path under it longer than 1000 bytes), so catching
// them here costs nothing and saves a wasted submission.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyIntoOutput(name: string): void {
  const source = join(repoDir, name);
  const target = join(outputDir, name);
  if (name === 'screenshots') mkdirSync(target, { recursive: true });
  if (existsSync(source)) cpSync(source, target, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyIntoOutput('game');
copyIntoOutput('screenshots');

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  // A grader run ignores stdout, but a local hand-in should say
  // what was packed — and warn, without failing, when two
  // screenshots are byte-identical: four slots, one picture twice
  // is a wasted chance to show the game, never a refusal.
  console.log(handInSummary(outputDir, dossier));
  for (const warning of duplicateScreenshotWarnings(outputDir)) {
    console.error(`warning: ${warning}`);
  }
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first problem it meets. A grader run
  // shows us none of its output, so for a local run we re-walk the
  // output ourselves and print every refusal at once, then fail.
  console.error(refusalReport(outputDir, caps, err));
  process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// Refusal reporting: an independent walk of the output directory that
// lists every rule the dossier builder enforces, so one local run
// shows all fixes needed instead of one at a time. It reads only
// directory listings, file sizes, and each screenshot's first bytes.
// ---------------------------------------------------------------------------

const formatCount = (value: number): string => value.toLocaleString('en-US');

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

type Listing = ReturnType<typeof readdirSync>;

// readdir that records a refusal instead of throwing, so the walk
// can continue past an unreadable directory and report the rest.
function listOrRefuse(path: string, shown: string, refusals: string[]): Listing {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    refusals.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

interface TreeFile {
  path: string;
  bytes: number;
}

// Walk game/ the way the dossier builder does: every file, directory
// and link counts as an entry; plain-file sizes are summed; links
// and special files are refused; over-long paths are named (the
// first five, then a count of the remainder).
function inspectGameTree(dir: string, caps: DossierCaps, refusals: string[]): void {
  const gameDir = join(dir, 'game');
  if (!isDirectory(gameDir)) {
    refusals.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return;
  }

  const maxEntries = caps.game_max_files ?? Infinity;
  const maxTreeBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  const files: TreeFile[] = [];
  const directories: string[] = [];
  const longPaths: string[] = [];
  // Entry counts per top-level name, to say where an over-cap tree
  // is bloated instead of just that it is.
  const entriesByTop = new Map<string, number>();
  let entries = 0;

  const pending = [''];
  while (pending.length > 0) {
    const rel = pending.pop() as string;
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const entry of listOrRefuse(rel === '' ? gameDir : join(gameDir, rel), shown, refusals)) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > maxPathBytes) {
        longPaths.push(`dossier cap: game/${path} is a path of ${formatCount(pathBytes)} bytes (max ${formatCount(maxPathBytes)})`);
      }
      entries += 1;
      const stat = lstatSync(join(gameDir, path));
      if (stat.isDirectory()) {
        directories.push(path);
        pending.push(path);
      } else if (stat.isFile()) {
        files.push({ path, bytes: stat.size });
      } else {
        refusals.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
      if (rel !== '') {
        const top = path.split('/')[0] as string;
        entriesByTop.set(top, (entriesByTop.get(top) ?? 0) + 1);
      }
    }
  }

  refusals.push(...longPaths.slice(0, 5));
  if (longPaths.length > 5) {
    refusals.push(`dossier cap: ... and ${formatCount(longPaths.length - 5)} more paths under game/ over ${formatCount(maxPathBytes)} bytes`);
  }

  if (entries > maxEntries) {
    const busiest = [...entriesByTop]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${formatCount(count)})`);
    const where = busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : '';
    refusals.push(`dossier cap: game/ has ${formatCount(entries)} files and directories (max ${formatCount(maxEntries)})${where}`);
  }

  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  if (totalBytes > maxTreeBytes) {
    const largest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((file) => `game/${file.path} (${formatCount(file.bytes)} bytes)`);
    refusals.push(`dossier cap: game/'s files come to ${formatCount(totalBytes)} bytes (max ${formatCount(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
  }

  // index.html must exist as a plain file at the root, within its cap.
  const index = files.find((file) => file.path === 'index.html');
  if (directories.includes('index.html')) {
    refusals.push('dossier: game/index.html is a directory, not the page');
  } else if (index === undefined) {
    refusals.push("dossier: game/index.html is missing (the page a browser opens, at game's root)");
  } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    refusals.push(`dossier cap: game/index.html is ${formatCount(index.bytes)} bytes (max ${formatCount(INDEX_HTML_MAX_BYTES)})`);
  }
}

// PNG signature and JPEG start-of-image marker, for sniffing
// screenshots by content rather than trusting their extensions.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function looksLikeImage(path: string): boolean {
  const head = Buffer.alloc(8);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, head, 0, 8, 0);
  } finally {
    closeSync(fd);
  }
  const isPng = head.equals(PNG_SIGNATURE);
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  return isPng || isJpeg;
}

// screenshots/: plain files whose names do not start with '.', in
// name order (first is the cover). Checks count, per-file size,
// filename shape, and that each file really is a PNG or JPEG.
function inspectScreenshots(dir: string, caps: DossierCaps, refusals: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  if (!isDirectory(shotsDir)) {
    refusals.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }

  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  const names = listOrRefuse(shotsDir, 'screenshots/', refusals)
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();

  if (names.length === 0) {
    refusals.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  }
  if (names.length > maxShots) {
    refusals.push(`dossier cap: screenshots/ has ${formatCount(names.length)} files (max ${formatCount(maxShots)}): ${names.join(', ')}`);
  }

  for (const name of names) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      refusals.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) {
      refusals.push(`dossier cap: screenshots/${name} is ${formatCount(bytes)} bytes (max ${formatCount(maxShotBytes)})`);
    }
    if (!looksLikeImage(path)) {
      refusals.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
}

function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const refusals: string[] = [];
  inspectGameTree(dir, caps, refusals);
  inspectScreenshots(dir, caps, refusals);
  return refusals;
}

// What main.ts prints on stderr when the dossier builder refuses:
// every refusal our own walk finds, then the builder's own words
// (it stopped at the first one it met).
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let refusals: string[] = [];
  try {
    refusals = collectRefusals(dir, caps);
  } catch {
    // A file vanished mid-walk; the builder's message still stands.
  }
  if (refusals.length === 0) {
    return `main.ts: no dossier.json written: ${err.message}`;
  }
  const noun = refusals.length === 1 ? '1 reason' : `${refusals.length} reasons`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${noun}):`,
    ...refusals.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Hand-in summary: what a successful local run packed, in one line —
// dossier size against its cap, screenshot count, game file count.
// Counts come from the same walk the refusal report uses, so the
// numbers can never disagree with the checks above.
// ---------------------------------------------------------------------------

function handInSummary(dir: string, dossier: string): string {
  const refusals: string[] = [];
  const shots = listOrRefuse(join(dir, 'screenshots'), 'screenshots/', refusals)
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'));
  let gameFiles = 0;
  const pending = [join(dir, 'game')];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    for (const entry of listOrRefuse(current, 'game/', refusals)) {
      if (entry.isDirectory()) pending.push(join(current, entry.name));
      else if (entry.isFile()) gameFiles += 1;
    }
  }
  const dossierBytes = Buffer.byteLength(dossier);
  // Local formatter, not formatCount above: this runs from the
  // top-level try block, before that const is initialised.
  const fmt = (value: number): string => value.toLocaleString('en-US');
  return `main.ts: dossier.json written (${fmt(dossierBytes)} bytes incl. `
    + `screenshots; text cap ${fmt(caps.text_max_bytes)}), ${shots.length} screenshot(s), `
    + `${fmt(gameFiles)} game file(s) in ${outputDir}`;
}

// Byte-identical screenshots, by SHA-256. Names only in the warning;
// the images themselves are the entrant's business.
function duplicateScreenshotWarnings(dir: string): string[] {
  const refusals: string[] = [];
  const byHash = new Map<string, string[]>();
  for (const entry of listOrRefuse(join(dir, 'screenshots'), 'screenshots/', refusals)) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    const hash = createHash('sha256')
      .update(readFileSync(join(dir, 'screenshots', entry.name)))
      .digest('hex');
    byHash.set(hash, [...(byHash.get(hash) ?? []), entry.name]);
  }
  return [...byHash.values()]
    .filter((names) => names.length > 1)
    .map((names) => `screenshots ${names.join(', ')} are identical — `
      + 'each slot should show a different moment of the game');
}

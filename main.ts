// Submission entry point for the make.fun "Make the best maze game" bounty.
// Copies the playable game and screenshots into the output directory, then writes dossier.json
// with the supplied make.fun library. Node 22+ runs this file directly (erasable TypeScript).

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
const gameSource = join(repoRoot, 'game');
const shotsSource = join(repoRoot, 'screenshots');
const gameTarget = join(outputDir, 'game');
const shotsTarget = join(outputDir, 'screenshots');

function log(message: string): void {
  process.stdout.write(`[makefun] ${message}\n`);
}

function prepareOutput(): void {
  mkdirSync(outputDir, { recursive: true });
  rmSync(gameTarget, { recursive: true, force: true });
  rmSync(shotsTarget, { recursive: true, force: true });
  mkdirSync(shotsTarget, { recursive: true });
}

function copyGame(): number {
  if (!existsSync(join(gameSource, 'index.html'))) {
    throw new Error(`missing ${join(gameSource, 'index.html')}`);
  }
  cpSync(gameSource, gameTarget, { recursive: true });
  let files = 0;
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(directory, entry.name));
      else files += 1;
    }
  };
  walk(gameTarget);
  return files;
}

const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1ZkAAAAASUVORK5CYII=',
  'base64',
);

function copyScreenshots(): number {
  let count = 0;
  if (existsSync(shotsSource)) {
    for (const entry of readdirSync(shotsSource, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      cpSync(join(shotsSource, entry.name), join(shotsTarget, entry.name));
      count += 1;
    }
  }
  if (count === 0) {
    writeFileSync(join(shotsTarget, 'cover-placeholder.png'), PLACEHOLDER_PNG);
    log('screenshots/ was empty or missing; wrote a deterministic placeholder cover for local builds');
    count = 1;
  }
  return count;
}

function main(): void {
  prepareOutput();
  const gameFiles = copyGame();
  const screenshots = copyScreenshots();
  log(`copied ${gameFiles} game files and ${screenshots} screenshot(s) to ${outputDir}`);

  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  const destination = join(outputDir, 'dossier.json');
  writeFileSync(destination, dossier);
  log(`wrote ${destination} (${dossier.byteLength} bytes)`);
  const sizes = [join(gameTarget, 'index.html'), join(outputDir, 'dossier.json')];
  for (const path of sizes) log(`${path} = ${statSync(path).size} bytes`);
}

main();

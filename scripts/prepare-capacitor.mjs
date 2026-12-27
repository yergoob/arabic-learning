import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const dist = resolve(root, 'dist');

const webFiles = [
  'index.html',
  'words.json',
  'css',
  'html',
  'icon',
  'js',
];

async function copyAsset(source) {
  const from = resolve(root, source);
  const to = resolve(dist, source);
  if (!existsSync(from)) throw new Error(`Missing required web asset: ${source}`);
  await cp(from, to, { recursive: true });
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const file of webFiles) {
  await copyAsset(file);
}

const audioRoot = resolve(dist, 'edge_tts');
const sourceAudioRoot = resolve(root, 'edge_tts');
if (process.env.WITH_AUDIO === '0') {
  await mkdir(audioRoot, { recursive: true });
} else if (existsSync(sourceAudioRoot)) {
  // Audio is tracked for GitHub Pages and Capacitor; copying it keeps web and IPA builds complete.
  await cp(sourceAudioRoot, audioRoot, { recursive: true });
} else {
  await mkdir(audioRoot, { recursive: true });
}

console.log(`Prepared Capacitor web bundle in ${dist}`);

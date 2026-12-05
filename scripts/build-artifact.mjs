/* global process */
// Builds a small copy of the game for hosting as a page: Phaser loads from a CDN
// (pinned, with a subresource integrity hash) and only the game's own code ships.
import { build } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const phaserPkg = require('phaser/package.json');
const version = phaserPkg.version;
const phaserFile = require.resolve('phaser/dist/phaser.min.js');
const sri = 'sha384-' + createHash('sha384').update(readFileSync(phaserFile)).digest('base64');
const outDir = 'dist-artifact';

await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: 'src/main.ts',
      external: ['phaser'],
      output: { format: 'iife', globals: { phaser: 'Phaser' }, entryFileNames: 'game.js' },
    },
  },
});

const page = readFileSync('index.html', 'utf8').replace(
  /<script type="module" src="\/src\/main.ts"><\/script>/,
  [
    `<script src="https://cdn.jsdelivr.net/npm/phaser@${version}/dist/phaser.min.js" integrity="${sri}" crossorigin="anonymous"></script>`,
    `<script>window.Phaser || document.write('<script src="https://cdnjs.cloudflare.com/ajax/libs/phaser/${version}/phaser.min.js"><\\/script>')</script>`,
    `<script src="./game.js"></script>`,
  ].join('\n    '),
);
if (!page.includes('game.js')) throw new Error('could not place the game script in index.html');
writeFileSync(`${outDir}/index.html`, page);
process.stdout.write(`built ${outDir}/ with Phaser ${version} from the CDN\n`);

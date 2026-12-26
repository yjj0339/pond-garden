import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const localModules = path.join(here, 'node_modules');
const siblingModules = path.resolve(here, '..', 'popup-book-src', 'node_modules');
const nodePaths = [localModules, siblingModules].filter((p) => fs.existsSync(p));

let esbuild;
try {
  esbuild = require('esbuild');
} catch {
  esbuild = require(path.join(siblingModules, 'esbuild'));
}

const result = await esbuild.build({
  entryPoints: [path.join(here, 'src', 'main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  legalComments: 'none',
  absWorkingDir: here,
  nodePaths,
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const shell = fs.readFileSync(path.join(here, 'src', 'template.html'), 'utf8');
const bootJs = 'requestAnimationFrame(() => setTimeout(() => {\n' + js + '\n}, 30));';
const html = shell.replace('/*__BUNDLE__*/', () => bootJs);
const inWorkspace = fs.existsSync(path.join(siblingModules, 'three')) && path.basename(here) === 'pond-garden-src';
const out = process.env.POND_OUT
  ? path.resolve(process.env.POND_OUT)
  : inWorkspace
    ? path.resolve(here, '..', 'pond-garden.html')
    : path.join(here, 'index.html');
fs.writeFileSync(out, html, 'utf8');
console.log('Built', out, (Buffer.byteLength(html) / 1024).toFixed(1), 'KB');

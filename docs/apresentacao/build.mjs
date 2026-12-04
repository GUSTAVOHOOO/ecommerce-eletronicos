import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const shellPath = resolve(__dirname, 'shell.html');
const parts = ['partes/parte1.html', 'partes/parte2.html', 'partes/parte3.html'];
const outPath = resolve(__dirname, 'apresentacao-sistemas-web.html');

const shell = readFileSync(shellPath, 'utf8');
const combined = parts
  .map((rel) => readFileSync(resolve(__dirname, rel), 'utf8').trim())
  .join('\n\n');

const finalHtml = shell.replace('<!-- SLIDES_INJECT_HERE -->', combined);
writeFileSync(outPath, finalHtml, 'utf8');

const slideCount = (finalHtml.match(/<section\s+[^>]*class="[^"]*\bslide\b/g) || []).length;
console.log(`Built ${outPath} (${slideCount} slides, ${(finalHtml.length / 1024).toFixed(1)} KB)`);

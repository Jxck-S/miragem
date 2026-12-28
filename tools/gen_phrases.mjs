#!/usr/bin/env node
// gen_phrases.mjs - copia studio/www/core/phrases.js para o app Roku e o manager.html.
// Uso: node tools/gen_phrases.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHRASES } from '../studio/www/core/phrases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const longestFirst = (list) => list.slice().sort((a, b) => b[0].length - a[0].length);
let stale = false;
function emit(rel, text) {
  const file = path.join(ROOT, rel);
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return;
  if (check) { console.error(`${rel} desatualizado: rode node tools/gen_phrases.mjs`); stale = true; return; }
  fs.writeFileSync(file, text);
  console.log('gerado', rel);
}

// App Roku: array plano [pt, traducao, ...] so do idioma pedido.
const roku = longestFirst([...PHRASES.tv, ...PHRASES.dyn]);
const q = (s) => `"${s.replace(/"/g, '""')}"`;
const fn = (id, col) => `function miragemPhrases_${id}() as Object\n    return [\n${roku.map((p) => `        ${q(p[0])}, ${q(p[col])}`).join(',\n')}\n    ]\nend function\n`;
emit('apps/miragem-roku/components/i18n/phrases.brs',
  `' GERADO por tools/gen_phrases.mjs; edite studio/www/core/phrases.js.\n' Mensagens da TV (miragemd/apps.sh) e da descoberta, em pares PT -> idioma.\n\n${fn('en', 1)}\n${fn('es', 2)}`);

// manager.html: so as mensagens da TV.
const html = fs.readFileSync(path.join(ROOT, 'app/manager.html'), 'utf8');
const re = /(\/\* <gen:phrases>[^\n]*\n)[\s\S]*?( *\/\* <\/gen:phrases> \*\/)/;
if (!re.test(html)) throw new Error('marcador gen:phrases ausente no manager.html');
const body = `  var PHRASES = [\n${longestFirst(PHRASES.tv).map((p) => '    ' + JSON.stringify(p)).join(',\n')}\n  ];\n`;
emit('app/manager.html', html.replace(re, (m, a, b) => a + body + b));
if (stale) process.exit(1);

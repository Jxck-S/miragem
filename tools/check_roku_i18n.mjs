#!/usr/bin/env node
// check_roku_i18n.mjs - confere os textos do app Roku (components/i18n/*.brs):
// mesmas chaves e {marcadores} em todos os idiomas, idiomas registrados na cena e no XML,
// chaves usadas em T()/TF() existentes e nenhum texto de tela fixo no codigo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMP = path.join(ROOT, 'apps', 'miragem-roku', 'components');
const read = (f) => fs.readFileSync(path.join(COMP, f), 'utf8');
const STR = '"(?:[^"]|"")*"';
const errors = [];

function parseTable(src) {
  const out = {};
  const dups = [];
  for (const line of src.split('\n')) {
    if (/^\s*'/.test(line)) continue;
    // valor = literal seguido opcionalmente de concatenacoes (+ Chr(10) + "...")
    for (const m of line.matchAll(new RegExp(`(?:^|[{,])\\s*([a-z][a-z0-9_]*):\\s*(${STR}(?:\\s*\\+\\s*(?:Chr\\(10\\)|${STR}))*)`, 'g'))) {
      if (m[1] in out) dups.push(m[1]);
      out[m[1]] = m[2];
    }
  }
  return { table: out, dups };
}

const langs = fs.readdirSync(path.join(COMP, 'i18n')).filter((f) => f.endsWith('.brs') && f !== 'phrases.brs').map((f) => f.slice(0, -4)).sort();
const scene = read('MiragemScene.brs').replace(/^[ \t]*'.*$/gm, "'");
const xml = read('MiragemScene.xml');
const tables = {};
for (const id of langs) {
  const { table, dups } = parseTable(read(`i18n/${id}.brs`));
  tables[id] = table;
  if (dups.length) errors.push(`${id}: chaves repetidas: ${dups.join(', ')}`);
}

const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
const base = tables.pt;
for (const id of langs) {
  const t = tables[id];
  for (const k of Object.keys(base)) {
    if (!(k in t)) errors.push(`${id}: falta ${k}`);
    else {
      if (t[k] === '""') errors.push(`${id}: ${k} vazia`);
      if (marks(t[k]) !== marks(base[k])) errors.push(`${id}: marcadores de ${k} diferem do pt`);
      if (/\{\w*[A-Z]\w*\}/.test(t[k])) errors.push(`${id}: marcador com maiuscula em ${k}`);
    }
  }
  for (const k of Object.keys(t)) if (!(k in base)) errors.push(`${id}: sobra ${k}`);
  if (!(`lang_${id}` in base)) errors.push(`falta a chave lang_${id}`);
  if (!xml.includes(`pkg:/components/i18n/${id}.brs`)) errors.push(`MiragemScene.xml nao inclui i18n/${id}.brs`);
  if (!scene.includes(`miragemStrings_${id}()`)) errors.push(`stringsFor() nao conhece ${id}`);
}
const reg = (scene.match(/function appLanguages\(\) as Object\s+return \[([^\]]*)\]/) || [])[1] || '';
const registered = [...reg.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
if (registered.join() !== langs.join()) errors.push(`appLanguages() = [${registered}] mas ha arquivos para [${langs}]`);

for (const m of scene.matchAll(/\bT\("([a-z0-9_]+)"\)/g)) if (!(m[1] in base)) errors.push(`T("${m[1]}") nao existe`);
for (const m of scene.matchAll(/\bTF\("([a-z0-9_]+)", \{([^}]*)\}/g)) {
  if (!(m[1] in base)) { errors.push(`TF("${m[1]}") nao existe`); continue; }
  const given = [...m[2].matchAll(/(?:^|,)\s*(\w+):/g)].map((x) => `{${x[1].toLowerCase()}}`).sort().join(',');
  if (given !== [...new Set(marks(base[m[1]]).split(','))].join(',')) errors.push(`TF("${m[1]}"): recebe ${given}, texto usa ${marks(base[m[1]])}`);
}
for (const m of read('MiragemTask.brs').matchAll(/"(err_[a-z_]+)"/g)) if (!(m[1] in base)) errors.push(`MiragemTask: ${m[1]} nao existe`);

// Texto fixo em pontos que vao para a tela. Diagnosticos tecnicos (dyn*) e print ficam de fora.
const PT_WORDS = /[À-ú]|\b(nao|sem|para|falha|loja|modelo|alvo|instalador|metodo|verificar|voltar|iniciar|aguardando|avisos|livres|invalido|indisponivel|vazio|generico|nenhum)\b/i;
let current = '';
scene.split('\n').forEach((line, i) => {
  if (/^\s*('|print\b)/.test(line)) return;
  const def = line.match(/^(?:sub|function) (\w+)/i);
  if (def) current = def[1];
  // dyn*: traduzido na exibicao por LM(); targetIds/candidatesText: so console.
  if (/^(dyn|targetIds$|candidatesText$|isGenericModelToken$)/.test(current)) return;
  for (const s of line.split(/\bprint "/)[0].match(new RegExp(STR, 'g')) || []) if (PT_WORDS.test(s)) errors.push(`MiragemScene.brs:${i + 1}: texto fixo ${s}`);
});

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`i18n do app Roku ok: ${langs.join('/')} · ${Object.keys(base).length} chaves`);

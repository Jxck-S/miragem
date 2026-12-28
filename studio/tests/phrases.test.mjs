import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PHRASES, localizeMessage } from '../www/core/phrases.js';
import { MESSAGES, setLocale, t } from '../www/core/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
// Palavras que so existem em PT (nada que tambem seja ingles ou identificador).
const PT = /[ãõçáéíóúâêô]|(?<![.\w])(nao|NAO|sem|falha|falhou|loja|modelo|alvo|aviso|invalid[oa]s?|ausentes?|indisponivel|vazi[oa]s?|curtos?|erro|arquivo|nenhum[a]?|ativ[oa]|chave|disponivel|apenas|requer|exige|encontrad[oa]s?|incompativel|livres|bloquead[oa]|instalad[oa]|restaurad[oa]|protegido|secao|secoes|membro|rejeitad[oa]s?|divergente|proibidos?|somente|valid[oa]|fora|pacote|diretorio|acao|memoria|consegui|carregar|claro|contem|cancelado|truncado|desalinhado|inesperad[oa]|detectado|lidos|candidat[oa]s|registrador|variavel|cadeia|simbolo|literais|entrada|com|em|para|uso)\b/;
const clean = (s) => s.replace('%s:%d', '0.0.0.0:8090').replace(/\$\{[^}]*\}|%[-\d.]*[a-z]+|\$\w+/g, 'X');

test('frases: 3 colunas, sem repetidas e traducao que nao reativa outra frase', () => {
  const seen = new Set();
  for (const [scope, list] of Object.entries(PHRASES)) for (const p of list) {
    assert.equal(p.length, 3, `${scope}: ${p[0]}`);
    assert.ok(p.every((x) => x && x.trim()), p[0]);
    assert.ok(!seen.has(p[0]), `repetida: ${p[0]}`);
    seen.add(p[0]);
    assert.equal(PT.test(p[1]), false, `EN ainda em PT: ${p[1]}`);
    // Roku/manager trocam em sequencia: a saida EN nao pode conter outra frase PT.
    assert.equal(localizeMessage(p[1], 'en'), p[1], p[0]);
  }
  assert.equal(localizeMessage('catalogo: ausente · apps.sh: ausente', 'en'), 'catalog: missing · apps.sh: missing');
  assert.equal(localizeMessage('sem memoria', 'pt-BR'), 'sem memoria');
});

test('frases: mensagens PT do miragemd, apps.sh, root_persist, descoberta e engine saem em ingles', () => {
  const found = [];
  const add = (src, s) => { const x = clean(s); if (PT.test(x)) found.push([src, x]); };
  const c = read('tools/miragemd.c').split('\n').filter((l) => !/^\s*(\/\*|\*|\/\/)/.test(l)).join('\n');
  for (const m of c.matchAll(/\\"(?:msg|error)\\":\\"([^"\\]*)/g)) add('miragemd', m[1]);
  for (const m of c.matchAll(/snprintf\((?:err|detail)[^"]*"((?:[^"\\]|\\.)*)"/g)) add('miragemd', m[1]);
  const diag = c.slice(c.indexOf('static void api_diag'), c.indexOf('static void api_logs'));
  // "ausente" solto entra em "catalogo: %s · apps.sh: %s" (frases completas no catalogo).
  for (const m of diag.matchAll(/"([^"\\]*)"/g)) if (m[1] !== 'ausente') add('miragemd diag', m[1]);
  for (const f of ['tools/apps.sh', 'tools/root_persist_tv.sh']) {
    for (const l of read(f).split('\n')) {
      // log/wlog ficam crus: sao linhas de log, nao mensagens de tela.
      if (/^\s*#|^\s*w?log /.test(l)) continue;
      for (const m of l.matchAll(/(?:\b(?:die|tv_die|say|print)\b\s*\(?|REASON=|\\?"(?:msg|error)\\?":\\?)\s*"((?:[^"\\]|\\.)*)"/g)) add(f, m[1]);
    }
  }
  const scene = read('apps/miragem-roku/components/MiragemScene.brs');
  for (const l of scene.slice(scene.indexOf('sub dynFailSummary'), scene.indexOf('function findParseJsonTarget')).split('\n')) {
    if (/^\s*('|print\b)/.test(l)) continue;
    for (const m of l.matchAll(/"([^"]*)"/g)) add('dyn', m[1]);
  }
  for (const f of ['kernel_engine', 'kernels', 'payload', 'persistence', 'store', 'privacy']) {
    for (const l of read(`studio/www/core/${f}.js`).split('\n')) {
      if (/\bt\('/.test(l)) continue;
      const m = l.match(/(?:new Error\(|errors\.push\(|warnings\.push\(|steps\.push\(|error: |reason: |instructions = |\blog\(|rec\.note = |warnings: \[|format: )(.*)/);
      for (const q of m ? m[1].matchAll(/'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"([^"]*)"/g) : []) if (q[1] !== 'simbolo') add(f, q[1] ?? q[2] ?? q[3]);
    }
  }
  assert.ok(found.length > 150, `mensagens achadas: ${found.length}`);
  const left = found.map(([src, s]) => [src, s, localizeMessage(s, 'en')]).filter((x) => PT.test(x[2])).map((x) => `${x[0]}: ${x[1]} -> ${x[2]}`);
  assert.deepEqual([...new Set(left)], []);
});

test('frases: t() localiza variaveis, nao mexe nas tabelas e copias geradas estao em dia', () => {
  setLocale('en');
  assert.match(t('persistStatusError', { err: 'script de persistencia ausente' }), /persistence script missing/);
  setLocale('pt-BR');
  assert.match(t('persistStatusError', { err: 'script de persistencia ausente' }), /script de persistencia ausente/);
  for (const [k, v] of Object.entries(MESSAGES.en)) assert.equal(localizeMessage(v, 'en'), v, k);
  execFileSync(process.execPath, [path.join(ROOT, 'tools/gen_phrases.mjs'), '--check']);
});

test('app Roku: a tabela de frases nao e carregada antes do groom', () => {
  const scene = read('apps/miragem-roku/components/MiragemScene.brs');
  const body = (n) => scene.match(new RegExp(`^(sub|function) ${n}\\([\\s\\S]*?^end \\1`, 'm'))[0];
  assert.match(body('showToast'), /if m\.view <> "installer" then txt = LM\(txt\)/);
  const inst = body('startParseJsonInstall');
  assert.ok(inst.indexOf('LM(') > inst.indexOf('if not dynOk then'));
  assert.ok(inst.lastIndexOf('LM(') < inst.indexOf('m.installer.stage = "running"'));
  for (const m of scene.matchAll(/^(?:sub|function) (dyn\w+)/gm)) assert.doesNotMatch(body(m[1]), /\bLM\(/, m[1]);
});

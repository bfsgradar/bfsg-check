#!/usr/bin/env node
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { checkPage, launch } from './check.js';
import { RULES, IMPACT_DE } from './rules.js';

const HELP = `bfsg-check – Barrierefreiheits-Check nach WCAG 2.1/2.2 AA (axe-core)

  bfsg-check <url> [weitere URLs]

  --json              Ergebnis als JSON ausgeben
  --fail-on <stufe>   Exit-Code 1 ab dieser Stufe: critical, serious (Standard), moderate, minor, never
  --summary <datei>   Bericht als Markdown an eine Datei anhängen (z. B. "$GITHUB_STEP_SUMMARY")
  --help              Diese Hilfe

Exit-Codes: 0 = bestanden, 1 = Funde ab der gewählten Stufe, 2 = Aufruf fehlerhaft oder Seite nicht prüfbar`;
const LEVELS = ['critical', 'serious', 'moderate', 'minor'];

function fail(message) { console.error(message); process.exit(2); }

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, 'fail-on': { type: 'string', default: 'serious' }, summary: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
} catch (e) { fail(`${e.message}\n\n${HELP}`); }
const { values, positionals } = args;
if (values.help) { console.log(HELP); process.exit(0); }
if (!positionals.length) fail(HELP);
if (![...LEVELS, 'never'].includes(values['fail-on'])) fail(`Unbekannte Stufe „${values['fail-on']}“.\n\n${HELP}`);
const urls = positionals.map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`));

let browser;
try { browser = await launch(); } catch (e) {
  fail(/Executable doesn't exist/.test(e.message) ? 'Chromium fehlt. Einmalig installieren mit: npx playwright install chromium' : e.message);
}
// Bis zu drei Seiten gleichzeitig, Ausgabe in der Reihenfolge der URLs
const results = [];
const queue = urls.entries();
await Promise.all(Array.from({ length: 3 }, async () => {
  for (const [i, url] of queue) {
    try { results[i] = await checkPage(browser, url); } catch (e) { results[i] = { url, error: e.message.split('\n')[0] }; }
  }
}));
await browser.close();

const rank = (impact) => { const i = LEVELS.indexOf(impact); return i < 0 ? LEVELS.length : i; };
for (const r of results) r.violations?.sort((a, b) => rank(a.impact) - rank(b.impact) || b.count - a.count);
const FOOTER = 'Automatische Tests finden nur einen Teil der Barrieren. Tastatur und Screenreader bitte zusätzlich von Hand prüfen.';

if (values.summary) {
  const md = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/([\\|*_`[\]])/g, '\\$1').replace(/\s+/g, ' ');
  const parts = ['## Barrierefreiheits-Check (WCAG 2.1/2.2 AA)'];
  for (const r of results) {
    parts.push(`### ${md(r.url)}`);
    if (r.error) { parts.push(`Nicht prüfbar: ${md(r.error)}`); continue; }
    if (!r.violations.length) parts.push('Keine automatisch erkennbaren Fehler.');
    else parts.push(['| Schwere | Fund | Anzahl | WCAG | Behebung | Beispiel |', '|---|---|---|---|---|---|',
      ...r.violations.map((v) => { const rule = RULES[v.id]; return `| ${[IMPACT_DE[v.impact] || v.impact, rule?.t || v.help, v.count, rule?.c || '', rule?.f || '', v.examples[0]?.selector || ''].map(md).join(' | ')} |`; })].join('\n'));
    if (!r.statementLink) parts.push('Hinweis: Kein Link zu einer Barrierefreiheitserklärung gefunden.');
  }
  parts.push(FOOTER);
  try { fs.appendFileSync(values.summary, `${parts.join('\n\n')}\n`); } catch (e) { fail(`Bericht nicht geschrieben: ${e.message}`); }
}

if (values.json) console.log(JSON.stringify(results, null, 2));
else {
  for (const r of results) {
    console.log(`\n${r.url}`);
    if (r.error) { console.log(`  Nicht prüfbar: ${r.error}`); continue; }
    if (!r.violations.length) console.log('  Keine automatisch erkennbaren Fehler.');
    for (const v of r.violations) {
      const rule = RULES[v.id];
      console.log(`\n  [${IMPACT_DE[v.impact] || v.impact}] ${rule?.t || v.help} (${v.count}×${rule ? `, WCAG ${rule.c}` : ''})`);
      if (rule) console.log(`    Behebung: ${rule.f}`);
      for (const x of v.examples) console.log(`    - ${x.selector}`);
    }
    if (!r.statementLink) console.log('\n  Hinweis: Kein Link zu einer Barrierefreiheitserklärung gefunden.');
  }
  console.log(`\n${FOOTER}`);
}
if (results.some((r) => r.error)) process.exitCode = 2;
else if (values['fail-on'] !== 'never' && results.some((r) => r.violations.some((v) => rank(v.impact) <= rank(values['fail-on'])))) process.exitCode = 1;

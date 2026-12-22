#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { checkPage, launch } from './check.js';
import { RULES, IMPACT_DE } from './rules.js';

const HELP = `bfsg-check – Barrierefreiheits-Check nach WCAG 2.1/2.2 AA (axe-core)

  bfsg-check <url> [weitere URLs]

  --json              Ergebnis als JSON ausgeben
  --fail-on <stufe>   Exit-Code 1 ab dieser Stufe: critical, serious (Standard), moderate, minor, never
  --help              Diese Hilfe

Exit-Codes: 0 = bestanden, 1 = Funde ab der gewählten Stufe, 2 = Aufruf fehlerhaft oder Seite nicht prüfbar`;
const LEVELS = ['critical', 'serious', 'moderate', 'minor'];

function fail(message) { console.error(message); process.exit(2); }

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, 'fail-on': { type: 'string', default: 'serious' }, help: { type: 'boolean', short: 'h' } } });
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
const results = [];
for (const url of urls) {
  try { results.push(await checkPage(browser, url)); } catch (e) { results.push({ url, error: e.message.split('\n')[0] }); }
}
await browser.close();

const rank = (impact) => { const i = LEVELS.indexOf(impact); return i < 0 ? LEVELS.length : i; };
if (values.json) console.log(JSON.stringify(results, null, 2));
else {
  for (const r of results) {
    console.log(`\n${r.url}`);
    if (r.error) { console.log(`  Nicht prüfbar: ${r.error}`); continue; }
    if (!r.violations.length) console.log('  Keine automatisch erkennbaren Fehler.');
    for (const v of r.violations.sort((a, b) => rank(a.impact) - rank(b.impact) || b.count - a.count)) {
      const rule = RULES[v.id];
      console.log(`\n  [${IMPACT_DE[v.impact] || v.impact}] ${rule?.t || v.help} (${v.count}×${rule ? `, WCAG ${rule.c}` : ''})`);
      if (rule) console.log(`    Behebung: ${rule.f}`);
      for (const x of v.examples) console.log(`    - ${x.selector}`);
    }
    if (!r.statementLink) console.log('\n  Hinweis: Kein Link zu einer Barrierefreiheitserklärung gefunden.');
  }
  console.log('\nAutomatische Tests finden nur einen Teil der Barrieren. Tastatur und Screenreader bitte zusätzlich von Hand prüfen.');
}
if (results.some((r) => r.error)) process.exitCode = 2;
else if (values['fail-on'] !== 'never' && results.some((r) => r.violations.some((v) => rank(v.impact) <= rank(values['fail-on'])))) process.exitCode = 1;

#!/usr/bin/env node
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { checkPage, launch } from './check.js';
import { RULES, IMPACT_DE } from './rules.js';

// Sprache vor dem Auswerten der übrigen Optionen bestimmen, damit auch Fehlermeldungen passen
const EN = process.argv.some((a, i, all) => a === '--lang=en' || (a === '--lang' && all[i + 1] === 'en'));
const T = EN ? {
  help: `bfsg-check: accessibility check against WCAG 2.1/2.2 AA (axe-core plus reflow at 400% zoom)

  bfsg-check <url> [more URLs]

  --lang <de|en>      Output language, default is German (de)
  --json              Print the result as JSON
  --fail-on <level>   Exit code 1 from this level on: critical, serious (default), moderate, minor, never
  --summary <file>    Append a Markdown report to a file (e.g. "$GITHUB_STEP_SUMMARY")
  --help              This help

Exit codes: 0 = passed, 1 = findings at or above the level, 2 = wrong usage or page could not be checked`,
  level: (l) => `Unknown level "${l}".`, lang: (l) => `Unknown language "${l}" (de or en).`,
  browser: 'Chromium is missing. Install it once with: npx playwright install chromium',
  title: '## Accessibility check (WCAG 2.1/2.2 AA)', failed: 'Could not be checked', none: 'No automatically detectable errors.',
  head: '| Severity | Finding | Count | WCAG | How to fix | Example |', fix: 'How to fix', written: 'Report not written',
  statement: 'Note: no link to an accessibility statement found.',
  footer: 'Automated tests find only some of the barriers. Please also test with a keyboard and a screen reader.',
} : {
  help: `bfsg-check – Barrierefreiheits-Check nach WCAG 2.1/2.2 AA (axe-core, dazu Querscrollen bei 400 % Zoom)

  bfsg-check <url> [weitere URLs]

  --lang <de|en>      Sprache der Ausgabe, Standard: de (English: --lang en)
  --json              Ergebnis als JSON ausgeben
  --fail-on <stufe>   Exit-Code 1 ab dieser Stufe: critical, serious (Standard), moderate, minor, never
  --summary <datei>   Bericht als Markdown an eine Datei anhängen (z. B. "$GITHUB_STEP_SUMMARY")
  --help              Diese Hilfe

Exit-Codes: 0 = bestanden, 1 = Funde ab der gewählten Stufe, 2 = Aufruf fehlerhaft oder Seite nicht prüfbar`,
  level: (l) => `Unbekannte Stufe „${l}“.`, lang: (l) => `Unbekannte Sprache „${l}“ (de oder en).`,
  browser: 'Chromium fehlt. Einmalig installieren mit: npx playwright install chromium',
  title: '## Barrierefreiheits-Check (WCAG 2.1/2.2 AA)', failed: 'Nicht prüfbar', none: 'Keine automatisch erkennbaren Fehler.',
  head: '| Schwere | Fund | Anzahl | WCAG | Behebung | Beispiel |', fix: 'Behebung', written: 'Bericht nicht geschrieben',
  statement: 'Hinweis: Kein Link zu einer Barrierefreiheitserklärung gefunden.',
  footer: 'Automatische Tests finden nur einen Teil der Barrieren. Tastatur und Screenreader bitte zusätzlich von Hand prüfen.',
};
/** Texte zu einem Fund: Deutsch aus rules.js, Englisch aus axe-core mit Link zur Anleitung */
const describe = (v) => {
  const rule = EN ? null : RULES[v.id];
  return { severity: EN ? v.impact : IMPACT_DE[v.impact] || v.impact, title: rule?.t || v.help, wcag: rule?.c || v.wcag || '', fix: rule?.f || v.helpUrl };
};
const LEVELS = ['critical', 'serious', 'moderate', 'minor'];

function fail(message) { console.error(message); process.exit(2); }

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { lang: { type: 'string', default: 'de' }, json: { type: 'boolean' }, 'fail-on': { type: 'string', default: 'serious' }, summary: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
} catch (e) { fail(`${e.message}\n\n${T.help}`); }
const { values, positionals } = args;
if (values.help) { console.log(T.help); process.exit(0); }
if (!positionals.length) fail(T.help);
if (!['de', 'en'].includes(values.lang)) fail(`${T.lang(values.lang)}\n\n${T.help}`);
if (![...LEVELS, 'never'].includes(values['fail-on'])) fail(`${T.level(values['fail-on'])}\n\n${T.help}`);
const urls = positionals.map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`));

let browser;
try { browser = await launch(); } catch (e) {
  fail(/Executable doesn't exist/.test(e.message) ? T.browser : e.message);
}
// Bis zu drei Seiten gleichzeitig, Ausgabe in der Reihenfolge der URLs
const results = [];
const queue = urls.entries();
await Promise.all(Array.from({ length: 3 }, async () => {
  for (const [i, url] of queue) {
    try { results[i] = await checkPage(browser, url, { lang: values.lang }); } catch (e) { results[i] = { url, error: e.message.split('\n')[0] }; }
  }
}));
await browser.close();

const rank = (impact) => { const i = LEVELS.indexOf(impact); return i < 0 ? LEVELS.length : i; };
for (const r of results) r.violations?.sort((a, b) => rank(a.impact) - rank(b.impact) || b.count - a.count);

if (values.summary) {
  const md = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/([\\|*_`[\]])/g, '\\$1').replace(/\s+/g, ' ');
  const parts = [T.title];
  for (const r of results) {
    parts.push(`### ${md(r.url)}`);
    if (r.error) { parts.push(`${T.failed}: ${md(r.error)}`); continue; }
    if (!r.violations.length) parts.push(T.none);
    else parts.push([T.head, '|---|---|---|---|---|---|',
      ...r.violations.map((v) => { const d = describe(v); return `| ${[d.severity, d.title, v.count, d.wcag, d.fix, v.examples[0]?.selector || ''].map(md).join(' | ')} |`; })].join('\n'));
    if (!r.statementLink) parts.push(T.statement);
  }
  parts.push(T.footer);
  try { fs.appendFileSync(values.summary, `${parts.join('\n\n')}\n`); } catch (e) { fail(`${T.written}: ${e.message}`); }
}

if (values.json) console.log(JSON.stringify(results, null, 2));
else {
  for (const r of results) {
    console.log(`\n${r.url}`);
    if (r.error) { console.log(`  ${T.failed}: ${r.error}`); continue; }
    if (!r.violations.length) console.log(`  ${T.none}`);
    for (const v of r.violations) {
      const d = describe(v);
      console.log(`\n  [${d.severity}] ${d.title} (${v.count}×${d.wcag ? `, WCAG ${d.wcag}` : ''})`);
      if (d.fix) console.log(`    ${T.fix}: ${d.fix}`);
      for (const x of v.examples) console.log(`    - ${x.selector}`);
    }
    if (!r.statementLink) console.log(`\n  ${T.statement}`);
  }
  console.log(`\n${T.footer}`);
}
if (results.some((r) => r.error)) process.exitCode = 2;
else if (values['fail-on'] !== 'never' && results.some((r) => r.violations.some((v) => rank(v.impact) <= rank(values['fail-on'])))) process.exitCode = 1;

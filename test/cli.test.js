import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../cli.js', import.meta.url));
const page = (body) => `<!doctype html><html lang="de"><head><title>Test</title></head><body><main><h1>Test</h1>${body}</main></body></html>`;
const PAGES = {
  '/ok': page('<a href="/barrierefreiheit">Barrierefreiheit</a><button aria-label="Währung ändern (Euro ist die aktuelle Währung)"><span aria-hidden="true">€</span> Euro</button>'),
  '/bad': page('<img src="x.png"><button aria-label="Wähle Optionen">Ausführung wählen</button>'),
  '/breit': page('<a href="/barrierefreiheit">Barrierefreiheit</a><div class="box" style="width:600px">zu breit</div><div style="overflow-x:auto"><div id="tabelle" style="width:900px">eigener Scrollbereich</div></div>'),
  '/tabelle': page('<a href="/barrierefreiheit">Barrierefreiheit</a><div tabindex="0" role="region" aria-label="Tabelle" style="overflow-x:auto"><div style="width:900px">eigener Scrollbereich</div></div>'),
};
const server = http.createServer((q, r) => { r.writeHead(PAGES[q.url] ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); r.end(PAGES[q.url] || ''); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const run = (...args) => new Promise((resolve) => execFile(process.execPath, [CLI, ...args], (e, out, err) => resolve({ code: e ? e.code : 0, out, err })));
test.after(() => server.close());

test('Exit-Codes, Fehlalarm-Filter und Ausgabe', { concurrency: 4 }, async (t) => {
  await Promise.all([
    t.test('Seite ohne Fehler: 0, Klammer-Fehlalarm gefiltert', async () => {
      const { code, out } = await run('--json', `${base}/ok`);
      const [r] = JSON.parse(out);
      assert.equal(code, 0); assert.deepEqual(r.violations, []); assert.equal(r.statementLink, true);
    }),
    t.test('Seite mit Fehlern: 1, deutsche Hinweise', async () => {
      const { code, out } = await run(`${base}/bad`);
      assert.equal(code, 1); assert.match(out, /Bilder ohne Alternativtext/); assert.match(out, /Sichtbarer Text weicht/); assert.match(out, /Kein Link zu einer Barrierefreiheitserklärung/);
    }),
    t.test('--fail-on never: 0', async () => assert.equal((await run('--fail-on', 'never', `${base}/bad`)).code, 0)),
    t.test('--summary: Markdown mit allen Seiten in Reihenfolge, HTML maskiert', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfsg-'));
      const file = path.join(dir, 'summary.md');
      const { code } = await run('--summary', file, '--', `${base}/bad`, `${base}/weg`, `${base}/ok`);
      const text = fs.readFileSync(file, 'utf8');
      fs.rmSync(dir, { recursive: true });
      assert.equal(code, 2);
      assert.match(text, /\/bad[^]*\| kritisch \| Bilder ohne Alternativtext \| 1 \|[^]*\/weg[^]*Nicht prüfbar: HTTP 404[^]*\/ok[^]*Keine automatisch/);
      assert.doesNotMatch(text, /<img/);
    }),
    t.test('Querscrollen bei 320 px: gemeldet, bricht den Standardlauf aber nicht ab', async () => {
      const { code, out } = await run('--json', `${base}/breit`);
      const [v, ...more] = JSON.parse(out)[0].violations;
      assert.equal(code, 0); assert.equal(more.length, 0); assert.equal(v.id, 'reflow-horizontal-scroll');
      assert.equal(v.count, 1); assert.match(v.examples[0].selector, /div\.box$/); assert.ok(v.pageWidth >= 600);
      const strict = await run('--fail-on', 'moderate', `${base}/breit`);
      assert.equal(strict.code, 1); assert.match(strict.out, /\[mittel\] Seite scrollt bei starker Vergrößerung quer \(1×, WCAG 1\.4\.10\)/);
    }),
    t.test('eigener Scrollbereich zählt nicht als Querscrollen', async () => assert.deepEqual(JSON.parse((await run('--json', `${base}/tabelle`)).out)[0].violations, [])),
    t.test('--lang en: englisch, ohne deutsche Reste', async () => {
      const { code, out } = await run('--lang', 'en', `${base}/bad`);
      assert.equal(code, 1); assert.match(out, /\[critical\] Images must have alternative text \(1×, WCAG 1\.1\.1\)\n    How to fix: https:\/\/dequeuniversity\.com/);
      assert.match(out, /no link to an accessibility statement/); assert.doesNotMatch(out, /Behebung|Hinweis|kritisch|schwer/);
      const bad = await run('--lang', 'xx', base);
      assert.equal(bad.code, 2);
    }),
    t.test('404: 2', async () => assert.equal((await run(`${base}/weg`)).code, 2)),
    t.test('ohne URL und mit falscher Stufe: 2', async () => { assert.equal((await run()).code, 2); assert.equal((await run('--fail-on', 'x', base)).code, 2); }),
  ]);
});

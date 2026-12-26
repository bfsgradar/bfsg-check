import fs from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Querscrollen bei 320 px Breite (entspricht 1280 px bei 400 % Zoom, WCAG 1.4.10). axe-core hat dafür keine Regel.
 * Gemeldet wird ab 20 px Überstand. Fixierte Elemente und eigene Scrollbereiche zählen nicht; ob eine Ausnahme
 * greift (z. B. Karte oder Datentabelle), muss ein Mensch entscheiden, deshalb die Stufe „moderate“.
 */
async function checkReflow(page) {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const root = document.documentElement;
    const width = root.clientWidth; const pageWidth = root.scrollWidth;
    if (pageWidth <= width + 20) return null;
    const sticksOut = (e) => {
      const box = e.getBoundingClientRect();
      if (box.right <= width + 20 || !box.width || !box.height) return false;
      const style = getComputedStyle(e);
      if (style.visibility === 'hidden' || style.position === 'fixed') return false;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return false;
      return true;
    };
    const all = [...document.querySelectorAll('body *')].filter(sticksOut);
    const parents = new Set(all.map((e) => e.parentElement));
    const inner = all.filter((e) => !parents.has(e));
    if (!inner.length) return null;
    const selector = (e) => {
      const parts = [];
      for (let n = e; n && n !== document.body && parts.length < 4; n = n.parentElement) {
        if (n.id) { parts.unshift(`#${CSS.escape(n.id)}`); break; }
        const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
        parts.unshift(n.localName + (n.classList[0] ? `.${CSS.escape(n.classList[0])}` : same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
      }
      return parts.join(' > ');
    };
    return {
      id: 'reflow-horizontal-scroll', impact: 'moderate', wcag: '1.4.10', count: inner.length, pageWidth,
      help: `Page scrolls sideways at 320 px (400% zoom): content is ${pageWidth} px wide`, helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/reflow.html',
      examples: inner.slice(0, 3).map((e) => ({ selector: selector(e), html: e.outerHTML.slice(0, 200) })),
    };
  });
}

/** Prüft eine Seite im echten Browser. Alles läuft lokal, es werden keine Daten an Dritte gesendet. */
export async function checkPage(browser, url, { timeout = 30000, lang = 'de' } = {}) {
  const context = await browser.newContext({ locale: lang === 'en' ? 'en-GB' : 'de-DE', viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
    if (response && response.status() >= 400) throw new Error(`HTTP ${response.status()}`);
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    // Einblend-Animationen beim Scrollen auslösen und beenden, sonst gelten halb transparente Texte als Kontrastfehler
    await page.evaluate(async () => {
      const height = Math.min(document.documentElement.scrollHeight, 20000);
      for (let y = 0; y < height; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    await page.addStyleTag({ content: '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}' });
    await page.waitForTimeout(300);
    await page.addScriptTag({ content: AXE });
    const result = await page.evaluate(async (tags) => {
      const { axe } = window;
      const r = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'], elementRef: true });
      // Fehlalarm bei WCAG 2.5.3: axe-core 4.14.1 ignoriert Text in Klammern im Namen (dequelabs/axe-core#5499)
      const words = (t) => ((t || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join(' ');
      const label = r.violations.find((v) => v.id === 'label-content-name-mismatch');
      if (label) {
        axe.setup(document);
        try {
          const { accessibleText, visible } = axe.commons.text;
          label.nodes = label.nodes.filter((n) => {
            const seen = words(visible(n.element, false));
            return !seen || !` ${words(accessibleText(n.element))} `.includes(` ${seen} `);
          });
        } finally { axe.teardown(); }
      }
      return r.violations.filter((v) => v.nodes.length).map((v) => ({
        id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl.split('?')[0], wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => `${t[4]}.${t[5]}.${t.slice(6)}`).join(', '), count: v.nodes.length,
        examples: v.nodes.slice(0, 3).map((n) => ({ selector: n.target.flat().join(' '), html: n.html.slice(0, 200) })),
      }));
    }, TAGS);
    const statementLink = await page.evaluate(() => [...document.querySelectorAll('a[href]')].some((a) =>
      /barrierefrei|barrierearm|accessibility|zugänglichkeit/i.test(`${a.textContent} ${a.getAttribute('aria-label') || ''} ${a.getAttribute('href')}`)));
    const reflow = await checkReflow(page);
    if (reflow) result.push(reflow);
    return { url: page.url(), violations: result, statementLink };
  } finally { await context.close(); }
}

export const launch = () => chromium.launch();

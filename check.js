import fs from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Prüft eine Seite im echten Browser. Alles läuft lokal, es werden keine Daten an Dritte gesendet. */
export async function checkPage(browser, url, { timeout = 30000 } = {}) {
  const context = await browser.newContext({ locale: 'de-DE', viewport: { width: 1280, height: 900 }, bypassCSP: true, reducedMotion: 'reduce' });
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
        id: v.id, impact: v.impact, help: v.help, count: v.nodes.length,
        examples: v.nodes.slice(0, 3).map((n) => ({ selector: n.target.flat().join(' '), html: n.html.slice(0, 200) })),
      }));
    }, TAGS);
    const statementLink = await page.evaluate(() => [...document.querySelectorAll('a[href]')].some((a) =>
      /barrierefrei|barrierearm|accessibility|zugänglichkeit/i.test(`${a.textContent} ${a.getAttribute('aria-label') || ''} ${a.getAttribute('href')}`)));
    return { url: page.url(), violations: result, statementLink };
  } finally { await context.close(); }
}

export const launch = () => chromium.launch();

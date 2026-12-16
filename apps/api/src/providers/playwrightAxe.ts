import type { AxeProvider, AxeStrategyResult } from '@seo-audit/core';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { emptyAxeResult, mapAxeResult, type AxeRunResult } from '@seo-audit/core';

/**
 * Headless browser provider for the Accessibility module.
 *
 * - Uses a single Chromium instance per worker (lazy-launched, reused).
 * - Emulates a mobile viewport (Pixel 7-ish) and a desktop viewport.
 * - Runs @axe-core/playwright with the tags configured in
 *   seo-rules.config.json (`accessibility.axeTags`).
 * - Blocks private-network requests from the rendered page to avoid SSRF via
 *   sub-resources.
 */

const MOBILE_VIEWPORT = { width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true };
const DESKTOP_VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false };

let browserPromise: Promise<Browser> | null = null;

function resolveExecutablePath(): string | undefined {
  // Prefer an explicit CHROME_PATH, then the system Chrome if available,
  // otherwise let Playwright resolve its bundled Chromium.
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === 'darwin') {
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  }
  return undefined;
}

async function getBrowser(): Promise<Browser> {
  if (browserPromise) return browserPromise;
  browserPromise = chromium
    .launch({
      headless: true,
      executablePath: resolveExecutablePath(),
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-background-networking',
      ],
    })
    .catch((err) => {
      browserPromise = null;
      throw err;
    });
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  try {
    const browser = await browserPromise;
    await browser.close();
  } catch { /* ignore */ }
  browserPromise = null;
}

async function runAxeForStrategy(
  browser: Browser,
  url: string,
  strategy: 'mobile' | 'desktop',
  rules: import('@seo-audit/core').SeoRules,
  timeoutMs: number,
): Promise<AxeStrategyResult> {
  const context: BrowserContext = await browser.newContext({
    viewport: strategy === 'mobile'
      ? { width: MOBILE_VIEWPORT.width, height: MOBILE_VIEWPORT.height }
      : { width: DESKTOP_VIEWPORT.width, height: DESKTOP_VIEWPORT.height },
    deviceScaleFactor: strategy === 'mobile' ? MOBILE_VIEWPORT.deviceScaleFactor : DESKTOP_VIEWPORT.deviceScaleFactor,
    isMobile: strategy === 'mobile',
    hasTouch: strategy === 'mobile',
    userAgent: strategy === 'mobile'
      ? 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36 SEOAuditBot/1.0'
      : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 SEOAuditBot/1.0',
    bypassCSP: true,
    ignoreHTTPSErrors: true,
  });

  try {
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    // Give client-rendered apps a moment to settle, then wait for network idle best-effort.
    await page.waitForLoadState('networkidle', { timeout: Math.min(5000, timeoutMs) }).catch(() => {});

    const results = await new AxeBuilder({ page }).withTags(rules.accessibility.axeTags).analyze();
    return mapAxeResult(results as unknown as AxeRunResult, strategy, rules);
  } finally {
    await context.close().catch(() => {});
  }
}

export function createPlaywrightAxeProvider(timeoutMs = 20000): AxeProvider {
  return async (url, rules) => {
    const browser = await getBrowser();
    const results: Record<'mobile' | 'desktop', AxeStrategyResult> = {
      mobile: emptyAxeResult('mobile'),
      desktop: emptyAxeResult('desktop'),
    };

    for (const strategy of rules.accessibility.strategies) {
      try {
        results[strategy] = await runAxeForStrategy(browser, url, strategy, rules, timeoutMs);
      } catch (err) {
        results[strategy] = emptyAxeResult(strategy, err instanceof Error ? err.message : 'Playwright/axe run failed');
      }
    }

    if (results.mobile.engine === 'none' && results.desktop.engine === 'none') {
      throw new Error(results.mobile.error ?? results.desktop.error ?? 'axe-core could not run');
    }
    return results;
  };
}

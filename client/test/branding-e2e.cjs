// Real production UI/assets with isolated API/session transport fixtures.
// No live provider, database, email, SMS, payment or customer account is used.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;
const { installSession } = require('./helpers/auth-fixture.cjs');

const base = process.env.ATHLIX_E2E_BASE_URL || 'http://127.0.0.1:3100';
const origin = new URL(base).origin;
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname)) throw Error('Use an isolated loopback app');
const staticTransport = process.env.ATHLIX_BRANDING_STATIC === '1';
const output = process.env.ATHLIX_BRANDING_ARTIFACT_DIR
  ? path.resolve(process.env.ATHLIX_BRANDING_ARTIFACT_DIR)
  : path.resolve(__dirname, '../../../.task-tools/branding-after');
const widths = [320, 375, 390, 768, 1024, 1440, 1920, 3840];
const userId = '507f1f77bcf86cd799439011';
const academyId = '507f1f77bcf86cd799439012';
const today = new Date().toISOString().slice(0, 10);
const roles = ['athlete', 'coach', 'academy_owner', 'tournament_organizer', 'admin'];
const officialSvg = '/branding/brand-logo.svg';
const sourceHashes = {
  [officialSvg]: '0a1fd336940ed8855f5f07e1c2391eea1a7f9c6de29b0c0969252cb4757a71c5',
  '/branding/favicon.ico': '413d0a99e704392808ccfbbcc2cc6d11f231dcf187f497ab570b16952497ccbf',
  '/favicon.ico': '413d0a99e704392808ccfbbcc2cc6d11f231dcf187f497ab570b16952497ccbf',
};

// Keep the route inventory explicit: public, authenticated, standalone auth,
// the legacy redirect and the one dynamic academy operations layout.
const routes = [
  { pathname: '/' }, { pathname: '/about' }, { pathname: '/blog' },
  { pathname: '/bookings', role: 'athlete' }, { pathname: '/coach-settings', role: 'coach' },
  { pathname: '/coaches', role: 'athlete' }, { pathname: '/contact' }, { pathname: '/features' },
  { pathname: '/kata', role: 'athlete' }, { pathname: '/organizer', role: 'tournament_organizer' },
  { pathname: '/pricing' }, { pathname: '/tournaments', role: 'tournament_organizer' },
  { pathname: '/academies', role: 'academy_owner' }, { pathname: '/clients', role: 'coach' },
  { pathname: '/dashboard', role: 'athlete' }, { pathname: '/feed', role: 'athlete' },
  { pathname: '/moderation', role: 'admin' }, { pathname: '/notifications', role: 'athlete' },
  { pathname: '/profile', role: 'athlete' }, { pathname: '/settings', role: 'athlete' },
  { pathname: '/training', role: 'athlete' }, { pathname: '/privacy' }, { pathname: '/terms' },
  { pathname: '/login', auth: true }, { pathname: '/signup', auth: true },
  { pathname: '/forgot-password', auth: true }, { pathname: '/reset-password', auth: true },
  { pathname: '/login/phone', auth: true },
  { pathname: `/academies/${academyId}/manage`, role: 'academy_owner', dynamic: true },
  { pathname: '/gyms', role: 'academy_owner', redirect: '/academies' },
];
assert.equal(routes.length, 30);
const screenshotRoutes = new Set(['/', '/login', '/signup', '/forgot-password', '/reset-password', '/login/phone', '/dashboard', '/clients', '/academies', '/organizer', '/moderation']);
const errors = [], brokenAssets = [], prohibitedRequests = [], unexpectedApis = [], skipped = [], results = [];
let browser;
let viewportChecks = 0;
let screenshotCount = 0;

function json(route, value, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
}

async function session(theme, role) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
  // This guard runs after the compiled transport when used locally. API fixtures
  // installed below take precedence; all remaining requests stay on this app.
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.fallback();
    prohibitedRequests.push(url.origin + url.pathname);
    return route.abort();
  });
  const user = role ? { id: userId, name: 'Fixture Member', email: 'branding@example.test', role } : null;
  const pageShape = { success: true, page: 1, hasMore: false };
  await context.route('**/api/**', route => {
    const request = route.request(), url = new URL(request.url()), endpoint = url.pathname;
    if (request.method() !== 'GET') {
      unexpectedApis.push(request.method() + ' ' + endpoint);
      return json(route, { success: false, message: 'Branding acceptance does not mutate records' }, 405);
    }
    if (endpoint.startsWith('/api/profiles/')) return json(route, { success: true,
      user: { _id: userId, name: 'Fixture Member', role: role || 'athlete' },
      profile: { bio: 'Synthetic visual acceptance record', discipline: 'Karate', beltRank: 'White', achievements: [], location: 'Fixture city', profileImage: '' },
      coachProfile: { pricingPerHour: 0, currency: 'INR', availabilityTimezone: 'UTC', availability: [], active: false, autoConfirm: false, experienceYears: 0, certifications: [] },
    });
    if (endpoint === '/api/bookings/coaches') return json(route, { ...pageShape, coaches: [] });
    if (endpoint === '/api/bookings') return json(route, { ...pageShape, bookings: [] });
    if (endpoint === '/api/tournaments') return json(route, { ...pageShape, tournaments: [] });
    if (endpoint === '/api/academies/analytics') return json(route, { success: true, analytics: {
      scope: 'account', totalAcademies: 0, totalTournaments: 0, registrationsShown: 0, limit: 24, paymentsAvailable: false, tournaments: [],
    } });
    if (endpoint === '/api/academies') return json(route, { ...pageShape, academies: [] });
    if (endpoint === `/api/academies/${academyId}/operations`) return json(route, { success: true,
      academy: { _id: academyId, ownerId: userId, name: 'Fixture Academy', address: 'Synthetic fixture address', disciplines: ['Karate'],
        description: 'Synthetic visual acceptance record', schedule: '', location: { type: 'Point', coordinates: [0, 0] }, isPublished: true, archivedAt: null, version: 0 },
      summary: { totalMembers: 0, activeMembers: 0, inactiveMembers: 0, date: today, attendance: { present: 0, absent: 0, excused: 0 } },
    });
    if (endpoint === `/api/academies/${academyId}/members`) return json(route, { ...pageShape, members: [] });
    if (endpoint === `/api/academies/${academyId}/attendance`) return json(route, { ...pageShape, records: [], date: today });
    if (endpoint === '/api/coach-clients') return json(route, { ...pageShape, clients: [] });
    if (endpoint === '/api/posts/moderation/reports') return json(route, { ...pageShape, reports: [] });
    if (endpoint === '/api/posts') return json(route, { ...pageShape, posts: [] });
    if (endpoint === '/api/notifications') return json(route, { ...pageShape, notifications: [], unreadCount: 0 });
    if (endpoint === '/api/training/entries') return json(route, { ...pageShape, entries: [] });
    if (endpoint === '/api/training/plans') return json(route, { ...pageShape, plans: [] });
    unexpectedApis.push(request.method() + ' ' + endpoint);
    return json(route, { success: false, message: 'Unrecognized branding fixture endpoint' }, 404);
  });
  await installSession(context, user, 'branding-visual-fixture-token');
  await context.route('**/socket.io/**', route => route.abort());
  await context.routeWebSocket('**/socket.io/**', socket => socket.close());
  await context.addInitScript(theme => localStorage.setItem('athlix-theme-storage', JSON.stringify({ state: { theme }, version: 0 })), theme);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push({ theme, role, message: error.message }));
  page.on('console', item => {
    if (item.type() === 'error' && /hydration|server rendered|didn't match/i.test(item.text())) errors.push({ theme, role, message: item.text() });
  });
  page.on('request', request => {
    const url = new URL(request.url());
    const asset = url.pathname === '/_next/image' ? url.searchParams.get('url') || '' : url.pathname;
    if (/brand-logo-4k|(?:^|\/)logo\.png(?:[?\s]|$)/i.test(asset)) prohibitedRequests.push(request.url());
  });
  page.on('response', response => {
    if (response.status() >= 400 && ['image', 'font', 'stylesheet', 'script'].includes(response.request().resourceType())) {
      brokenAssets.push({ url: response.url(), status: response.status(), page: page.url() });
    }
  });
  page.on('requestfailed', request => {
    const failure = request.failure()?.errorText || 'Unknown transport failure';
    if (['image', 'font', 'stylesheet', 'script'].includes(request.resourceType()) && !failure.includes('net::ERR_ABORTED')) {
      brokenAssets.push({ url: request.url(), failure, page: page.url() });
    }
  });
  return { context, page };
}

async function verifyLogos(page, label) {
  // Footer symbols are intentionally lazy. Exercise normal scrolling rather
  // than treating an image below the viewport as a failed network request.
  const originalScroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
  for (const image of await page.locator('[data-brand-logo]:visible img').all()) {
    if (!await image.evaluate(node => node.complete && node.naturalWidth > 0)) {
      await image.scrollIntoViewIfNeeded();
      await page.waitForFunction(node => node.complete && node.naturalWidth > 0, await image.elementHandle(), { timeout: 10000 });
    }
  }
  await page.evaluate(position => scrollTo(position.x, position.y), originalScroll);
  const logos = await page.locator('[data-brand-logo]:visible').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    const image = node.querySelector('img'), symbol = image?.getBoundingClientRect(), imageStyle = image && getComputedStyle(image);
    const name = node.querySelector('span');
    return { tag: node.tagName, variant: node.getAttribute('data-brand-logo'), label: node.getAttribute('aria-label'),
      href: node.getAttribute('href'), image: image && { src: new URL(image.currentSrc || image.src).pathname, complete: image.complete,
        naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, width: symbol.width, height: symbol.height,
        intrinsicWidth: image.getAttribute('width'), intrinsicHeight: image.getAttribute('height'),
        objectFit: imageStyle.objectFit, filter: imageStyle.filter, transform: imageStyle.transform, ariaHidden: image.getAttribute('aria-hidden'), alt: image.alt },
      wordmark: name?.textContent, width: box.width, height: box.height, left: box.left, right: box.right,
      color: style.color, nestedTargets: node.querySelectorAll('a,button,[tabindex]').length,
    };
  }));
  assert.ok(logos.length > 0, `Official logo must be visible at ${label}`);
  for (const logo of logos) {
    assert.ok(logo.label?.includes('ATHLIX'), `Meaningful brand label at ${label}`);
    assert.equal(logo.nestedTargets, 0, `Single interactive target per logo at ${label}`);
    assert.ok(logo.left >= -1 && logo.right <= await page.evaluate(() => innerWidth) + 1, `Logo remains inside viewport at ${label}`);
    if (logo.tag === 'A') { assert.equal(logo.href, '/'); assert.match(logo.label, /home$/); }
    if (logo.variant !== 'wordmark') {
      assert.equal(logo.image.src, officialSvg, `Unmodified local SVG is the primary interface asset at ${label}`);
      assert.ok(logo.image.complete && logo.image.naturalWidth > 0, `Logo image loaded at ${label}`);
      assert.equal(logo.image.naturalWidth, logo.image.naturalHeight);
      assert.ok(Number(logo.image.intrinsicWidth) > 0 && logo.image.intrinsicWidth === logo.image.intrinsicHeight,
        `Intrinsic square dimensions reserve space before image load at ${label}`);
      assert.ok(Math.abs(logo.image.width - logo.image.height) < 0.1, `Square aspect ratio at ${label}`);
      assert.equal(logo.image.objectFit, 'contain');
      assert.equal(logo.image.filter, 'none', `Official colors are not filtered at ${label}`);
      assert.equal(logo.image.transform, 'none', `Official mark is not rotated or distorted at ${label}`);
      assert.equal(logo.image.ariaHidden, 'true');
      assert.equal(logo.image.alt, '', `One accessible name avoids duplicated logo announcement at ${label}`);
    }
    if (logo.variant !== 'icon') assert.equal(logo.wordmark, 'ATHLIX');
  }
  assert.equal(await page.locator('a a, a button, a [role="button"], button a').count(), 0, `No nested interactive branding or links at ${label}`);
  return logos;
}

async function focusAndDrawer(page, theme) {
  await page.setViewportSize({ width: 375, height: 1000 });
  const home = page.getByRole('navigation', { name: 'Main navigation', exact: true }).getByRole('link', { name: 'ATHLIX home', exact: true });
  await home.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  const focus = await home.evaluate(node => { const style = getComputedStyle(node); return {
    active: node === document.activeElement, visible: node.matches(':focus-visible'), outline: style.outlineStyle,
    width: parseFloat(style.outlineWidth), color: style.outlineColor,
  }; });
  assert.ok(focus.active && focus.visible && focus.outline !== 'none' && focus.width >= 2, 'Home brand has a visible keyboard focus indicator');
  const opener = page.getByRole('button', { name: 'Open menu', exact: true });
  await opener.click();
  const drawer = page.getByRole('dialog', { name: 'Navigation menu' }); await drawer.waitFor();
  await verifyLogos(page, `drawer ${theme}`);
  assert.equal(await drawer.locator('[data-brand-logo]:visible').count(), 1, 'One clear brand identity in the mobile drawer');
  assert.ok(await drawer.getByRole('button', { name: 'Close menu', exact: true }).evaluate(node => node === document.activeElement));
  await page.keyboard.press('Shift+Tab');
  assert.ok(await drawer.locator('a').last().evaluate(node => node === document.activeElement), 'Drawer traps backward keyboard traversal');
  await page.screenshot({ path: path.join(output, `drawer-${theme}-375.png`) }); screenshotCount++;
  await page.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' });
  assert.ok(await opener.evaluate(node => node === document.activeElement), 'Drawer returns focus to its opener');
}

async function metadataAssets(page) {
  const metadata = await page.evaluate(() => ({
    name: document.querySelector('meta[name="application-name"]')?.content,
    icons: [...document.querySelectorAll('link[rel*="icon"]')].map(link => ({ rel: link.rel, href: link.getAttribute('href'), sizes: link.getAttribute('sizes') })),
    og: document.querySelector('meta[property="og:image"]')?.content,
    ogWidth: document.querySelector('meta[property="og:image:width"]')?.content,
    ogHeight: document.querySelector('meta[property="og:image:height"]')?.content,
    twitter: document.querySelector('meta[name="twitter:card"]')?.content,
    twitterImage: document.querySelector('meta[name="twitter:image"]')?.content,
  }));
  assert.equal(metadata.name, 'ATHLIX');
  assert.ok(metadata.icons.some(icon => icon.rel === 'icon' && icon.href === officialSvg && icon.sizes === 'any'));
  assert.ok(metadata.icons.some(icon => icon.rel === 'apple-touch-icon' && icon.href === '/branding/apple-touch-icon.png' && icon.sizes === '180x180'));
  assert.ok(metadata.icons.some(icon => icon.rel === 'shortcut icon' && icon.href === '/branding/favicon.ico'));
  assert.equal(new URL(metadata.og).pathname, '/branding/og-image.png');
  assert.equal(metadata.ogWidth, '1200'); assert.equal(metadata.ogHeight, '630');
  assert.equal(metadata.twitter, 'summary_large_image'); assert.equal(metadata.twitterImage, metadata.og);
  const assets = [...Object.keys(sourceHashes), '/branding/apple-touch-icon.png', '/branding/og-image.png'];
  const responses = await page.evaluate(async assets => Promise.all(assets.map(async asset => {
    try {
      // Chromium reserves bare favicon.ico URLs for its favicon loader, which
      // bypasses Playwright interception. The query keeps the exact asset path
      // while making this explicit byte verification a normal fetch request.
      const response = await fetch(asset.endsWith('.ico') ? asset + '?athlix-asset-check=1' : asset);
      return { asset, status: response.status, type: response.headers.get('content-type'),
        bytes: Array.from(new Uint8Array(await response.arrayBuffer())) };
    } catch (error) { return { asset, error: String(error) }; }
  })), assets);
  for (const response of responses) {
    assert.equal(response.error, undefined, `Brand metadata asset ${response.asset}: ${response.error || ''}`);
    assert.equal(response.status, 200, `Brand metadata asset ${response.asset} loads`);
    const bytes = Buffer.from(response.bytes);
    if (sourceHashes[response.asset]) assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), sourceHashes[response.asset], `Exact supplied asset bytes at ${response.asset}`);
    if (response.asset.endsWith('.png')) {
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      const dimensions = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
      assert.deepEqual(dimensions, response.asset.includes('apple') ? [180, 180] : [1200, 630]);
    }
  }
  console.log('PASS exact official SVG/ICO, Apple icon, application name and Open Graph/Twitter assets');
}

async function checkRoute(page, specification, theme, extra = false) {
  const response = await page.goto(base + specification.pathname, { waitUntil: 'networkidle', timeout: 60000 });
  assert.equal(response.status(), specification.notFound ? 404 : 200, `Expected route status at ${specification.pathname}`);
  if (specification.redirect) assert.equal(new URL(page.url()).pathname, specification.redirect);
  await page.waitForFunction(theme => document.documentElement.style.colorScheme === theme, theme);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.getByRole('main').count(), 1, `One main landmark at ${specification.pathname}`);
  if (specification.role) {
    await page.getByRole('link', { name: /Console/, exact: false }).first().waitFor({ state: 'attached' });
    const alerts = (await page.getByRole('alert').allTextContents()).map(text => text.trim()).filter(Boolean);
    assert.deepEqual(alerts, [], `Fixture-backed layout loaded without data errors at ${specification.pathname} (${specification.role})`);
  }
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(40);
    const label = `${specification.pathname} ${specification.role || 'anonymous'} ${theme} ${width}`;
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `No horizontal overflow at ${label}`);
    const logos = await verifyLogos(page, label);
    if (!specification.auth) {
      const navLogo = page.getByRole('navigation', { name: 'Main navigation', exact: true }).locator('[data-brand-logo] img');
      const size = await navLogo.boundingBox();
      assert.equal(size.width, width < 1024 ? 32 : 40, `Responsive navbar symbol at ${label}`);
      assert.equal(await page.locator('footer [data-brand-logo]').count(), 1, `One footer identity at ${label}`);
    } else {
      assert.equal(logos.length, 1, `Auth page shows only one responsive identity at ${label}`);
      assert.equal(logos[0].image.width, 64, `Auth symbol uses the requested 64px size at ${label}`);
    }
    viewportChecks++;
    if (!extra && screenshotRoutes.has(specification.pathname) && [375, 1440].includes(width)) {
      const name = specification.pathname === '/' ? 'home' : specification.pathname.slice(1).replaceAll('/', '-');
      await page.screenshot({ path: path.join(output, `${name}-${theme}-${width}.png`) }); screenshotCount++;
      if (specification.pathname === '/') {
        await page.locator('footer').screenshot({ path: path.join(output, `footer-${theme}-${width}.png`) }); screenshotCount++;
      }
    }
  }
  if (!extra && ['/', '/login', '/dashboard', '/moderation'].includes(specification.pathname)) {
    const accessibility = await new AxeBuilder({ page }).include('[data-brand-logo]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    assert.deepEqual(accessibility.violations.map(rule => ({ id: rule.id, nodes: rule.nodes.map(node => node.target) })), [], `Logo accessibility at ${specification.pathname} ${theme}`);
  }
  results.push({ path: specification.pathname, role: specification.role || 'anonymous', theme, viewportChecks: widths.length });
  console.log('PASS official brand layout, proportions, accessible name and eight responsive widths', theme, specification.pathname, specification.role || 'anonymous');
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  for (const theme of ['dark', 'light']) {
    const sessions = new Map();
    try {
      for (const specification of routes) {
        if (staticTransport && (specification.dynamic || specification.redirect)) {
          skipped.push({ path: specification.pathname, theme, reason: specification.dynamic
            ? 'Listener-free compiled transport cannot execute dynamic SSR; covered by the real Next CI server'
            : 'Playwright interception does not reroute HTTP redirect targets; covered by the real Next CI server' });
          continue;
        }
        const key = specification.role || 'anonymous';
        if (!sessions.has(key)) sessions.set(key, await session(theme, specification.role));
        const { page } = sessions.get(key);
        await checkRoute(page, specification, theme);
        if (specification.pathname === '/') { await metadataAssets(page); await focusAndDrawer(page, theme); }
      }
      for (const role of roles.filter(role => role !== 'athlete')) {
        const { page } = sessions.get(role);
        await checkRoute(page, { pathname: '/dashboard', role }, theme, true);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.screenshot({ path: path.join(output, `dashboard-${role}-${theme}-1440.png`) }); screenshotCount++;
      }
      const { page } = sessions.get('anonymous');
      await checkRoute(page, { pathname: '/branding-missing-page-fixture', notFound: true }, theme, true);
      await page.setViewportSize({ width: 375, height: 1000 });
      await page.screenshot({ path: path.join(output, `not-found-${theme}-375.png`) }); screenshotCount++;
      await page.goto(base + '/login', { waitUntil: 'networkidle' });
      await page.locator('a[data-brand-logo]:visible').first().focus();
      await page.keyboard.press('Enter'); await page.waitForURL(origin + '/');
      await page.getByRole('heading', { level: 1, name: /More time on the mat/ }).waitFor();
    } finally { for (const { context } of sessions.values()) await context.close(); }
  }
  assert.deepEqual(errors, [], 'No page exceptions or hydration failures');
  assert.deepEqual(brokenAssets, [], 'No failed image/font/style/script requests');
  assert.deepEqual(prohibitedRequests, [], 'No 4K interface asset, legacy logo or external request');
  assert.deepEqual(unexpectedApis, [], 'Only recognized read-only API fixtures and session bootstraps run');
  await fs.writeFile(path.join(output, 'results.json'), JSON.stringify({ transport: staticTransport ? 'listener-free compiled files' : 'real Next HTTP server',
    inventory: routes.map(route => route.pathname), widths, themes: ['dark', 'light'], roles, pageCases: results.length, viewportChecks,
    screenshotCount, skipped, results, brokenAssets, prohibitedRequests, unexpectedApis, errors }, null, 2) + '\n');
  console.log('PASS branding acceptance', { pageCases: results.length, viewportChecks, screenshotCount, skipped: skipped.length, output });
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { if (browser) await browser.close(); });

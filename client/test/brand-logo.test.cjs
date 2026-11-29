const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

function load(relative, replacements = {}) {
  const filename = path.resolve(__dirname, relative);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, fileName: filename,
  }).outputText;
  const dependencyRequire = createRequire(filename);
  const context = vm.createContext({ exports: {}, require: name => replacements[name] || dependencyRequire(name) });
  new vm.Script(source, { filename }).runInContext(context);
  return context.exports;
}

// Exercise the actual component and class merger. Only Next's link adapter is
// reduced to a DOM tag; branding/visibility/accessibility decisions stay real.
const utils = load('../src/lib/utils.ts');
const BrandLogo = load('../src/components/shared/BrandLogo.tsx', {
  '../../lib/utils': utils,
  'next/link': ({ children, ...props }) => React.createElement('a', props, children),
}).default;
const render = props => renderToStaticMarkup(React.createElement(BrandLogo, props));

test('the full mark has one accessible group name and a decorative unmodified SVG', () => {
  const html = render({});
  assert.match(html, /role="img" aria-label="ATHLIX"/);
  assert.equal((html.match(/<img /g) || []).length, 1);
  assert.match(html, /src="\/branding\/brand-logo\.svg"/);
  assert.match(html, /alt="" aria-hidden="true"/);
  assert.match(html, />ATHLIX<\/span>/);
  assert.equal((html.match(/<a /g) || []).length, 0);
});

test('optional home navigation is one named, focusable link for every variant', () => {
  for (const variant of ['icon', 'wordmark', 'full']) {
    const html = render({ variant, homeLink: true });
    assert.equal((html.match(/<a /g) || []).length, 1);
    assert.match(html, /href="\/" aria-label="ATHLIX home"/);
    assert.match(html, /focus-visible:outline/);
    assert.equal((html.match(/role="img"/g) || []).length, 0);
  }
});

test('wordmark and icon variants do not duplicate visible names or symbols', () => {
  const icon = render({ variant: 'icon', alt: 'ATHLIX official symbol' });
  assert.match(icon, /aria-label="ATHLIX official symbol"/);
  assert.equal((icon.match(/<img /g) || []).length, 1);
  assert.ok(!icon.includes('>ATHLIX</span>'));
  const wordmark = render({ variant: 'wordmark' });
  assert.ok(!wordmark.includes('<img '));
  assert.match(wordmark, />ATHLIX<\/span>/);
});

test('name visibility overrides never produce an empty mark', () => {
  for (const variant of ['icon', 'wordmark', 'full']) {
    const html = render({ variant, showName: false });
    assert.match(html, /data-brand-logo="icon"/);
    assert.match(html, /<img /);
    assert.ok(!html.includes('>ATHLIX</span>'));
  }
  assert.match(render({ variant: 'icon', showName: true }), /data-brand-logo="full"/);
});

test('size presets reserve equal intrinsic width and height', () => {
  for (const [size, pixels] of Object.entries({ xs: 24, sm: 32, md: 40, lg: 64, xl: 88 })) {
    const html = render({ size });
    assert.match(html, new RegExp(`width="${pixels}" height="${pixels}"`));
    assert.match(html, /object-contain/);
  }
});

test('theme and responsive classes change surrounding text and sizing, never the logo asset', () => {
  for (const theme of ['auto', 'light', 'dark']) {
    const html = render({ theme, className: '[--brand-icon-size:2rem] lg:[--brand-icon-size:2.5rem]' });
    const classes = /class="([^"]+)"/.exec(html)[1].split(' ');
    assert.ok(classes.includes('[--brand-icon-size:2rem]'));
    assert.ok(!classes.includes('[--brand-icon-size:2.5rem]'));
    assert.ok(classes.includes('lg:[--brand-icon-size:2.5rem]'));
    assert.match(html, /src="\/branding\/brand-logo\.svg"/);
    assert.ok(!/invert|hue-rotate|drop-shadow/.test(html));
  }
});

test('decorative logos are hidden while home links always retain an accessible name', () => {
  const decorative = render({ alt: '' });
  assert.match(decorative, /<span aria-hidden="true" class="[^"]*" data-brand-logo="full"/);
  assert.ok(!decorative.includes('aria-label='));
  assert.match(render({ alt: '', homeLink: true }), /aria-label="ATHLIX home"/);
});

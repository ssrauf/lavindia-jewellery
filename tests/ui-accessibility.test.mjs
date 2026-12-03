import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'src/client/styles.css'), 'utf8');
const ts = readFileSync(join(root, 'src/client/main.ts'), 'utf8');

test('storefront keeps compact interactive controls at or above 44px', () => {
  const rule = (selector) => new RegExp(`${selector.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}[^\\{]*\\{[^}]*\\b(?:min-)?(?:width|height):\\s*(?:44px|54px|56px|60px)`);
  for (const selector of ['.btn-sm', '.hero-dots button', '.wish', '.copy', '.qty-sm button', '.line-x', '.chip-x']) {
    assert.match(css, rule(selector), selector);
  }
  assert.match(css, /\.f-opt span, \.v-opts span, \.seg span\s*\{[^}]*min-height:\s*44px/);
});

test('contrast and focus contracts remain explicit', () => {
  assert.match(css, /--mute:\s*#76566D/);
  assert.match(css, /\.logo-sub\s*\{[^}]*color:\s*#8C651E/);
  assert.match(css, /\.badge-bestseller, \.badge-trending\s*\{[^}]*background:\s*#8C651E/);
  assert.match(css, /:focus-visible[^{}]*\{[^}]*outline:\s*3px solid var\(--rose\)/);
});

test('mobile cart uses a bottom sheet and native image interactions are preserved', () => {
  assert.match(css, /@media \(max-width: 899px\)[\s\S]*\.drawer-right \{[\s\S]*bottom:\s*0[\s\S]*border-radius:\s*24px 24px 0 0/);
  assert.match(css, /\.drawer-right::before[\s\S]*width:\s*44px/);
  assert.doesNotMatch(ts, /addEventListener\(['"](?:contextmenu|dragstart)['"]/);
  assert.match(css, /img \{[^}]*-webkit-user-drag:\s*auto;[^}]*user-select:\s*auto;/);
});

test('panel keyboard and reduced-motion contracts are present', () => {
  assert.match(ts, /const focusable =/);
  assert.match(ts, /ev\.key !== 'Tab'/);
  assert.match(ts, /if \(lastFocus\?\.isConnected\) lastFocus\.focus\(\)/);
  assert.match(ts, /behavior: reduced \? 'auto' : 'smooth'/);
  assert.match(ts, /if \(!reduced\) navigator\.vibrate/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

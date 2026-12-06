/**
 * Onboarding and form copy tests: Setup example-passphrase feedback and
 * account Name validation copy.
 */

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeBrowser } from './helpers/fake-browser.js';
import { installFakeDom } from './helpers/fake-dom.js';

installFakeBrowser();
const dom = installFakeDom();

const realSetTimeout = globalThis.setTimeout;
for (const name of ['setInterval', 'setTimeout']) {
    const real = globalThis[name];
    globalThis[name] = (...args) => real(...args).unref();
}
const settle = () => new Promise((resolve) => realSetTimeout(resolve, 50));

const shown = (id) => dom.element(id).style.display !== 'none';

before(async () => {
    await browser.storage.local.set({ redd2fa_eula: { acceptedRevision: 1 }, redd2fa_biometric_dont_ask: true });
    await import('../src/popup.js');
    await dom.fireDocument('DOMContentLoaded');
    assert.ok(shown('setup-screen'), 'starts on setup screen');
});

test('typing an example passphrase shows a warning meter and inline explanation, not a green strong bar', async () => {
    dom.element('setup-passphrase').value = 'correct-horse-battery-staple';
    await dom.element('setup-passphrase').fire('input');

    const fill = dom.element('setup-strength-fill');
    assert.equal(fill.classList.contains('is-strong'), false, 'must not show green strong bar');
    assert.equal(fill.classList.contains('is-weak'), true, 'shows warning bar');
    assert.ok(shown('setup-error'), 'inline explanation is shown');
    assert.match(dom.element('setup-error').textContent, /example/i);
    assert.equal(dom.element('setup-btn').disabled, true);
});

test('empty Name error in Add Account modal matches the Name field label', async () => {
    const pw = 'plum-orbit-candle-seventeen';
    dom.element('setup-passphrase').value = pw;
    dom.element('setup-passphrase-confirm').value = pw;
    await dom.element('setup-passphrase').fire('input');
    await dom.element('setup-btn').fire('click');
    await settle();

    await dom.element('add-account-btn').fire('click');
    dom.element('manual-label').value = '';
    dom.element('manual-secret').value = 'JBSWY3DPEHPK3PXP';
    await dom.element('modal-save-btn').fire('click');

    assert.equal(dom.element('modal-error').textContent, 'Name is required.');
});

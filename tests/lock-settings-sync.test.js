/**
 * Lock/unlock and Settings UI state synchronisation tests.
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

const otherWindow = await import('../src/storage.js?window=other');

const PASSPHRASE = 'plum-orbit-candle-seventeen';
const shown = (id) => dom.element(id).style.display !== 'none';

before(async () => {
    const key = await otherWindow.setupPassphrase(PASSPHRASE);
    await otherWindow.saveAccounts([], key);
    await browser.storage.local.set({ redd2fa_eula: { acceptedRevision: 1 }, redd2fa_biometric_dont_ask: true });

    await import('../src/popup.js');
    await dom.fireDocument('DOMContentLoaded');
});

test('lock screen subtitle matches whether Touch ID is set up', async () => {
    assert.equal(
        dom.element('lock-hero-subtitle').textContent,
        'Enter your master passphrase to unlock your accounts.'
    );

    // With biometric data stored, lock screen offers Touch ID in the subtitle too
    await browser.storage.local.set({
        redd2fa_biometric: { credentialId: 'cred', wrappedPassphrase: 'x', iv: 'x', salt: 'x' },
    });
    dom.element('unlock-passphrase').value = PASSPHRASE;
    await dom.element('unlock-btn').fire('click');
    await settle();
    await dom.element('lock-btn').fire('click');
    await settle();

    assert.equal(
        dom.element('lock-hero-subtitle').textContent,
        'Unlock your accounts with Touch ID or your passphrase.'
    );
    await browser.storage.local.remove('redd2fa_biometric');
});

test('hide-locking while Settings and Guide validation are open closes and clears both', async () => {
    dom.element('unlock-passphrase').value = PASSPHRASE;
    await dom.element('unlock-btn').fire('click');
    await settle();

    // Open Settings and show stale guide validation/error
    await dom.element('settings-btn').fire('click');
    assert.ok(shown('settings-dropdown'));
    dom.element('guide-secret-validation').style.display = 'block';
    dom.element('guide-add-error').style.display = 'block';

    // Hide-lock the panel
    dom.setPanelHidden(true);
    assert.ok(shown('lock-screen'));
    assert.equal(shown('settings-dropdown'), false, 'Settings panel is closed on hide-lock');
    assert.equal(shown('guide-secret-validation'), false, 'Guide secret validation is hidden on lock');
    assert.equal(shown('guide-add-error'), false, 'Guide add error is hidden on lock');

    dom.setPanelHidden(false);
});

test('Settings backup badge stays in sync when accounts are added', async () => {
    dom.element('unlock-passphrase').value = PASSPHRASE;
    await dom.element('unlock-btn').fire('click');
    await settle();

    // Empty vault: no backup badge
    await dom.element('settings-btn').fire('click');
    await settle();
    assert.equal(shown('backup-badge'), false);

    // Add an account: both top-bar and Settings backup badges appear
    await dom.element('add-account-btn').fire('click');
    dom.element('manual-label').value = 'GitHub';
    dom.element('manual-secret').value = 'JBSWY3DPEHPK3PXP';
    await dom.element('modal-save-btn').fire('click');
    await settle();

    assert.ok(shown('backup-badge-topbar'), 'top bar backup badge shown');
    assert.ok(shown('backup-badge'), 'Settings backup badge stays in sync');
});

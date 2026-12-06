/**
 * Dialog keyboard (Enter / Escape), backdrop dismissal, and field cleanup tests.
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

    dom.element('unlock-passphrase').value = PASSPHRASE;
    await dom.element('unlock-btn').fire('click');
    await settle();
});

test('pressing Enter in Add Account modal saves the account', async () => {
    await dom.element('add-account-btn').fire('click');
    assert.ok(shown('account-modal-overlay'));

    dom.element('manual-label').value = 'GitHub';
    dom.element('manual-secret').value = 'JBSWY3DPEHPK3PXP';
    await dom.element('manual-secret').fire('keydown', { key: 'Enter' });
    await settle();

    assert.equal(shown('account-modal-overlay'), false);
    assert.equal(dom.element('toast').textContent, 'Account added');
});

test('Change Passphrase modal submits on Enter, closes on backdrop click, and clears fields', async () => {
    await dom.element('change-passphrase-btn').fire('click');
    assert.ok(shown('change-passphrase-overlay'));

    dom.element('current-passphrase').value = '';
    await dom.element('new-passphrase-confirm').fire('keydown', { key: 'Enter' });
    assert.ok(shown('change-passphrase-error'));

    dom.element('current-passphrase').value = 'secret-a';
    dom.element('new-passphrase').value = 'secret-b';
    dom.element('new-passphrase-confirm').value = 'secret-b';
    const overlay = dom.element('change-passphrase-overlay');
    await overlay.fire('mousedown', { target: overlay });
    await overlay.fire('mouseup', { target: overlay });
    await overlay.fire('click', { target: overlay });

    assert.equal(shown('change-passphrase-overlay'), false);
    assert.equal(dom.element('current-passphrase').value, '');
    assert.equal(dom.element('new-passphrase').value, '');
    assert.equal(dom.element('new-passphrase-confirm').value, '');
    assert.equal(shown('change-passphrase-error'), false);
});

test('Export and Import modals clear secrets on close', async () => {
    await dom.element('export-btn').fire('click');
    dom.element('export-password').value = 'some-export-password';
    dom.element('export-password-confirm').value = 'some-export-password';
    await dom.element('export-cancel-btn').fire('click');
    assert.equal(shown('export-modal-overlay'), false);
    assert.equal(dom.element('export-password').value, '');
    assert.equal(dom.element('export-password-confirm').value, '');

    await dom.element('import-btn').fire('click');
    dom.element('import-password').value = 'some-import-password';
    await dom.element('import-cancel-btn').fire('click');
    assert.equal(shown('import-modal-overlay'), false);
    assert.equal(dom.element('import-password').value, '');
});

test('Delete and Restore modals close on backdrop click', async () => {
    const delOverlay = dom.element('delete-modal-overlay');
    delOverlay.style.display = 'flex';
    await delOverlay.fire('mousedown', { target: delOverlay });
    await delOverlay.fire('mouseup', { target: delOverlay });
    await delOverlay.fire('click', { target: delOverlay });
    assert.equal(shown('delete-modal-overlay'), false);

    await dom.element('restore-link-btn').fire('click');
    dom.element('restore-password').value = 'my-backup-pw';
    const restoreOverlay = dom.element('restore-modal-overlay');
    await restoreOverlay.fire('mousedown', { target: restoreOverlay });
    await restoreOverlay.fire('mouseup', { target: restoreOverlay });
    await restoreOverlay.fire('click', { target: restoreOverlay });
    assert.equal(shown('restore-modal-overlay'), false);
    assert.equal(dom.element('restore-password').value, '');
});

test('releasing a text selection over the backdrop does not close the modal', async () => {
    await dom.element('restore-link-btn').fire('click');
    dom.element('restore-password').value = 'my-backup-pw';
    const restoreOverlay = dom.element('restore-modal-overlay');
    // Press started inside the dialog (e.g. selecting text in a field)...
    await restoreOverlay.fire('mousedown', { target: dom.element('restore-password') });
    // ...and the mouse was released over the backdrop.
    await restoreOverlay.fire('mouseup', { target: restoreOverlay });
    await restoreOverlay.fire('click', { target: restoreOverlay });
    assert.ok(shown('restore-modal-overlay'));
    assert.equal(dom.element('restore-password').value, 'my-backup-pw');

    // Dragging from the backdrop into the dialog must also keep it open.
    await restoreOverlay.fire('mousedown', { target: restoreOverlay });
    await restoreOverlay.fire('mouseup', { target: dom.element('restore-password') });
    await restoreOverlay.fire('click', { target: restoreOverlay });
    assert.ok(shown('restore-modal-overlay'));
    assert.equal(dom.element('restore-password').value, 'my-backup-pw');
    await dom.element('restore-cancel-btn').fire('click');
});

test('Enter in Restore fields does not start a second restore while one is running', async () => {
    await dom.element('restore-link-btn').fire('click');
    const btn = dom.element('restore-confirm-btn');
    btn.disabled = true; // a restore is in progress
    dom.element('restore-error').textContent = '';
    await dom.element('restore-password').fire('keydown', { key: 'Enter' });
    assert.equal(dom.element('restore-error').textContent, '', 'handleRestore returned before doing anything');
    btn.disabled = false;
    await dom.element('restore-password').fire('keydown', { key: 'Enter' });
    assert.equal(dom.element('restore-error').textContent, 'Please select a backup file.');
    await dom.element('restore-cancel-btn').fire('click');
});

test('Escape closes the Settings panel when no modal is open', async () => {
    await dom.element('settings-btn').fire('click');
    assert.ok(shown('settings-dropdown'));

    await dom.fireDocument('keydown', { key: 'Escape' });
    assert.equal(shown('settings-dropdown'), false);
});

test('submitting empty passphrase in Touch ID prompt gives feedback instead of silently returning', async () => {
    dom.element('biometric-setup-passphrase').value = '';
    dom.element('toast').textContent = '';
    await dom.element('biometric-enable-btn').fire('click');
    assert.equal(dom.element('toast').textContent, 'Please enter your passphrase.');
});

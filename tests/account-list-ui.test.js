/**
 * Account list display and search rendering tests against src/popup.js.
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
const ISSUERLESS = {
    id: 'acc-1',
    issuer: '',
    accountName: 'alice@example.com',
    secret: 'JBSWY3DPEHPK3PXPJBSWY3DP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
};

before(async () => {
    const key = await otherWindow.setupPassphrase(PASSPHRASE);
    await otherWindow.saveAccounts([ISSUERLESS], key);
    await browser.storage.local.set({ redd2fa_eula: { acceptedRevision: 1 }, redd2fa_biometric_dont_ask: true });

    await import('../src/popup.js');
    await dom.fireDocument('DOMContentLoaded');

    dom.element('unlock-passphrase').value = PASSPHRASE;
    await dom.element('unlock-btn').fire('click');
    await settle();
});

test('an account with no issuer shows its accountName in the list, not Unknown', () => {
    const label = dom.element('account-list').querySelector('.account-issuer');
    assert.ok(label, 'account card was rendered');
    assert.equal(label.textContent, 'alice@example.com');
});

test('a search query with no matches shows feedback instead of an empty void', async () => {
    dom.element('search-input').value = 'zzzzz-no-match';
    await dom.element('search-input').fire('input');
    await settle();

    const empty = dom.element('account-list').querySelector('.search-empty');
    assert.ok(empty, 'search-empty message is rendered');
    assert.equal(empty.textContent, 'No matching accounts');

    // Clearing the search brings the account card back
    dom.element('search-input').value = '';
    await dom.element('search-input').fire('input');
    await settle();
    const label = dom.element('account-list').querySelector('.account-issuer');
    assert.equal(label?.textContent, 'alice@example.com');
});

/**
 * Make the pictures for the Chrome Web Store and Firefox Add-ons listings.
 *
 *   node tools/store-pictures.mjs    # writes docs/store-listing/screenshots/
 *
 * The look is that of the Focus listing (scripts/focus-store-assets.mjs there):
 * cream, a light serif, Schibsted Grotesk, a mint glow in the corner.
 *
 * The panel is the real extension, built with tools/build-zip.sh from the last
 * commit and loaded in Chromium, so a picture is never older than the code.
 * The accounts in it are made up.
 *
 * Sizes: 1280 x 800 for Chrome, twice that for Firefox, and the two promo
 * tiles of the Chrome Web Store (440 x 280 and 1400 x 560).
 *
 * This repository has no dependencies, so Playwright comes from DH Planner
 * (../digital-habits-planner). Set DH_PLANNER to the package.json of another
 * copy. Fonts: Georgia, which a Mac has, and the extension's own. Run on a Mac.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LISTING = path.join(ROOT, 'docs/store-listing');
const OUT = path.join(LISTING, 'screenshots');
const require = createRequire(process.env.DH_PLANNER ?? path.join(ROOT, '../digital-habits-planner/package.json'));
const { chromium } = require('playwright');

const INK = '#1b3d4a';
const MUTED = 'rgba(27, 61, 74, 0.8)';
const PAPER = '#f5f1ea';
const SHADOW = 'box-shadow: 0 1px 3px rgba(27,61,74,0.14), 0 22px 54px rgba(27,61,74,0.13);';

/** The newest full Chromium in Playwright's cache (the headless shell cannot load an extension). */
function chromiumPath() {
  const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  return dirs
    .map((d) => path.join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'))
    .find((exe) => fs.existsSync(exe));
}

const uri = (type, data) => `data:${type};base64,${data.toString('base64')}`;
// Oxford and Copenhagen first: the Centre's director works there. Maastricht is only its
// symbol, as the full logo has large words and looked more important than the others.
const LOGOS = [['image/png', 'logo-oxford.png'], ['image/svg+xml', 'logo-copenhagen.svg'], ['image/svg+xml', 'logo-maastricht-symbol.svg']]
  .map(([type, name]) => uri(type, fs.readFileSync(path.join(LISTING, 'logos', name))));
const MARK = uri('image/svg+xml', fs.readFileSync(path.join(ROOT, 'assets/logo/phone-free-2fa-toolbar.svg')));
const ICON = uri('image/png', fs.readFileSync(path.join(ROOT, 'src/icons/icon-128.png')));
const FONT = uri('font/woff2', fs.readFileSync(path.join(ROOT, 'src/fonts/SchibstedGrotesk-Variable-latin.woff2')));

// ---------------------------------------------------------------------------
// The panel, from the real extension
// ---------------------------------------------------------------------------

const PASSPHRASE = 'quiet-harbour-violet-ladder';
const ACCOUNTS = [
  ['Microsoft', 'JBSWY3DPEHPK3PXPJBSWY3DP'],
  ['GitHub', 'KRSXG5CTMVRXEZLUKN2XAZLS'],
  ['University VPN', 'MFRGGZDFMZTWQ2LKNNWG23TP'],
];
const PANEL = { width: 400, height: 720 }; // wide enough that no name breaks over two lines

async function panelPictures() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), '2fa-store-'));
  const zip = path.join(temp, 'extension.zip');
  const ext = path.join(temp, 'extension');
  execFileSync('bash', [path.join(ROOT, 'tools/build-zip.sh'), zip]);
  execFileSync('unzip', ['-q', zip, '-d', ext]);

  const context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
    executablePath: chromiumPath(),
    headless: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'],
    viewport: PANEL,
    deviceScaleFactor: 4,
    colorScheme: 'light',
    locale: 'en-GB',
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const url = `chrome-extension://${new URL(worker.url()).host}/popup.html`;
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    // The same moment each time, just after the codes change: a full ring.
    await page.clock.setFixedTime(new Date('2026-01-05T09:00:01Z'));
    await page.goto(url);

    await page.check('#eula-agree-checkbox');
    await page.click('#eula-continue-btn');
    await page.fill('#setup-passphrase', PASSPHRASE);
    await page.fill('#setup-passphrase-confirm', PASSPHRASE);
    await page.click('#setup-btn');
    await page.waitForTimeout(1500);
    if (await page.isVisible('#biometric-skip-btn')) await page.click('#biometric-skip-btn');
    for (const [label, secret] of ACCOUNTS) {
      await page.click('#add-account-btn');
      await page.fill('#manual-label', label);
      await page.fill('#manual-secret', secret);
      await page.click('#modal-save-btn');
      await page.waitForSelector('#manual-label', { state: 'hidden' });
    }
    // The reminder to make a backup is not what these pictures are about.
    await page.addStyleTag({ content: '#backup-badge-topbar { display: none !important; }' });
    await page.waitForTimeout(4500); // the messages at the foot go away
    const accounts = await page.screenshot();

    await page.reload();
    await page.waitForSelector('#unlock-passphrase');
    await page.waitForTimeout(500);
    const lock = await page.screenshot(); // as in Firefox: no Touch ID

    // The lock screen only looks whether Touch ID was set up.
    await page.evaluate(() => chrome.storage.local.set({ redd2fa_biometric: { credentialId: 'demo' } }));
    await page.reload();
    await page.waitForSelector('#biometric-unlock-btn', { state: 'visible' });
    await page.waitForTimeout(500);
    const lockTouchId = await page.screenshot();

    if (problems.length) throw new Error(`The extension reported errors:\n${problems.join('\n')}`);
    return { accounts: uri('image/png', accounts), lock: uri('image/png', lock), lockTouchId: uri('image/png', lockTouchId) };
  } finally {
    await context.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// The slides
// ---------------------------------------------------------------------------

/** `stage` is the size the slide is drawn at; it is scaled when the picture is taken. */
function slide({ width, height }, css, body) {
  return `<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: "Schibsted Grotesk"; src: url(${FONT}) format("woff2"); font-weight: 400 900; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: ${width}px; height: ${height}px; overflow: hidden; }
    body { position: relative; background: ${PAPER}; color: ${INK}; font-family: "Schibsted Grotesk", "Helvetica Neue", sans-serif; -webkit-font-smoothing: antialiased; }
    body::before { content: ""; position: absolute; top: 0; right: 0; width: 20%; height: 24%; background: radial-gradient(ellipse 90% 95% at 100% 0, rgba(167,222,210,0.7), rgba(167,222,210,0.24) 45%, rgba(167,222,210,0) 100%); }
    h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-size: 64px; line-height: 1.14; letter-spacing: -0.03em; text-align: center; padding-top: 58px; }
    h2 { font-weight: 400; font-size: 32px; line-height: 1.3; text-align: center; margin-top: 10px; color: ${MUTED}; }
    ul { position: absolute; list-style: none; } li { font-size: 28px; line-height: 1.4; margin-bottom: 26px; color: ${MUTED}; }
    li b { font-weight: 600; color: ${INK}; }
    .card { position: absolute; border-radius: 14px; overflow: hidden; ${SHADOW} } .card img { width: 100%; display: block; }
    ${css}
  </style>${body}`;
}

const STAGE = { width: 1440, height: 900 };

/** A plain browser window, no one browser's: a page that asks for a code, with the panel beside it. */
function browserWindow(panel) {
  return `<div class="card" style="left:540px; top:212px; width:830px; height:640px; background:#fff">
    <div style="height:42px; background:#eceef1; border-bottom:1px solid #d9dce1; display:flex; align-items:center; gap:14px; padding:0 14px">
      <span style="display:flex; gap:7px">${['#ee6a5f', '#f5bd4f', '#61c454'].map((c) => `<i style="width:11px; height:11px; border-radius:50%; background:${c}"></i>`).join('')}</span>
      <span style="flex:1; height:26px; border-radius:13px; background:#fff; color:#4a5565; font-size:14px; line-height:26px; padding:0 14px">login.example.com</span>
      <span style="width:30px; height:30px; border-radius:8px; display:grid; place-items:center; background:#d7dbe1"><img src="${ICON}" style="width:20px"></span>
    </div>
    <div style="position:absolute; left:0; top:42px; bottom:0; width:486px; display:grid; place-items:center">
      <div style="width:300px">
        <div style="font-size:24px; font-weight:600">Enter your code</div>
        <div style="font-size:16px; line-height:1.45; color:${MUTED}; margin-top:8px">Use the 6-digit code from your authenticator app</div>
        <div style="height:48px; border:1.5px solid #2a9d8f; border-radius:8px; margin-top:22px; display:flex; align-items:center; padding:0 14px"><i style="width:1.5px; height:22px; background:${INK}"></i></div>
        <div style="height:44px; border-radius:8px; margin-top:14px; background:#e4e7ea; color:#5b6b73; font-size:16px; font-weight:600; display:grid; place-items:center">Sign in</div>
      </div>
    </div>
    <div style="position:absolute; right:0; top:42px; bottom:0; width:344px; border-left:1px solid #d9dce1; overflow:hidden"><img src="${panel}" style="width:100%"></div>
  </div>`;
}

const simple = (panel) => slide(STAGE, 'ul { left: 76px; top: 290px; width: 420px; } li { font-size: 31px; }', `
  <h1>Simple 2FA on your computer</h1><h2>Put your phone away when it’s time to focus</h2>
  <ul><li>Easily link with your accounts, e.g. from <b>Microsoft</b></li>
    <li>Once linked, it generates <b>rotating passwords</b> for you to log in</li>
    <li>Uses the safe and secure <b>TOTP</b> (time-based one-time passwords) approach to 2FA</li></ul>
  ${browserWindow(panel.accounts)}`);

const secure = (panel, touchId) => slide(STAGE, 'ul { left: 100px; top: 290px; width: 640px; } li { font-size: 38px; line-height: 1.35; margin-bottom: 36px; }', `
  <h1>Simple, safe and secure</h1><h2>Your codes are encrypted and never leave your device</h2>
  <ul><li>Unlock your accounts with a <b>master passphrase${touchId ? ' or Touch ID' : ''}</b></li>
    <li>All account data is stored <b>fully encrypted</b></li>
    <li><b>Runs fully locally:</b> it never connects to the internet, so your data is never sent anywhere</li></ul>
  <div class="card" style="left:820px; top:212px; width:520px; height:${touchId ? 640 : 520}px"><img src="${touchId ? panel.lockTouchId : panel.lock}" style="margin-top:${touchId ? -30 : -80}px"></div>`);

const research = () => slide(STAGE, `
  body { display: flex; flex-direction: column; justify-content: center; } h1 { padding-top: 0; }
  .logos { display: flex; justify-content: center; align-items: center; gap: 80px; margin: 70px 0; } .logos img { height: 150px; }
  p { font-size: 36px; line-height: 1.4; text-align: center; text-wrap: balance; padding: 0 150px; color: ${MUTED}; } p + p { margin-top: 26px; }
  h1 { font-size: 68px; } h2 { font-size: 38px; } .site { color: ${INK}; font-weight: 600; }`, `
  <h1>Based on 10+ years of award-winning research</h1><h2>to help you take back control of your attention online</h2>
  <div class="logos">${LOGOS.map((logo) => `<img src="${logo}">`).join('')}</div>
  <p>From the Centre for Digital Habits, led by Dr Ulrik Lyngs at the University of Oxford.</p>
  <p>Open source, and collects zero user data.</p>
  <p class="site">digitalhabits.org</p>`);

function tile(size, panel) {
  const wide = size.width > 1000;
  const z = wide ? { mark: 150, name: 88, maker: 24, line: 34, gap: 30 } : { mark: 74, name: 41, maker: 13, line: 18, gap: 14 };
  return slide(size, `
    .brand { position: absolute; left: ${wide ? 70 : 0}px; ${wide ? 'width: 800px' : 'right: 0'}; top: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .name { display: flex; align-items: center; gap: ${z.gap}px; } .name img { height: ${z.mark}px; }
    .maker { width: max-content; white-space: nowrap; font-size: ${z.maker}px; font-weight: 600; letter-spacing: 0.07em; text-transform: uppercase; color: ${MUTED}; margin-bottom: ${z.maker * 0.3}px; }
    h1 { font-size: ${z.name}px; line-height: 1; padding: 0; white-space: nowrap; }
    p { font-size: ${z.line}px; margin-top: ${z.line * 1.2}px; color: ${MUTED}; }`, `
    <div class="brand"><div class="name"><img src="${MARK}"><div><div class="maker">Digital Habits</div><h1><span class="phone">Phone</span>-Free 2FA</h1></div></div>
      <p>Login codes without reaching for your phone</p></div>
    ${wide ? `<div class="card" style="left:930px; top:64px; width:360px; height:640px"><img src="${panel.accounts}"></div>` : ''}`);
}

const panel = await panelPictures();
const CHROME = { ...STAGE, scale: 1280 / 1440 };
const FIREFOX = { ...STAGE, scale: 2560 / 1440 };
const pictures = [
  ['chrome/01-simple-2fa', CHROME, simple(panel)],
  ['chrome/02-safe-and-secure', CHROME, secure(panel, true)],
  ['chrome/03-research', CHROME, research()],
  ...[{ width: 440, height: 280 }, { width: 1400, height: 560 }].map((size) => [`chrome/tile-${size.width}x${size.height}`, { ...size, scale: 1 }, tile(size, panel)]),
  ['firefox/01-simple-2fa', FIREFOX, simple(panel)],
  ['firefox/02-safe-and-secure', FIREFOX, secure(panel, false)], // Touch ID does not work in Firefox
  ['firefox/03-research', FIREFOX, research()],
];

const browser = await chromium.launch({ executablePath: chromiumPath() });
for (const [name, { width, height, scale }, html] of pictures) {
  const file = path.join(OUT, `${name}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Drawn at twice the size, then shrunk: cleaner text than drawing small.
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale * 2 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    // On the tiles, "Digital Habits" is as wide as the word "Phone" below it.
    const maker = document.querySelector('.maker');
    if (!maker) return;
    const letters = () => { // the width without the space after the last letter
      const spacing = parseFloat(getComputedStyle(maker).letterSpacing);
      return maker.getBoundingClientRect().width - spacing;
    };
    const wanted = document.querySelector('.phone').getBoundingClientRect().width;
    for (let i = 0; i < 5; i++) maker.style.fontSize = `${parseFloat(getComputedStyle(maker).fontSize) * (wanted / letters())}px`;
    maker.dataset.fit = `${letters()} / ${wanted}`;
  });
  const fit = await page.locator('.maker').getAttribute('data-fit', { timeout: 100 }).catch(() => null);
  if (fit) console.log('Digital Habits / Phone width:', fit);
  await page.screenshot({ path: file });
  await page.close();
  execFileSync('sips', ['-z', String(Math.round(height * scale)), String(Math.round(width * scale)), file], { stdio: 'ignore' });
  console.log(path.relative(ROOT, file));
}
await browser.close();

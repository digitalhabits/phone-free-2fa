# Changelog

All notable changes to Phone-Free 2FA are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Releasing

1. Bump `version` in `src/manifest.json`.
2. Add a `## [x.y]` section above (with date and changes).
3. Run `npm test` and go through [`docs/manual-test-checklist.md`](docs/manual-test-checklist.md) in Chrome and Firefox.
4. Commit and push to `main`.
5. Tag and push: `git tag vX.Y && git push origin vX.Y`
6. Approve the **publish** job when GitHub asks (Actions tab) — nothing reaches the stores without this.

Pushing a `v*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml). The **release** job checks the tag matches `manifest.json`, runs the tests, builds `phone-free-2fa-vX.Y.zip` reproducibly (`tools/build-zip.sh`) and publishes a GitHub Release with the zip and its SHA-256. The **publish** job then waits for approval in the `store-release` environment, downloads that exact zip, verifies its hash, and submits it to the stores.

## [2.12.0] - 2026-12-27

### Added

- **A link to support the Centre for Digital Habits.** It is at the foot of the panel, as in Focus, in place of "Built by Centre for Digital Habits". ([#48](https://github.com/digitalhabits/phone-free-2fa/pull/48))

### Changed

- **A lighter icon background.** The tile behind the icon is now the same colour as in Blocker, To-Do and Mail. ([#49](https://github.com/digitalhabits/phone-free-2fa/pull/49))
- **The code is licensed under GPL-3.0.** The licence, and the licences of the icons and the password list we use, now come with the extension. ([#47](https://github.com/digitalhabits/phone-free-2fa/pull/47))
- **Links to the source code** go to its new address, `github.com/digitalhabits/phone-free-2fa`. ([#51](https://github.com/digitalhabits/phone-free-2fa/pull/51))

### Fixed

- **After restoring a backup, Firefox no longer mentions Touch ID,** which it does not have. ([#53](https://github.com/digitalhabits/phone-free-2fa/pull/53))

## [2.11.0] - 2026-12-11

### Added

- **Enter, Escape and clicking outside now work the same in every dialog.** Enter submits Add and Edit Account, the name step of the Microsoft setup, Change Passphrase, Import and Restore. Escape also closes an open **⋮** menu and Settings. Clicking outside Delete, Change Passphrase and Restore closes them, as it already did for the other dialogs; dragging out of a text field does not. ([#44](https://github.com/digitalhabits/phone-free-2fa/pull/44))
- **"No matching accounts" when a search finds nothing.** The list used to go blank. ([#43](https://github.com/digitalhabits/phone-free-2fa/pull/43))

### Changed

- **Passwords you typed are cleared when a dialog closes.** Closing Change Passphrase, Export, Import or the Touch ID prompt now wipes what was typed in it, instead of leaving it there until the next lock. **Save**, **Change**, **Export** and **Import** can no longer be pressed twice while they are working. ([#44](https://github.com/digitalhabits/phone-free-2fa/pull/44))
- **The lock screen mentions Touch ID only when it is set up.** ([#45](https://github.com/digitalhabits/phone-free-2fa/pull/45))
- **Clearer wording.** An empty name now says "Name is required." instead of "Label is required.", and the eye button on secret key fields reads "Show secret key" instead of "Show passphrase". ([#46](https://github.com/digitalhabits/phone-free-2fa/pull/46))
- **Release tooling updated** to `actions/setup-node` 7.1.0 and `publish-browser-extension` 6.2.0. ([#25](https://github.com/digitalhabits/phone-free-2fa/pull/25), [#26](https://github.com/digitalhabits/phone-free-2fa/pull/26))

### Fixed

- **Locking with Settings open left Settings open.** After unlocking, Settings was still showing, and the lock screen could not be scrolled. Locking now closes it. ([#45](https://github.com/digitalhabits/phone-free-2fa/pull/45))
- **Errors in the Microsoft setup stayed after locking.** They are now cleared along with the fields. ([#45](https://github.com/digitalhabits/phone-free-2fa/pull/45))
- **Settings could show out-of-date information.** Adding, importing or deleting accounts did not update the backup warning inside Settings, and after changing your passphrase Settings still offered **Disable Touch ID**. ([#45](https://github.com/digitalhabits/phone-free-2fa/pull/45))
- **Accounts imported without an issuer showed as "Unknown".** They now show the account name, such as `alice@example.com`. ([#43](https://github.com/digitalhabits/phone-free-2fa/pull/43))
- **Clicking the agreement text on the welcome screen did not tick the box.** It does now; the link still just opens the agreement. ([#46](https://github.com/digitalhabits/phone-free-2fa/pull/46))
- **Typing one of the example passphrases showed a full green strength bar.** It now shows a warning and asks you to choose your own. ([#46](https://github.com/digitalhabits/phone-free-2fa/pull/46))
- **Long messages at the bottom of the panel were cut off and covered the footer.** They now wrap and sit above it. ([#41](https://github.com/digitalhabits/phone-free-2fa/pull/41))
- **In "Forgotten your passphrase?", a line of hidden text showed above Backup password.** ([#40](https://github.com/digitalhabits/phone-free-2fa/pull/40))
- **Text ran into buttons or was cut off in several places.** Long secret keys ran under the **Copy** button in Edit Account, long names were cut off in Delete Account, the **×** sat lower than the title in Add and Edit Account, **Not now** wrapped onto two lines in the Touch ID prompt, and the labels in Microsoft step 2 wrapped. In a narrow side panel, **Add account** wrapped and short names like "GitHub" broke mid-word. ([#42](https://github.com/digitalhabits/phone-free-2fa/pull/42))

## [2.10.0] - 2026-11-16

### Added

- **Step-by-step Microsoft setup.** The help now walks through adding a Microsoft account one step at a time, with the account form built into the steps. ([#31](https://github.com/digitalhabits/phone-free-2fa/pull/31))
- **Bigger pictures in the General steps.** Click a picture to see it full size. ([#30](https://github.com/digitalhabits/phone-free-2fa/pull/30))
- **A security policy.** `SECURITY.md` says how to report a vulnerability.

### Changed

- **A new look.** The extension now uses the Centre for Digital Habits design, the same as To-Do and Focus. ([#28](https://github.com/digitalhabits/phone-free-2fa/pull/28))
- **A shorter footer.** It is one compact line; the longer credit shows only on the setup screen. ([#29](https://github.com/digitalhabits/phone-free-2fa/pull/29))

### Fixed

- **Disabling Touch ID left the wrapped passphrase behind.** It is now deleted when Touch ID is turned off. ([#27](https://github.com/digitalhabits/phone-free-2fa/pull/27))
- **Very large backup or import files were accepted.** Files over 1 MB are now refused.
- **On the setup screen, it was hard to tell where the footer began.** It now has the same thin line along its top as on every other screen.

## [2.9.2] - 2026-10-30

### Added

- **Escape closes the open dialog.** It does the same as the dialog's **Cancel** or **Not now** button. The welcome screen still has to be accepted.

### Fixed

- **Long account names ran underneath the code.** A name with a very long word and no spaces now wraps onto the next line.
- **With many accounts, the list scrolled over the footer.** It now scrolls underneath it.
- **Enter did nothing when typing your passphrase to enable Touch ID.** It now continues, like clicking **Enable Touch ID**.
- **Add Account errors stayed on screen after you fixed them.** "Label is required" now goes away when you type a name, and the secret key error goes away once the key is valid.

### Changed

- **Re-running a release no longer fails on the store that already has it.** If one store fails and the release is re-run, a store that already has the version, published or in review, is now skipped. A Chrome submission that was rejected or cancelled is submitted again. If the check fails, both stores are submitted to as before. ([#24](https://github.com/digitalhabits/phone-free-2fa/pull/24))

## [2.9.1] - 2026-10-04

### Fixed

- **The logo was hard to see in dark mode.** Its navy phone outline all but
  disappeared on dark backgrounds. On the lock, setup and welcome screens the
  logo now follows the theme colours, and the toolbar icon sits on the same
  cream tile as on [digitalhabits.org](https://digitalhabits.org), so it stays
  visible on dark browser themes and in the side panel. ([#23](https://github.com/digitalhabits/phone-free-2fa/pull/23))

## [2.9] - 2026-09-21

Fixes from the two September 2026 security reviews. Every fix has a test in `tests/` (`npm test`, no dependencies).

### Added

- **Restore from a backup when you have forgotten your passphrase.** The lock screen now has a **Forgotten your passphrase?** link. With an encrypted backup file and the password you exported it with, you can replace the vault and set a new master passphrase; the accounts already stored are erased, since without the old passphrase they can never be read again. Touch ID has to be set up afterwards. If you have no backup file, the same screen says so plainly and explains how to start over — there is no back door, and we hold no copy of your passphrase. (`replaceVault` in `src/storage.js`, `src/popup.js`, `tests/storage.test.js`)

### Fixed

- **Encrypted backups lost account settings.** Backups stored only a label and secret, so accounts that don't use the default SHA-1 / 6 digits / 30 seconds generated wrong codes after a restore. Backups now keep every setting (format v3). Older backup files still import. If you have such an account, the app will ask you to make a new backup. (`src/backup.js`, `tests/backup.test.js`)
- **Editing an account reset its settings.** Renaming an account that doesn't use the defaults silently switched it back to SHA-1 / 6 digits / 30 seconds. Also found independently by Konrad Kollnig ([#8](https://github.com/digitalhabits/phone-free-2fa/pull/8)), whose handling of renames (keep a separate account name such as `alice@example.com`) is the one used. (`src/accounts.js`, `tests/accounts.test.js`)
- **With the panel open in two windows, one window could destroy the vault or undo the other's changes.** After one window changed the passphrase, a save from the other (still holding the old key) left a vault that no passphrase could open; and any save from a window with an older copy silently undid the other window's additions. Every save now first checks that the vault in storage is the one this panel last read; if not, nothing is written, the panel locks, and unlocking again shows the current vault. Found and first fixed by Konrad Kollnig ([#7](https://github.com/digitalhabits/phone-free-2fa/pull/7)). (`src/storage.js`, `tests/two-windows.test.js`)
- **Locking at the wrong moment during a passphrase change could save an empty vault.** The account list is wiped on lock; if that happened while the current passphrase was being checked, the wiped list was re-encrypted as the whole vault. Passphrase change now works from a snapshot and stops if a lock happened. More generally, anything still running when the panel locks (an unlock, a save, a render) now stops instead of putting decrypted data back into a locked panel. Found by Konrad Kollnig ([#7](https://github.com/digitalhabits/phone-free-2fa/pull/7)). (`src/session.js`, `src/popup.js`, `tests/popup-races.test.js`)
- **Auto-lock ignored setting changes.** Switching from "Never" to a timeout while unlocked started no timer, so the vault stayed open; and with "Never" saved, the first unlock after opening the panel locked again after 10 seconds. Found by Konrad Kollnig ([#9](https://github.com/digitalhabits/phone-free-2fa/pull/9)). (`src/session.js`, `tests/session.test.js`)
- **Changing the passphrase could lock the vault for good.** The new passphrase check and the re-encrypted accounts were saved in two steps; a crash between them left a vault that neither passphrase could open. Both are now saved in a single all-or-nothing write, after checking the re-encrypted vault opens. (`src/storage.js`, `tests/storage.test.js`)
- **Imports could silently change an account's settings, or wedge the app.** An `otpauth://` URI with settings the app doesn't support (for example 7 digits) was imported with the defaults instead, giving wrong codes; it is now skipped and the import says how many entries were skipped. Every imported account, from any file type, is now checked before anything is saved, and one invalid entry refuses the whole backup file. (`cleanImportedAccount` in `src/accounts.js`, `tests/accounts.test.js`)
- Touch ID setup could fail when the panel was open in two windows.
- Enabling Touch ID from Settings no longer strips spaces from the ends of the passphrase you type.
- **An accented passphrase could refuse to open a backup on another computer.** macOS types a letter like é as a base letter plus an accent mark, Windows and Linux as one character, so the same passphrase gave different bytes. Keys are now derived from one normalised form; vaults and backups written before this change still open with either spelling. (`passphraseForms` in `src/crypto.js`, `tests/crypto.test.js`)

### Changed

- Improved the design of the "Forgotten your passphrase?" dialog.
- Opening Settings no longer leaves the page behind it scrollable, so there is one scrollbar instead of two.
- In a narrow panel the **Add account** label wraps left-aligned and the button shrinks to fit it.
- The passkey created for Touch ID is now labelled `phone-free-2fa-user` in your passkey provider. Existing passkeys keep the old label until Touch ID is set up again.
- The passphrase field shown when enabling Touch ID no longer invites the browser's password manager to save it.

### Security

- **Hardened the release pipeline.** Store credentials now live in an approval-gated `store-release` environment, in a job separate from the build; GitHub Actions are pinned to commit SHAs (and the third-party release action is replaced by GitHub's own CLI); the store publisher is installed from a committed lockfile with install scripts disabled instead of `npx`; releases are built from tested code only. The zip is reproducible and its SHA-256 is published, so anyone can verify a release against its tag. (`.github/workflows/release.yml`, `tools/`)
- **Removed the `tabs` permission.** It was never needed (opening and closing the Touch ID tab works without it), and it caused the "read your browsing history" install warning. The extension now asks for `storage` and `sidePanel` only.
- **Network access is now blocked by the browser, not just by us.** An explicit Content Security Policy sets `connect-src 'none'` and allows scripts only from the extension package. (`src/manifest.json`, `tests/manifest.test.js`)
- **Closing the panel during Touch ID setup could leave the vault unlocked.** Locking is paused while the Touch ID tab is open, but nothing resumed it if the panel was closed in the meantime — with auto-lock set to "Never", the vault stayed open indefinitely. The vault now locks as soon as the Touch ID tab finishes or closes with the panel hidden, after 2 minutes hidden regardless, and a key is never installed into a panel that was closed while it was being derived. (`src/lock-policy.js`, `tests/lock-policy.test.js`)
- Clicking "Not now" on the Touch ID offer now clears the master passphrase from memory straight away, instead of keeping it until lock. Enabling Touch ID from Settings asks for it again.
- README no longer claims biometric keys always stay in the security chip: that depends on the passkey provider.
- Account IDs now come from `crypto.randomUUID()` instead of `Math.random()`.
- Backup passwords now have to pass the same strength rules as the master passphrase (they only had a 12-character minimum). A backup file can be copied and attacked offline, so its password matters at least as much. Setup, change-passphrase and export share one rule set. (`validateNewPassphrase` in `src/passphrase-strength.js`, `tests/passphrase-policy.test.js`)
- The "backup out of date" fingerprint kept outside the encrypted vault is now salted, and covers all account settings. A fingerprint written by 2.8 or earlier counts as out of date, so you will be asked for one fresh backup. (`src/storage.js`)

## [2.8] - 2026-07-31

### Changed

- **Meet Digital Habits: Phone-Free 2FA!** Renamed from **Phone-Free 2FA** as
  part of the move from the Reduce Digital Distraction (ReDD) Project to
  **Centre for Digital Habits** ([digitalhabits.org](https://digitalhabits.org)).

## [2.7] - 2026-07-25

### Changed

- New app logo: phone with strike-through, background-free at all icon sizes (design sources in `assets/logo/`).

## [2.6] - 2026-07-24

### Added

- Copy button for the secret key in the edit modal — copies without revealing the masked value, with the same 30-second clipboard auto-clear as codes.

### Changed

- Shortened the product name from **Phone-Free 2FA by ReDD** to **Phone-Free 2FA** across the manifest, UI, docs, and store copy.

## [2.5] - 2026-07-20

### Changed

- Updated in-app attribution, store copy, and privacy contact to Centre for Digital Habits ([digitalhabits.org](https://digitalhabits.org)).

### Security

- Lock and wipe decrypted vault state when the side panel is hidden/closed (Chrome often keeps the panel document alive after close).
- Fail closed on biometric passphrase handoff: only accept messages from the tracked biometric tab.

## [2.4] - 2026-07-04

### Changed

- Redesigned EULA and passphrase setup screens for clearer onboarding.
- Refined main and lock screens and reorganized in-app guidance.
- Aligned settings panel with the main app layout.
- Polished account cards, copy feedback, and lock screen actions.
- Improved passphrase visibility toggle and footer behavior.

### Fixed

- Touch ID can now be re-enabled from Settings after dismissing the post-unlock setup prompt with "Don't ask again".

## [2.3] - 2026-06-25

### Changed

- Updated extension icons.

## [2.2] - 2026-06-10

### Changed

- Rebranded from **ReDD 2FA** to **Phone-Free 2FA by ReDD** for store listings and external docs.
- In-app UI now uses the shorter name **Phone-Free 2FA**; attribution remains in the footer and onboarding copy.
- Updated GitHub repository links to [redd-phone-free-2fa](https://github.com/ulyngs/redd-phone-free-2fa).

## [2.1] - 2026-05-18

### Added

- README install instructions now distinguish Chrome/Edge/Chromium browsers from Firefox.

### Fixed

- Restored Touch ID / biometric unlock via a dedicated tab (Chrome does not show WebAuthn prompts from side panels).
- Touch ID setup: prevent double-click races, show progress, and surface clearer retry-friendly errors.
- Handle concurrent WebAuthn ceremonies (`OperationError`) explicitly.
- Reuse disabled biometric credentials during tab setup instead of creating duplicates.
- Close in-flight biometric tabs on lock and clear their state.
- Clear setup passphrase from the DOM after successful first-time setup.
- Apply `noopener`/`noreferrer` when opening external links.

### Changed

- Toast duration now scales with message length.
- EULA and lock/setup screens harmonised with the unlocked UI.

### Security

- Persist brute-force lockout state across panel restarts.
- Wipe decrypted account state from popup memory on lock.
- Wire up clipboard auto-clear on panel close.
- Tightened security documentation around lockout scope, auto-lock semantics, and memory wiping.

## [2.0] - 2026-04-17

### Added

- Hand-rolled, auditable passphrase strength checks (common passwords, keyboard walks, repeating patterns, low character diversity).

### Changed

- Minimum master passphrase length increased to 12 characters.

### Fixed

- EULA acceptance flow works correctly in Microsoft Edge.

## [1.9.1] - 2026-04-16

### Fixed

- EULA acceptance on first launch in Edge.

## [1.9] - 2026-04-12

### Added

- EULA acceptance prompt on first launch.
- Tabbed in-app instructions (How to use / How it works).
- Clearer backup export dialog and backup-status prompts.
- Provenance notes on onboarding and unlock screens.

### Changed

- Extension UI moved from popup to browser side panel for a better day-to-day experience.
- Settings overlay is now full width.
- Export and instruction wording clarified.

## [1.0.0] - 2026-02-09

### Added

- Local-only TOTP authenticator browser extension (Chrome, Firefox, Edge).
- AES-256-GCM encryption with PBKDF2 key derivation (600,000 iterations).
- Master passphrase unlock with progressive lockout on failed attempts.
- Optional Touch ID / Windows Hello unlock via WebAuthn PRF.
- Account search, copy-on-click codes, and visual TOTP countdown rings.
- Encrypted backup/restore and plain `otpauth://` URI export for migration.
- Dark/light theme with system auto-detection.
- Configurable auto-lock timeout and clipboard auto-clear after 30 seconds.
- Zero-dependency implementation using Web Crypto API only.

[2.6]: https://github.com/ulyngs/phone-free-2fa/releases/tag/v2.6
[2.5]: https://github.com/ulyngs/phone-free-2fa/releases/tag/v2.5
[2.4]: https://github.com/ulyngs/phone-free-2fa/releases/tag/v2.4
[2.3]: https://github.com/ulyngs/phone-free-2fa/releases/tag/v2.3
[2.2]: https://github.com/ulyngs/phone-free-2fa/releases/tag/v2.2

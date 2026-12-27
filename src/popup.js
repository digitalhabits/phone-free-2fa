/**
 * Phone-Free 2FA — Main popup controller
 *
 * Manages all popup UI: setup, lock/unlock, account list,
 * TOTP code generation, modals, search, clipboard, and settings.
 */


import browser from './browser.js';
import { generateTOTP, getRemainingSeconds, buildOtpauthURI, validateBase32 } from './totp.js';
import { isFirstLaunch, setupPassphrase, unlockWithPassphrase, changePassphrase, replaceVault, loadAccounts, saveAccounts, loadSettings, saveSettings, saveBiometricData, loadBiometricData, loadBiometricDataRaw, disableBiometric, scrubDisabledBiometricData, clearBiometricData, getBackupStatus, saveBackupFingerprint, loadLockoutState, saveLockoutState, clearLockoutState, StaleVaultError } from './storage.js';
import { setSessionKey, getSessionKey, isUnlocked, lock, touchActivity, setAutoLockMinutes, setOnLockCallback, captureLockEpoch, isLockEpochCurrent } from './session.js';
import { isBiometricAvailable, registerBiometric, authenticateBiometric, rewrapBiometric } from './biometric.js';
import { validateNewPassphrase, MIN_PASSPHRASE_LENGTH } from './passphrase-strength.js';
import { createBackup, readBackup, isEncryptedBackup, readImportFile } from './backup.js';
import { accountFromForm, accountLabel, cleanImportedAccount, accountsFromUriList } from './accounts.js';
import { createHideLockPolicy } from './lock-policy.js';

// ========================================
// EULA
// ========================================
const EULA_STORAGE_KEY = 'redd2fa_eula';
const CURRENT_EULA_REVISION = 1;

// ========================================
// State
// ========================================
let accounts = [];
let settings;
let totpInterval = null;
let editingAccountId = null;
let pendingPassphrase = null; // held briefly for biometric registration


// ========================================
// DOM refs
// ========================================
const $ = (id) => document.getElementById(id);

// Screens
const eulaOverlay = $('eula-overlay');
const setupScreen = $('setup-screen');
const lockScreen = $('lock-screen');
const mainScreen = $('main-screen');

// Setup
const setupPassphraseInput = $('setup-passphrase');
const setupPassphraseConfirm = $('setup-passphrase-confirm');
const setupError = $('setup-error');
const setupBtn = $('setup-btn');
const setupStrengthFill = $('setup-strength-fill');

// Lock
const unlockPassphraseInput = $('unlock-passphrase');
const unlockError = $('unlock-error');
const unlockBtn = $('unlock-btn');
const biometricUnlockBtn = $('biometric-unlock-btn');
const biometricError = $('biometric-error');
const passphraseDivider = $('passphrase-divider');

// Biometric prompt
const biometricPromptOverlay = $('biometric-prompt-overlay');
const biometricToggleBtn = $('biometric-toggle-btn');

// Main
const searchInput = $('search-input');
const accountList = $('account-list');
const emptyState = $('empty-state');
const settingsDropdown = $('settings-dropdown');


// Modal
const accountModalOverlay = $('account-modal-overlay');
const modalTitle = $('modal-title');
const manualLabel = $('manual-label');
const manualSecret = $('manual-secret');
const copySecretBtn = $('copy-secret-btn');
const secretValidation = $('secret-validation');
const modalError = $('modal-error');
const LABEL_REQUIRED = 'Name is required.';
const SECRET_REQUIRED = 'A valid secret key is required (letters A-Z and digits 2-7).';
const modalSaveBtn = $('modal-save-btn');

// Delete modal
const deleteModalOverlay = $('delete-modal-overlay');
const deleteAccountName = $('delete-account-name');

// Export modal
const exportModalOverlay = $('export-modal-overlay');
const exportPassword = $('export-password');
const exportPasswordConfirm = $('export-password-confirm');
const exportError = $('export-error');

// Import modal
const importModalOverlay = $('import-modal-overlay');
const importFile = $('import-file');
const importPasswordSection = $('import-password-section');
const importPassword = $('import-password');
const importError = $('import-error');
const restoreModalOverlay = $('restore-modal-overlay');
const restoreFile = $('restore-file');
const restorePassword = $('restore-password');
const restoreNewPassphrase = $('restore-new-passphrase');
const restoreNewPassphraseConfirm = $('restore-new-passphrase-confirm');
const restoreConfirmCheckbox = $('restore-confirm-checkbox');
const restoreConfirmBtn = $('restore-confirm-btn');
const restoreError = $('restore-error');
const importSuccess = $('import-success');


// Toast
const toast = $('toast');

// Settings
const themeSelect = $('theme-select');
const autoLockSelect = $('auto-lock-select');
const popupFooter = $('popup-footer');

const EYE_ICON = `
    <svg class="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>`;

const EYE_OFF_ICON = `
    <svg class="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a20.29 20.29 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A10.75 10.75 0 0 1 12 4c7 0 11 8 11 8a20.3 20.3 0 0 1-3.23 4.31" />
      <path d="M14.12 14.12a3 3 0 0 1-4.24-4.24" />
      <path d="M1 1l22 22" />
    </svg>`;

const WARNING_TRIANGLE_ICON = `
    <svg class="backup-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>`;

const COPY_ICON = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>`;

const CHECK_ICON = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>`;

function flashCopyButton(btn) {
    if (!btn) return;
    if (btn._copyFlashTimer) clearTimeout(btn._copyFlashTimer);
    btn.classList.add('is-copied');
    btn.innerHTML = CHECK_ICON;
    btn._copyFlashTimer = setTimeout(() => {
        btn._copyFlashTimer = null;
        btn.classList.remove('is-copied');
        btn.innerHTML = COPY_ICON;
    }, 600);
}

function setBackupBadgeLabel(badge, text) {
    badge.innerHTML = WARNING_TRIANGLE_ICON;
    const label = document.createElement('span');
    label.textContent = text;
    badge.appendChild(label);
}

function setFooterVisible(visible) {
    if (popupFooter) popupFooter.style.display = visible ? 'block' : 'none';
}

// Help images shown larger (#image-viewer). Any click in the viewer, its
// Close button or Escape closes it; focus goes back to the expand button.
const imageViewer = $('image-viewer');
const imageViewerImg = $('image-viewer-img');
let imageViewerOpener = null;

function openImageViewer(img, opener) {
    imageViewerImg.src = img.src;
    imageViewerImg.alt = img.alt;
    imageViewerOpener = opener;
    imageViewer.style.display = 'flex';
    $('image-viewer-close').focus();
}

// "Set up a Microsoft account" in Instructions: one step open at a time; Done
// ticks it off and opens the next step still to do. Ticks are remembered in
// this browser (localStorage, not the vault).
const GUIDE_DONE_KEY = 'redd2fa_ms_steps_done';

function initGuide() {
    const parts = [...document.querySelectorAll('.guide-part')];
    if (!parts.length) return;
    const numbers = parts.map((p) => Number(p.dataset.part));
    let done = [];
    try {
        const saved = JSON.parse(localStorage.getItem(GUIDE_DONE_KEY));
        if (Array.isArray(saved)) done = saved.filter((n) => numbers.includes(n));
    } catch { /* start with nothing ticked */ }
    let open = numbers.find((n) => !done.includes(n)) ?? null;
    const progress = $('guide-progress');

    const render = () => {
        for (const part of parts) {
            const n = Number(part.dataset.part);
            const isOpen = open === n;
            const isDone = done.includes(n);
            part.classList.toggle('is-open', isOpen);
            part.classList.toggle('is-done', isDone);
            part.querySelector('.guide-part-header').setAttribute('aria-expanded', String(isOpen));
            part.querySelector('.guide-part-body').hidden = !isOpen;
            part.querySelector('.guide-part-num').textContent = isDone ? '✓' : String(n);
            part.querySelector('.guide-part-toggle').textContent = isOpen ? 'Hide' : 'Show';
        }
        progress.textContent = `${numbers.filter((n) => done.includes(n)).length} of ${numbers.length} done`;
    };

    const markDone = (n) => {
        if (!done.includes(n)) done.push(n);
        try { localStorage.setItem(GUIDE_DONE_KEY, JSON.stringify(done)); } catch { /* ticks just aren't remembered */ }
        // Open the next step still to do: after this one, else any earlier one
        open = numbers.find((m) => m > n && !done.includes(m)) ?? numbers.find((m) => !done.includes(m)) ?? null;
        render();
        if (open != null) parts[numbers.indexOf(open)].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    for (const part of parts) {
        const n = Number(part.dataset.part);
        part.querySelector('.guide-part-header').addEventListener('click', () => {
            open = open === n ? null : n;
            render();
        });
        part.querySelector('.guide-done-btn')?.addEventListener('click', () => markDone(n));
        // Skip: on to the next step without ticking this one off
        part.querySelector('.guide-skip-btn')?.addEventListener('click', () => {
            open = numbers.find((m) => m > n) ?? null;
            render();
            if (open != null) parts[numbers.indexOf(open)].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
    }

    // The step with the name + secret key form: adding the account (the same
    // way as the Add account dialog) ticks it off.
    const addBtn = $('guide-add-btn');
    const addLabel = $('guide-label');
    const addSecret = $('guide-secret');
    const addValidation = $('guide-secret-validation');
    const addError = $('guide-add-error');
    const addStep = Number(addBtn.closest('.guide-part').dataset.part);

    addSecret.addEventListener('input', () => {
        const val = addSecret.value.trim();
        if (val.length === 0) {
            hideElement(addValidation);
        } else if (validateBase32(val)) {
            addValidation.className = 'feedback-text valid';
            addValidation.textContent = '✓ Valid secret key';
            showElement(addValidation);
            if (addError.textContent === SECRET_REQUIRED) hideElement(addError);
        } else {
            addValidation.className = 'feedback-text invalid';
            addValidation.textContent = 'Invalid key — use letters A-Z and digits 2-7';
            showElement(addValidation);
        }
    });
    addLabel.addEventListener('input', () => {
        if (addLabel.value.trim() && addError.textContent === LABEL_REQUIRED) hideElement(addError);
    });
    addLabel.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addBtn.click();
    });
    addSecret.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addBtn.click();
    });
    addBtn.addEventListener('click', async () => {
        if (addBtn.disabled) return;
        hideElement(addError);
        addBtn.disabled = true;
        try {
            const saved = await saveAccountFromInputs(addLabel.value, addSecret.value, null, {
                showError: (message) => showElement(addError, message),
                onSaved: () => {
                    addLabel.value = '';
                    addSecret.value = '';
                    addSecret.type = 'password';
                    hideElement(addValidation);
                    updateAllVisibilityToggles();
                },
            });
            if (saved) markDone(addStep);
        } finally {
            addBtn.disabled = false;
        }
    });

    render();
}

function closeImageViewer(restoreFocus = true) {
    if (imageViewer.style.display === 'none') return;
    imageViewer.style.display = 'none';
    if (restoreFocus) imageViewerOpener?.focus();
    imageViewerOpener = null;
}

function restoreInputSelection(input, start, end, direction) {
    const len = input.value.length;
    const selStart = start == null ? len : Math.min(start, len);
    const selEnd = end == null ? selStart : Math.min(end, len);

    try {
        input.focus({ preventScroll: true });
        input.setSelectionRange(selStart, selEnd, direction || 'none');
    } catch {
        // Selection restore is best-effort across browsers.
    }
}

function setInputRevealed(input, revealed, selection) {
    const nextType = revealed ? 'text' : 'password';
    if (input.type === nextType) return;

    const start = selection?.start ?? input.selectionStart;
    const end = selection?.end ?? input.selectionEnd;
    const direction = selection?.direction ?? input.selectionDirection;

    input.type = nextType;
    restoreInputSelection(input, start, end, direction);
    requestAnimationFrame(() => restoreInputSelection(input, start, end, direction));
    setTimeout(() => restoreInputSelection(input, start, end, direction), 0);
}

function updateVisibilityToggle(btn, input) {
    const hasValue = input.value.length > 0;
    if (!hasValue && input.type === 'text') input.type = 'password';

    const isRevealed = input.type === 'text';
    const fieldLabel = btn.dataset.fieldLabel || 'passphrase';
    btn.classList.toggle('is-visible', hasValue);
    btn.innerHTML = isRevealed ? EYE_OFF_ICON : EYE_ICON;
    btn.title = isRevealed ? `Hide ${fieldLabel}` : `Show ${fieldLabel}`;
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', String(isRevealed));
}

function updateAllVisibilityToggles() {
    document.querySelectorAll('.toggle-visibility').forEach((btn) => {
        const input = $(btn.dataset.target);
        if (input) updateVisibilityToggle(btn, input);
    });
}

function updateSetupStrengthMeter(passphrase) {
    if (!setupStrengthFill) return;
    if (!passphrase) {
        setupStrengthFill.style.width = '0%';
        setupStrengthFill.classList.remove('is-weak', 'is-strong');
        return;
    }

    let percent = Math.min((passphrase.length / MIN_PASSPHRASE_LENGTH) * 55, 55);

    if (passphrase.length >= MIN_PASSPHRASE_LENGTH) {
        const rejected = !validateNewPassphrase(passphrase).ok;
        percent = rejected ? 38 : 100;
        setupStrengthFill.classList.toggle('is-weak', rejected);
        setupStrengthFill.classList.toggle('is-strong', !rejected);
    } else {
        setupStrengthFill.classList.remove('is-weak', 'is-strong');
    }

    setupStrengthFill.style.width = `${percent}%`;
}

function getSetupButtonLabel(passphrase, confirm, policy, matches) {
    if (passphrase.length === 0) return 'Enter a passphrase to continue';
    if (policy.reason === 'too-short') return `Use at least ${MIN_PASSPHRASE_LENGTH} characters`;
    if (policy.reason === 'example') return 'Choose your own passphrase';
    if (policy.reason === 'weak') return 'Choose a stronger passphrase';
    if (confirm.length === 0) return 'Confirm your passphrase';
    if (!matches) return 'Passphrases must match';
    return 'Create & Unlock';
}

function validateSetup() {
    const p = setupPassphraseInput.value;
    const c = setupPassphraseConfirm.value;
    const policy = validateNewPassphrase(p);
    const matches = p === c;

    updateSetupStrengthMeter(p);
    setupBtn.disabled = !policy.ok || !matches || c.length === 0;
    setupBtn.textContent = getSetupButtonLabel(p, c, policy, matches);

    if (policy.reason === 'weak' || policy.reason === 'example') {
        showElement(setupError, policy.message);
    } else {
        hideElement(setupError);
    }
}

// ========================================
// Initialization
// ========================================
document.addEventListener('DOMContentLoaded', async () => {
    settings = await loadSettings();
    applyTheme(settings.theme);
    await scrubDisabledBiometricData().catch(err => console.error('Failed to scrub disabled biometric data:', err));
    initEventListeners();
    initBiometricListeners();
    initHelpTabs();
    setOnLockCallback(() => {
        wipeSensitiveState();
        showScreen('lock');
        setupLockScreen();
    });

    // Check EULA acceptance before showing any screen
    if (!await hasAcceptedEula()) {
        showEulaOverlay();
        return;
    }

    if (await isFirstLaunch()) {
        showScreen('setup');
    } else {
        showScreen('lock');
        await setupLockScreen();
    }
});


// ========================================
// Screen management
// ========================================
function showScreen(screen) {
    eulaOverlay.style.display = 'none';
    setupScreen.style.display = screen === 'setup' ? 'block' : 'none';
    lockScreen.style.display = screen === 'lock' ? 'block' : 'none';
    mainScreen.style.display = screen === 'main' ? 'block' : 'none';
    if (screen !== 'main') closeImageViewer(false);
    setFooterVisible(screen === 'setup' || screen === 'lock' || screen === 'main');

    if (screen === 'main') {
        startTOTPRefresh();
        updateTopBarBackupBadge();
    } else {
        stopTOTPRefresh();
    }
}

/**
 * Show/hide the backup status badges (top bar and Settings panel).
 */
async function updateTopBarBackupBadge() {
    const badges = [$('backup-badge-topbar'), $('backup-badge')].filter(Boolean);
    if (!badges.length) return;
    try {
        const status = await getBackupStatus(accounts);
        for (const badge of badges) {
            if (status === 'never') {
                setBackupBadgeLabel(badge, 'no backup exported');
                badge.style.display = 'inline-flex';
            } else if (status === 'stale') {
                setBackupBadgeLabel(badge, 'Changes since last backup');
                badge.style.display = 'inline-flex';
            } else {
                badge.style.display = 'none';
            }
        }
    } catch {
        for (const badge of badges) badge.style.display = 'none';
    }
}

// ========================================
// EULA helpers
// ========================================
async function hasAcceptedEula() {
    try {
        const result = await browser.storage.local.get(EULA_STORAGE_KEY);
        const data = result[EULA_STORAGE_KEY];
        return data?.acceptedRevision === CURRENT_EULA_REVISION;
    } catch {
        return false;
    }
}

async function acceptEula() {
    await browser.storage.local.set({
        [EULA_STORAGE_KEY]: {
            acceptedRevision: CURRENT_EULA_REVISION,
            acceptedAt: Date.now(),
        }
    });
}

function showEulaOverlay() {
    // Hide all other screens
    setupScreen.style.display = 'none';
    lockScreen.style.display = 'none';
    mainScreen.style.display = 'none';
    setFooterVisible(false);
    // Reset checkbox state
    const checkbox = $('eula-agree-checkbox');
    const continueBtn = $('eula-continue-btn');
    if (checkbox) checkbox.checked = false;
    if (continueBtn) continueBtn.disabled = true;
    eulaOverlay.style.display = 'block';
}

// ========================================
// Theme
// ========================================
function applyTheme(theme) {
    document.documentElement.classList.remove('dark-mode');
    if (theme === 'dark') {
        document.documentElement.classList.add('dark-mode');
    } else if (theme === 'system') {
        if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
            document.documentElement.classList.add('dark-mode');
        }
    }
}

// Listen for system theme changes
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (settings.theme === 'system') {
        applyTheme('system');
    }
});

// ========================================
// Event Listeners
// ========================================
function initEventListeners() {
    // EULA acceptance
    const eulaCheckbox = $('eula-agree-checkbox');
    const eulaContinueBtn = $('eula-continue-btn');
    if (eulaCheckbox && eulaContinueBtn) {
        eulaCheckbox.addEventListener('change', () => {
            eulaContinueBtn.disabled = !eulaCheckbox.checked;
        });
        eulaContinueBtn.addEventListener('click', async () => {
            if (!eulaCheckbox.checked) return;
            const originalText = eulaContinueBtn.textContent;
            eulaContinueBtn.disabled = true;
            eulaContinueBtn.textContent = 'Continuing...';
            try {
                await acceptEula();
                // Now proceed to the normal startup flow
                if (await isFirstLaunch()) {
                    showScreen('setup');
                } else {
                    showScreen('lock');
                    await setupLockScreen();
                }
            } catch (err) {
                console.error('Failed to accept EULA:', err);
                eulaContinueBtn.disabled = !eulaCheckbox.checked;
                eulaContinueBtn.textContent = originalText;
            }
        });
    }

    // Setup screen
    setupPassphraseInput.addEventListener('input', validateSetup);
    setupPassphraseConfirm.addEventListener('input', validateSetup);
    setupBtn.addEventListener('click', handleSetup);
    setupPassphraseConfirm.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !setupBtn.disabled) handleSetup();
    });

    // Lock screen
    unlockBtn.addEventListener('click', handleUnlock);
    unlockPassphraseInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleUnlock();
    });

    // Add account
    $('add-account-btn').addEventListener('click', () => openAccountModal());
    const addLabel = $('add-account-label');
    const hugAddLabel = () => { addLabel.style.width = ''; addLabel.style.width = addLabel.offsetHeight > 20 ? 'min-content' : ''; };
    window.addEventListener('resize', hugAddLabel);
    hugAddLabel();




    // Settings
    $('settings-btn').addEventListener('click', async () => {
        settingsDropdown.style.display = settingsDropdown.style.display === 'none' ? 'block' : 'none';
        if (settingsDropdown.style.display === 'block') {
            updateBiometricToggle();
            await updateTopBarBackupBadge();
        }
    });
    $('settings-close-btn').addEventListener('click', () => {
        settingsDropdown.style.display = 'none';
    });

    themeSelect.value = settings.theme;
    themeSelect.addEventListener('change', async () => {
        settings.theme = themeSelect.value;
        applyTheme(settings.theme);
        await saveSettings(settings);
    });

    autoLockSelect.value = String(settings.autoLockMinutes);
    autoLockSelect.addEventListener('change', async () => {
        settings.autoLockMinutes = parseInt(autoLockSelect.value, 10);
        setAutoLockMinutes(settings.autoLockMinutes);
        await saveSettings(settings);
    });

    $('lock-btn').addEventListener('click', async () => {
        lock();
        wipeSensitiveState();
        settingsDropdown.style.display = 'none';
        showScreen('lock');
        await setupLockScreen();
    });

    const runWithButtonDisabled = async (btn, fn) => {
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            await fn();
        } finally {
            btn.disabled = false;
        }
    };

    // Change passphrase
    const runChangePassphrase = () => runWithButtonDisabled($('change-passphrase-confirm-btn'), handleChangePassphrase);
    $('change-passphrase-btn').addEventListener('click', () => {
        openChangePassphraseModal();
    });
    $('change-passphrase-cancel-btn').addEventListener('click', closeChangePassphraseModal);
    closeOnBackdropClick($('change-passphrase-overlay'), closeChangePassphraseModal);
    $('change-passphrase-confirm-btn').addEventListener('click', runChangePassphrase);
    for (const id of ['current-passphrase', 'new-passphrase', 'new-passphrase-confirm']) {
        $(id).addEventListener('keydown', (e) => {
            if (e.key === 'Enter') runChangePassphrase();
        });
    }

    // Export/Import
    $('export-btn').addEventListener('click', () => {
        openExportModal();
    });
    $('backup-badge-topbar').addEventListener('click', () => {
        openExportModal();
    });
    $('import-btn').addEventListener('click', () => {
        openImportModal();
    });

    // Export format toggle
    document.querySelectorAll('input[name="export-format"]').forEach(radio => {
        radio.addEventListener('change', () => {
            const isEncrypted = radio.value === 'encrypted';
            $('export-password-section').style.display = isEncrypted ? 'block' : 'none';
            $('export-plain-section').style.display = isEncrypted ? 'none' : 'block';
            hideElement(exportError);
        });
    });

    // Migration toggle
    $('migration-toggle').addEventListener('click', () => {
        const content = $('migration-content');
        const chevron = $('migration-toggle').querySelector('.chevron-icon');
        const isOpen = content.style.display !== 'none';
        content.style.display = isOpen ? 'none' : 'block';
        chevron.style.transform = isOpen ? '' : 'rotate(180deg)';
    });




    // Account modal
    $('modal-close-btn').addEventListener('click', closeAccountModal);
    $('modal-cancel-btn').addEventListener('click', closeAccountModal);
    closeOnBackdropClick(accountModalOverlay, closeAccountModal);
    modalSaveBtn.addEventListener('click', handleSaveAccount);
    manualLabel.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleSaveAccount();
    });
    manualSecret.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleSaveAccount();
    });

    // Copy the secret key without revealing it. Programmatic clipboard
    // writes are allowed even while the input is type="password" (the
    // browser only blocks selection-copy from password fields).
    copySecretBtn.addEventListener('click', async () => {
        const secret = manualSecret.value.trim();
        if (!secret) return;
        try {
            await navigator.clipboard.writeText(secret);
            flashCopyButton(copySecretBtn);
            scheduleClipboardClear();
        } catch {
            showToast('Failed to copy');
        }
    });

    manualLabel.addEventListener('input', () => {
        if (manualLabel.value.trim() && modalError.textContent === LABEL_REQUIRED) hideElement(modalError);
    });

    // Secret validation
    manualSecret.addEventListener('input', () => {
        const val = manualSecret.value.trim();
        if (val.length === 0) {
            hideElement(secretValidation);
        } else if (validateBase32(val)) {
            secretValidation.className = 'feedback-text valid';
            secretValidation.textContent = '✓ Valid secret key';
            showElement(secretValidation);
            if (modalError.textContent === SECRET_REQUIRED) hideElement(modalError);
        } else {
            secretValidation.className = 'feedback-text invalid';
            secretValidation.textContent = 'Invalid key — use letters A-Z and digits 2-7';
            showElement(secretValidation);
        }
    });

    // Search
    searchInput.addEventListener('input', renderAccounts);

    // Delete modal
    const closeDeleteModal = () => {
        deleteModalOverlay.style.display = 'none';
        deletingAccountId = null;
    };
    $('delete-cancel-btn').addEventListener('click', closeDeleteModal);
    closeOnBackdropClick(deleteModalOverlay, closeDeleteModal);
    $('delete-confirm-btn').addEventListener('click', handleDeleteAccount);

    // Export modal
    const runExport = () => runWithButtonDisabled($('export-confirm-btn'), handleExport);
    $('export-cancel-btn').addEventListener('click', closeExportModal);
    closeOnBackdropClick(exportModalOverlay, closeExportModal);
    $('export-confirm-btn').addEventListener('click', runExport);
    $('export-password-confirm').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runExport();
    });

    // Import modal
    const runImport = () => runWithButtonDisabled($('import-confirm-btn'), handleImport);
    $('import-cancel-btn').addEventListener('click', closeImportModal);
    closeOnBackdropClick(importModalOverlay, closeImportModal);
    $('import-confirm-btn').addEventListener('click', runImport);
    importPassword.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runImport();
    });
    $('restore-link-btn').addEventListener('click', openRestoreModal);
    $('restore-cancel-btn').addEventListener('click', closeRestoreModal);
    closeOnBackdropClick(restoreModalOverlay, closeRestoreModal);
    const noBackupBtn = $('restore-no-backup-btn');
    noBackupBtn.addEventListener('click', () => noBackupBtn.ariaExpanded = noBackupBtn.ariaExpanded !== 'true');
    restoreConfirmBtn.addEventListener('click', handleRestore);
    for (const input of [restorePassword, restoreNewPassphrase, restoreNewPassphraseConfirm]) {
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') handleRestore();
        });
    }
    importFile.addEventListener('change', () => {
        const file = importFile.files?.[0];
        if (file && file.name.endsWith('.json')) {
            importPasswordSection.style.display = 'block';
        } else {
            importPasswordSection.style.display = 'none';
        }
        hideElement(importError);
        hideElement(importSuccess);
    });


    // Toggle visibility buttons
    document.querySelectorAll('.toggle-visibility').forEach((btn) => {
        const targetId = btn.dataset.target;
        const input = $(targetId);
        if (!input) return;
        let pendingSelection = null;

        const captureSelection = () => {
            pendingSelection = {
                start: input.selectionStart,
                end: input.selectionEnd,
                direction: input.selectionDirection,
            };
        };

        updateVisibilityToggle(btn, input);
        input.addEventListener('input', () => updateVisibilityToggle(btn, input));
        btn.addEventListener('pointerdown', (e) => {
            captureSelection();
            e.preventDefault();
        });
        btn.addEventListener('mousedown', (e) => {
            captureSelection();
            e.preventDefault();
        });
        btn.addEventListener('click', () => {
            if (!input.value) return;
            if (!pendingSelection) captureSelection();
            setInputRevealed(input, input.type === 'password', pendingSelection);
            updateVisibilityToggle(btn, input);
            pendingSelection = null;
        });
    });

    // Help images: the expand button (or the image) shows it larger.
    document.querySelectorAll('.zoomable-figure').forEach((figure) => {
        const img = figure.querySelector('.zoomable-image');
        const btn = figure.querySelector('.image-expand-btn');
        btn.addEventListener('click', () => openImageViewer(img, btn));
        img.addEventListener('click', () => openImageViewer(img, btn));
    });
    imageViewer.addEventListener('click', () => closeImageViewer());

    initGuide();

    // Activity tracking
    document.addEventListener('click', () => touchActivity());
    document.addEventListener('keydown', (e) => {
        touchActivity();
        if (e.key !== 'Escape') return;
        if (imageViewer.style.display !== 'none') {
            closeImageViewer();
            return;
        }
        // Escape presses Cancel on the topmost open dialog, so its own clean-up runs.
        const openModal = [...document.querySelectorAll('.modal-overlay')]
            .findLast((o) => o.style.display !== 'none');
        if (openModal) {
            openModal.querySelector('.btn-secondary')?.click();
            return;
        }
        if (document.querySelector('.more-menu.open')) {
            closeAllMoreMenus();
            return;
        }
        if (settingsDropdown.style.display !== 'none') {
            settingsDropdown.style.display = 'none';
        }
    });

    // Chrome side panels often keep this document alive when "closed".
    // Lock + wipe on hide so the AES key and decrypted secrets do not
    // linger in memory. The rules, including the bounded exception while a
    // Touch ID tab is open, are in lock-policy.js.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') onPanelHide();
        else hideLockPolicy.onShow();
    });
    window.addEventListener('pagehide', onPanelHide);

    // Open external links in a new tab. The rel="noopener noreferrer" on the
    // <a> doesn't carry through when we intercept the click and call
    // window.open ourselves — the features string is what actually applies it.
    document.addEventListener('click', (e) => {
        const link = e.target.closest('a[href]');
        if (link && link.href.startsWith('http')) {
            e.preventDefault();
            window.open(link.href, '_blank', 'noopener,noreferrer');
        }
    });
}

/**
 * Initialise help tab switching.
 */
function initTabGroup(tabSelector, panelSelector) {
    const tabs = document.querySelectorAll(tabSelector);
    const panels = document.querySelectorAll(panelSelector);
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => {
                t.classList.remove('active');
                t.setAttribute('aria-selected', 'false');
            });
            panels.forEach(p => { p.style.display = 'none'; });
            tab.classList.add('active');
            tab.setAttribute('aria-selected', 'true');
            $(tab.getAttribute('aria-controls')).style.display = 'block';
        });
    });
}

function initHelpCollapsible(toggleBtnId, contentId, defaultVisible = true) {
    const toggleBtn = $(toggleBtnId);
    const collapsible = $(contentId);
    if (!toggleBtn || !collapsible) return;

    collapsible.style.display = defaultVisible ? 'block' : 'none';
    toggleBtn.textContent = defaultVisible ? 'hide' : 'show';

    toggleBtn.addEventListener('click', () => {
        const isVisible = collapsible.style.display !== 'none';
        collapsible.style.display = isVisible ? 'none' : 'block';
        toggleBtn.textContent = isVisible ? 'show' : 'hide';
    });
}

function initHelpTabs() {
    initTabGroup('.help-subtab', '.help-subtab-panel');
    initHelpCollapsible('help-toggle-btn', 'help-tabs-content', true);
    initHelpCollapsible('how-works-toggle-btn', 'how-works-content', false);
}

// ========================================
// Setup handler
// ========================================
async function handleSetup() {
    const passphrase = setupPassphraseInput.value;

    const policy = validateNewPassphrase(passphrase);
    if (!policy.ok) {
        showElement(setupError, policy.reason === 'too-short'
            ? `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
            : policy.message);
        return;
    }
    if (passphrase !== setupPassphraseConfirm.value) {
        showElement(setupError, 'Passphrases must match.');
        return;
    }

    setupBtn.disabled = true;
    setupBtn.textContent = 'Setting up...';

    const epoch = captureLockEpoch();
    try {
        const key = await setupPassphrase(passphrase);
        if (!isLockEpochCurrent(epoch)) return;
        setSessionKey(key);
        setAutoLockMinutes(settings.autoLockMinutes);
        accounts = [];
        // Clear the plaintext passphrase out of the hidden input values now
        // that it's been derived into the session key. The screen is hidden
        // by showScreen('main') but the DOM nodes (and their .value) live on.
        setupPassphraseInput.value = '';
        setupPassphraseConfirm.value = '';
        updateAllVisibilityToggles();
        showScreen('main');
        renderAccounts();
        hideLockPolicy.onUnlocked(); // re-locks if the panel was closed meanwhile

        // Offer biometric setup after first passphrase creation
        if (isLockEpochCurrent(epoch)) await promptBiometricSetup(passphrase, epoch);
    } catch (err) {
        showElement(setupError, 'Setup failed. Please try again.');
        setupBtn.disabled = false;
        validateSetup();
    }
}

// ========================================
// Unlock handler
// ========================================
// Brute-force lockout state — persisted to storage so closing the side panel
// doesn't reset the counter. Hydrated in setupLockScreen().
let failedAttempts = 0;
let lockoutUntil = 0;

/**
 * Count one failed attempt and apply the progressive lockout, reporting into
 * `errorEl`. Shared by the passphrase unlock and by restore-from-backup: both
 * accept a guessable secret, so both must throttle on the same counter —
 * otherwise restore becomes an unthrottled oracle for guessing backup
 * passwords.
 */
async function registerFailedAttempt(errorEl, wrongMessage) {
    failedAttempts++;
    // Progressive lockout: 5s after 5 failures, 30s after 10, 5min after 15
    if (failedAttempts >= 15) {
        lockoutUntil = Date.now() + 5 * 60 * 1000;
        showElement(errorEl, 'Too many failed attempts. Locked for 5 minutes.');
    } else if (failedAttempts >= 10) {
        lockoutUntil = Date.now() + 30 * 1000;
        showElement(errorEl, 'Too many failed attempts. Locked for 30 seconds.');
    } else if (failedAttempts >= 5) {
        lockoutUntil = Date.now() + 5 * 1000;
        showElement(errorEl, 'Too many failed attempts. Locked for 5 seconds.');
    } else {
        showElement(errorEl, wrongMessage);
    }
    await saveLockoutState({ failedAttempts, lockoutUntil });
}

async function handleUnlock() {
    // If the panel locks while this is waiting (see session.js, lock epoch),
    // stop: finishing would put the key and accounts back into a wiped panel.
    const epoch = captureLockEpoch();
    const passphrase = unlockPassphraseInput.value;
    if (!passphrase) return;

    // Check lockout
    const now = Date.now();
    if (now < lockoutUntil) {
        const remaining = Math.ceil((lockoutUntil - now) / 1000);
        showElement(unlockError, `Too many failed attempts. Try again in ${remaining}s.`);
        return;
    }

    unlockBtn.disabled = true;
    unlockBtn.textContent = 'Unlocking...';

    try {
        const key = await unlockWithPassphrase(passphrase);
        if (!isLockEpochCurrent(epoch)) return;
        if (!key) {
            await registerFailedAttempt(unlockError, 'Incorrect passphrase.');
            unlockBtn.disabled = false;
            unlockBtn.textContent = 'Unlock';
            return;
        }

        // Success — reset counter. Read the vault before publishing the key,
        // so a lock in between leaves nothing behind.
        failedAttempts = 0;
        lockoutUntil = 0;
        await clearLockoutState();
        const loaded = await loadAccounts(key);
        if (!isLockEpochCurrent(epoch)) return;
        setSessionKey(key);
        setAutoLockMinutes(settings.autoLockMinutes);
        accounts = loaded;
        unlockPassphraseInput.value = '';
        updateAllVisibilityToggles();
        hideElement(unlockError);
        showScreen('main');
        renderAccounts();
        hideLockPolicy.onUnlocked(); // re-locks if the panel was closed meanwhile

        // Offer biometric setup if not already configured
        const existingBiometric = await loadBiometricData();
        if (!existingBiometric && isLockEpochCurrent(epoch)) {
            await promptBiometricSetup(passphrase, epoch);
        }
    } catch (err) {
        if (isLockEpochCurrent(epoch)) showElement(unlockError, 'Failed to unlock. Please try again.');
    } finally {
        unlockBtn.disabled = false;
        unlockBtn.textContent = 'Unlock';
    }
}

// ========================================
// Biometric
// ========================================

/**
 * Configure the lock screen — show Touch ID button if biometric is set up.
 */
async function setupLockScreen() {
    const biometricData = await loadBiometricData();
    const lockSubtitle = $('lock-hero-subtitle');
    if (biometricData) {
        biometricUnlockBtn.style.display = 'flex';
        passphraseDivider.style.display = 'flex';
        unlockBtn.classList.remove('is-primary');
        if (lockSubtitle) lockSubtitle.textContent = 'Unlock your accounts with Touch ID or your passphrase.';
    } else {
        biometricUnlockBtn.style.display = 'none';
        passphraseDivider.style.display = 'none';
        unlockBtn.classList.add('is-primary');
        if (lockSubtitle) lockSubtitle.textContent = 'Enter your master passphrase to unlock your accounts.';
        unlockPassphraseInput.focus();
    }
    hideElement(biometricError);

    // Hydrate persisted lockout state so closing the panel can't reset it.
    const persisted = await loadLockoutState();
    failedAttempts = persisted.failedAttempts;
    lockoutUntil = persisted.lockoutUntil;
    const now = Date.now();
    if (now < lockoutUntil) {
        const remaining = Math.ceil((lockoutUntil - now) / 1000);
        showElement(unlockError, `Too many failed attempts. Try again in ${remaining}s.`);
    } else {
        hideElement(unlockError);
    }
}

/**
 * Prompt user to enable biometric unlock (if available and not already set up).
 */
let pendingPassphraseTimer = null;

function resetBiometricPromptUI({ showPassphraseField = false, showDontAsk = true } = {}) {
    $('biometric-passphrase-group').style.display = showPassphraseField ? 'block' : 'none';
    $('biometric-dont-ask-label').style.display = showDontAsk ? 'flex' : 'none';
    if (showPassphraseField) $('biometric-setup-passphrase').value = '';
    $('biometric-dont-ask-checkbox').checked = false;
}

function showBiometricSetupFromSettings() {
    resetBiometricPromptUI({ showPassphraseField: true, showDontAsk: false });
    biometricPromptOverlay.style.display = 'flex';
}

async function promptBiometricSetup(passphrase, epoch = captureLockEpoch()) {
    try {
        const available = await isBiometricAvailable();
        if (!available) return;

        // Check if user dismissed the prompt permanently
        const { redd2fa_biometric_dont_ask } = await browser.storage.local.get('redd2fa_biometric_dont_ask');
        if (redd2fa_biometric_dont_ask) return;

        // Locked while we were checking: don't hold the passphrase for a locked panel.
        if (!isLockEpochCurrent(epoch)) return;

        pendingPassphrase = passphrase;
        resetBiometricPromptUI({ showPassphraseField: false, showDontAsk: true });
        biometricPromptOverlay.style.display = 'flex';

        // Auto-clear passphrase from memory after 60s if user doesn't act
        if (pendingPassphraseTimer) clearTimeout(pendingPassphraseTimer);
        pendingPassphraseTimer = setTimeout(() => {
            pendingPassphrase = null;
            biometricPromptOverlay.style.display = 'none';
            pendingPassphraseTimer = null;
        }, 60_000);
    } catch {
        // Biometric not available — silently skip
    }
}

async function beginBiometricRegistration(epoch = captureLockEpoch()) {
    if (!isLockEpochCurrent(epoch)) return;
    if (isWindowsPlatform()) {
        biometricPromptOverlay.style.display = 'none';
        $('windows-hint-overlay').style.display = 'flex';
    } else {
        await performBiometricRegistration(epoch);
    }
}

/**
 * Enable Touch ID from settings — bypasses the post-unlock "don't ask again"
 * preference. Always needs the passphrase, also to re-enable a disabled credential.
 */
async function enableBiometricFromSettings() {
    if (pendingPassphrase) {
        await beginBiometricRegistration();
        return;
    }

    showBiometricSetupFromSettings();
}

/**
 * Handle biometric unlock from the lock screen.
 */
async function handleBiometricUnlock() {
    if (await needsTabWorkaroundForWebAuthn()) {
        try {
            biometricUnlockBtn.disabled = true;
            hideElement(biometricError);
            await openBiometricTab('unlock');
        } catch (err) {
            console.error('Failed to open biometric unlock tab:', err);
            biometricUnlockBtn.disabled = false;
            showElement(biometricError, 'Could not open Touch ID tab.');
        }
        return;
    }

    try {
        biometricUnlockBtn.disabled = true;
        hideElement(biometricError);

        const epoch = captureLockEpoch();
        const biometricData = await loadBiometricData();
        if (!biometricData) return;

        const passphrase = await authenticateBiometric(biometricData);
        const key = await unlockWithPassphrase(passphrase);
        if (!isLockEpochCurrent(epoch)) return;
        if (!key) {
            showElement(biometricError, 'Biometric data outdated. Please use your passphrase.');
            return;
        }

        // Successful biometric proves user presence — clear the lockout state.
        failedAttempts = 0;
        lockoutUntil = 0;
        await clearLockoutState();
        const loaded = await loadAccounts(key);
        if (!isLockEpochCurrent(epoch)) return;
        setSessionKey(key);
        setAutoLockMinutes(settings.autoLockMinutes);
        accounts = loaded;
        hideElement(biometricError);
        showScreen('main');
        renderAccounts();
        hideLockPolicy.onUnlocked();
    } catch (err) {
        showElement(biometricError, 'Touch ID failed. Try again or use your passphrase.');
    } finally {
        biometricUnlockBtn.disabled = false;
    }
}

function isWindowsPlatform() {
    return navigator.userAgent.includes('Windows');
}

function getWindowsBiometricGuidance() {
    return 'On Windows, biometric unlock may work in Edge if you use a compatible passkey provider like 1Password or Google Password Manager. If your browser only offers Windows Hello, use Chrome instead.';
}

/**
 * Build a user-facing message from a WebAuthn error. NotAllowedError covers
 * both "user cancelled" and "request timed out" — we let the user retry
 * rather than nuking the prompt.
 */
function biometricErrorMessage(err) {
    if (isWindowsPlatform()) return getWindowsBiometricGuidance();
    const name = err?.name || '';
    const message = String(err?.message || '');
    if (name === 'NotAllowedError') {
        return 'Touch ID was cancelled or timed out. Click Enable Touch ID to try again.';
    }
    if (name === 'OperationError') {
        // Chrome throws this for concurrent WebAuthn ceremonies — e.g. a
        // passkey prompt left open in another tab.
        return 'Another passkey prompt is already open. Finish or cancel it, then try again.';
    }
    if (name === 'InvalidStateError') {
        return 'A Touch ID credential already exists for this extension. Remove old Phone-Free 2FA passkeys in your OS or browser settings, then try again.';
    }
    if (message.includes('PRF')) {
        return 'Your browser does not support secure biometric unlock (PRF). Touch ID is unavailable.';
    }
    return 'Biometric setup failed. If this persists, remove old Phone-Free 2FA passkeys in your OS/browser settings.';
}

// =================================================================
// Biometric tab workaround (Chrome side panel)
// =================================================================
// Chrome doesn't show WebAuthn prompts from side panels or action popups —
// the navigator.credentials API call just hangs silently. When we detect we
// aren't in a regular tab, we pop a dedicated tab (biometric-tab.html) that
// does the ceremony in a working context and reports back via runtime
// messaging.

let biometricTab = null;        // { id, mode: 'setup' | 'unlock' }
let biometricTabRemoveListener = null;

async function needsTabWorkaroundForWebAuthn() {
    // If we're already in a regular tab, WebAuthn works inline — don't pop another.
    try {
        if (browser.tabs?.getCurrent) {
            const tab = await browser.tabs.getCurrent();
            if (tab) return false;
        }
    } catch { /* ignore */ }
    return true;
}

async function openBiometricTab(mode) {
    if (biometricTab) {
        // Focus the existing tab rather than spawn a duplicate. If the tracked
        // tab is gone (closed before our onRemoved handler ran, or some other
        // race), clear the stale state and fall through to creating a new tab
        // — otherwise the user's first click after such a race would silently
        // no-op and they'd have to click again.
        try {
            await browser.tabs.update(biometricTab.id, { active: true });
            return;
        } catch {
            clearBiometricTab();
        }
    }
    const url = browser.runtime.getURL(`biometric-tab.html?mode=${mode}`);
    const tab = await browser.tabs.create({ url, active: true });
    biometricTab = { id: tab.id, mode, epoch: captureLockEpoch() };
    biometricTabRemoveListener = (closedId) => {
        if (biometricTab && closedId === biometricTab.id) {
            handleBiometricTabClosedUnexpectedly();
        }
    };
    try { browser.tabs.onRemoved.addListener(biometricTabRemoveListener); }
    catch { /* ignore */ }
}

function clearBiometricTab() {
    if (biometricTabRemoveListener) {
        try { browser.tabs.onRemoved.removeListener(biometricTabRemoveListener); }
        catch { /* ignore */ }
        biometricTabRemoveListener = null;
    }
    biometricTab = null;
    // The ceremony is over: if the panel was closed meanwhile, lock now.
    hideLockPolicy.onCeremonyEnd();
}

function handleBiometricTabClosedUnexpectedly() {
    const mode = biometricTab?.mode;
    clearBiometricTab();
    if (mode === 'setup') {
        pendingPassphrase = null;
        if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
        $('biometric-setup-passphrase').value = '';
        biometricPromptOverlay.style.display = 'none';
        showToast('Touch ID setup cancelled.');
    } else if (mode === 'unlock') {
        biometricUnlockBtn.disabled = false;
        hideElement(biometricError);
    }
}

/**
 * True only for the tab we opened for the current WebAuthn ceremony.
 * Fail closed: no tracked tab, missing sender.tab, or ID mismatch → reject.
 */
function isTrustedBiometricSender(sender) {
    if (!biometricTab || sender?.tab?.id !== biometricTab.id) return false;
    if (sender.url) {
        const extensionOrigin = browser.runtime.getURL('');
        if (!sender.url.startsWith(extensionOrigin)) return false;
    }
    return true;
}

function initBiometricMessaging() {
    if (!browser.runtime?.onMessage) return;
    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (!message?.type) return;
        // Defence in depth: only honour messages from our currently-tracked tab.
        // Stay silent rather than answering 'unauthorized': with the panel open
        // in two windows, the first response wins, and a refusal from the
        // panel that didn't open the tab would beat the real answer.
        if (!isTrustedBiometricSender(sender)) return;

        switch (message.type) {
            case 'biometric-setup-request-passphrase':
                // Hand off the passphrase but keep it until the tab confirms
                // success/failure — that way the tab's "Try again" button works
                // without forcing the user to re-unlock.
                if (pendingPassphrase) sendResponse({ passphrase: pendingPassphrase });
                else sendResponse({ error: 'no-pending' });
                return false; // synchronous response

            case 'biometric-setup-done':
                pendingPassphrase = null;
                if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
                biometricPromptOverlay.style.display = 'none';
                clearBiometricTab();
                showToast(message.reEnabled ? 'Touch ID re-enabled!' : 'Touch ID enabled!');
                updateBiometricToggle();
                return;

            case 'biometric-setup-failed':
                // The tab is still open and offering its own retry. Surface a
                // toast in the side panel but don't tear down state — the tab
                // will message us again on success or be closed by the user.
                showToast(message.error || 'Touch ID setup failed.');
                return;

            case 'biometric-unlock-result':
                handleBiometricUnlockResult(message, biometricTab.epoch);
                return;
        }
    });
}

async function handleBiometricUnlockResult(message, epoch) {
    clearBiometricTab();
    biometricUnlockBtn.disabled = false;
    // The panel locked again after this Touch ID tab was opened: ignore its result.
    if (!isLockEpochCurrent(epoch)) return;

    if (message.error) {
        showElement(biometricError, message.error);
        return;
    }
    if (!message.passphrase) {
        showElement(biometricError, 'Biometric authentication failed.');
        return;
    }

    try {
        const key = await unlockWithPassphrase(message.passphrase);
        if (!isLockEpochCurrent(epoch)) return;
        if (!key) {
            showElement(biometricError, 'Biometric data outdated. Please use your passphrase.');
            return;
        }
        failedAttempts = 0;
        lockoutUntil = 0;
        await clearLockoutState();
        const loaded = await loadAccounts(key);
        if (!isLockEpochCurrent(epoch)) return;
        setSessionKey(key);
        setAutoLockMinutes(settings.autoLockMinutes);
        accounts = loaded;
        hideElement(biometricError);
        showScreen('main');
        renderAccounts();
        hideLockPolicy.onUnlocked();
    } catch {
        showElement(biometricError, 'Failed to unlock. Please try again.');
    }
}

/**
 * Perform the actual biometric registration (WebAuthn credential creation + PRF).
 * If a previously disabled credential exists, try to reuse it first.
 *
 * The Enable / Not now buttons are disabled for the duration of the call so a
 * second click can't start a parallel WebAuthn ceremony (which Chrome rejects
 * with NotAllowedError, surfacing as a confusing "setup failed" toast).
 */
async function performBiometricRegistration(epoch = captureLockEpoch()) {
    // Nothing to wrap (the 60 s hold ran out): ask for the passphrase again.
    const passphrase = pendingPassphrase;
    if (!passphrase) {
        showBiometricSetupFromSettings();
        return;
    }
    if (await needsTabWorkaroundForWebAuthn()) {
        if (!isLockEpochCurrent(epoch)) return;
        try {
            await openBiometricTab('setup');
            biometricPromptOverlay.style.display = 'none';
            showToast('Touch ID setup opened in a new tab.');
        } catch (err) {
            console.error('Failed to open biometric setup tab:', err);
            showToast('Could not open Touch ID setup tab.');
        }
        return;
    }

    const enableBtn = $('biometric-enable-btn');
    const skipBtn = $('biometric-skip-btn');
    const originalEnableText = enableBtn.textContent;
    enableBtn.disabled = true;
    skipBtn.disabled = true;
    enableBtn.textContent = 'Waiting for Touch ID…';

    try {
        // Check for existing (disabled) credential we can reuse
        const existing = await loadBiometricDataRaw();
        if (existing?.disabled && existing.credentialId) {
            try {
                // If the old passkey still works, wrap the passphrase under it again.
                const rewrapped = await rewrapBiometric(existing, passphrase);
                if (!isLockEpochCurrent(epoch)) return;
                await saveBiometricData(rewrapped);
                pendingPassphrase = null;
                if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
                biometricPromptOverlay.style.display = 'none';
                showToast('Touch ID re-enabled!');
                updateBiometricToggle();
                return;
            } catch {
                // Old credential failed — fall through to create a new one
                console.log('Existing credential could not be reused, creating new one.');
            }
        }

        const data = await registerBiometric(passphrase);
        if (!isLockEpochCurrent(epoch)) return;
        await saveBiometricData(data);
        pendingPassphrase = null;
        if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
        $('biometric-setup-passphrase').value = '';
        biometricPromptOverlay.style.display = 'none';
        showToast('Touch ID enabled!');
        updateBiometricToggle();
    } catch (err) {
        console.error('Biometric registration failed:', err);
        // Recoverable: user just needs to retry. Don't tear down the prompt.
        //   NotAllowedError  → user cancelled or timed out
        //   OperationError   → another passkey ceremony was already pending
        const recoverable = err?.name === 'NotAllowedError' || err?.name === 'OperationError';
        if (!recoverable) {
            // Real failure — clear the held passphrase and close the prompt.
            pendingPassphrase = null;
            if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
            biometricPromptOverlay.style.display = 'none';
        }
        // On recoverable errors we keep the overlay open and the pending
        // passphrase alive so the user can press Enable Touch ID again
        // without re-unlocking.
        showToast(biometricErrorMessage(err));
    } finally {
        enableBtn.disabled = false;
        skipBtn.disabled = false;
        enableBtn.textContent = originalEnableText;
    }
}

/**
 * Register biometric listeners.
 */
function initBiometricListeners() {
    initBiometricMessaging();
    biometricUnlockBtn.addEventListener('click', handleBiometricUnlock);

    $('biometric-enable-btn').addEventListener('click', async () => {
        const enableBtn = $('biometric-enable-btn');
        if (enableBtn.disabled) return;
        const epoch = captureLockEpoch();
        if (!pendingPassphrase) {
            const entered = $('biometric-setup-passphrase').value;
            if (!entered) {
                showToast('Please enter your passphrase.');
                return;
            }
            enableBtn.disabled = true;
            let key;
            try {
                key = await unlockWithPassphrase(entered);
            } finally {
                enableBtn.disabled = false;
            }
            // Verification is deliberately slow (600k PBKDF2 rounds). If the
            // panel locked while it ran, the lock already wiped every field —
            // putting the master passphrase back now would undo that.
            if (!isLockEpochCurrent(epoch)) return;
            if (!key) {
                showToast('Incorrect passphrase.');
                return;
            }
            pendingPassphrase = entered;
            $('biometric-setup-passphrase').value = '';
            $('biometric-passphrase-group').style.display = 'none';
        }

        await beginBiometricRegistration(epoch);
    });
    $('biometric-setup-passphrase').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') $('biometric-enable-btn').click();
    });

    // Windows hint buttons
    $('windows-hint-proceed-btn').addEventListener('click', async () => {
        $('windows-hint-overlay').style.display = 'none';
        await performBiometricRegistration();
    });

    $('windows-hint-cancel-btn').addEventListener('click', () => {
        $('windows-hint-overlay').style.display = 'none';
        pendingPassphrase = null;
        if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
    });

    $('biometric-skip-btn').addEventListener('click', async () => {
        if ($('biometric-dont-ask-checkbox').checked) {
            await browser.storage.local.set({ redd2fa_biometric_dont_ask: true });
        }
        // Don't keep the master passphrase in memory once the offer is declined.
        // Enabling Touch ID from Settings later asks for it again.
        pendingPassphrase = null;
        if (pendingPassphraseTimer) { clearTimeout(pendingPassphraseTimer); pendingPassphraseTimer = null; }
        $('biometric-setup-passphrase').value = '';
        biometricPromptOverlay.style.display = 'none';
    });

    biometricToggleBtn.addEventListener('click', async () => {
        const biometricData = await loadBiometricData();
        if (biometricData) {
            await disableBiometric();
            showToast('Touch ID disabled.');
            updateBiometricToggle();
        } else {
            await enableBiometricFromSettings();
        }
    });
}

/**
 * Update the biometric toggle button text in settings.
 */
async function updateBiometricToggle() {
    try {
        const available = await isBiometricAvailable();
        if (!available) {
            biometricToggleBtn.style.display = 'none';
            return;
        }
        const biometricData = await loadBiometricData();
        biometricToggleBtn.style.display = 'block';
        biometricToggleBtn.textContent = biometricData ? 'Disable Touch ID' : 'Enable Touch ID';
        if (biometricData) {
            biometricToggleBtn.classList.add('settings-action-danger');
        } else {
            biometricToggleBtn.classList.remove('settings-action-danger');
        }
    } catch {
        biometricToggleBtn.style.display = 'none';
    }
}

// ========================================
// Account rendering
// ========================================
async function renderAccounts() {
    const query = searchInput.value.toLowerCase().trim();
    const filtered = query
        ? accounts.filter(a =>
            a.issuer.toLowerCase().includes(query) ||
            a.accountName.toLowerCase().includes(query)
        )
        : accounts;

    if (accounts.length === 0) {
        accountList.style.display = 'none';
        emptyState.style.display = 'block';
        return;
    }

    accountList.style.display = 'block';
    emptyState.style.display = 'none';

    if (filtered.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'search-empty';
        empty.textContent = 'No matching accounts';
        accountList.replaceChildren(empty);
        return;
    }

    // Generate all codes in parallel (async Web Crypto)
    const epoch = captureLockEpoch();
    const codes = await Promise.all(
        filtered.map(a => generateTOTP(a.secret, a.digits, a.period, a.algorithm))
    );
    if (!isLockEpochCurrent(epoch)) return; // locked meanwhile: render nothing

    const fragment = document.createDocumentFragment();
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const circumference = 2 * Math.PI * 10;

    filtered.forEach((account, i) => {
        const formattedCode = formatCode(codes[i]);

        const card = document.createElement('div');
        card.className = 'account-card';
        card.dataset.id = account.id;
        card.title = 'Click to copy code';

        // Account actions
        const actions = document.createElement('div');
        actions.className = 'account-actions';

        const more = document.createElement('div');
        more.className = 'account-more';
        const moreBtn = document.createElement('button');
        moreBtn.className = 'more-btn';
        moreBtn.dataset.id = account.id;
        moreBtn.title = 'More options';
        moreBtn.textContent = '⋮';
        const menu = document.createElement('div');
        menu.className = 'more-menu';
        menu.dataset.id = account.id;

        const editBtn = document.createElement('button');
        editBtn.className = 'more-menu-item edit-btn';
        editBtn.dataset.id = account.id;
        editBtn.textContent = 'Edit';

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'more-menu-item delete-btn';
        deleteBtn.dataset.id = account.id;
        deleteBtn.textContent = 'Delete';
        menu.append(editBtn, deleteBtn);
        more.append(moreBtn, menu);
        actions.append(more);

        // Info
        const info = document.createElement('div');
        info.className = 'account-info';
        const issuerEl = document.createElement('div');
        issuerEl.className = 'account-issuer';
        issuerEl.textContent = accountLabel(account) || 'Unknown';
        info.appendChild(issuerEl);

        // Code section
        const codeSection = document.createElement('div');
        codeSection.className = 'account-code-section';
        const codeSpan = document.createElement('span');
        codeSpan.className = 'account-code';
        codeSpan.dataset.accountId = account.id;
        codeSpan.textContent = formattedCode;

        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'progress-ring');
        svg.setAttribute('viewBox', '0 0 26 26');
        const track = document.createElementNS(SVG_NS, 'circle');
        track.setAttribute('class', 'progress-ring__track');
        track.setAttribute('cx', '13');
        track.setAttribute('cy', '13');
        track.setAttribute('r', '10');
        const fill = document.createElementNS(SVG_NS, 'circle');
        fill.setAttribute('class', 'progress-ring__fill');
        fill.setAttribute('cx', '13');
        fill.setAttribute('cy', '13');
        fill.setAttribute('r', '10');
        fill.setAttribute('stroke-dasharray', String(circumference));
        fill.setAttribute('stroke-dashoffset', '0');
        fill.dataset.accountId = account.id;
        const text = document.createElementNS(SVG_NS, 'text');
        text.setAttribute('class', 'progress-ring__text');
        text.setAttribute('x', '13');
        text.setAttribute('y', '13');
        text.dataset.accountId = account.id;
        svg.append(track, fill, text);

        const copyBtn = document.createElement('button');
        copyBtn.className = 'account-copy-btn';
        copyBtn.dataset.id = account.id;
        copyBtn.title = 'Copy code';
        copyBtn.setAttribute('aria-label', 'Copy code');
        copyBtn.innerHTML = COPY_ICON;

        codeSection.append(codeSpan, svg, copyBtn);

        card.append(info, codeSection, actions);
        fragment.appendChild(card);
    });
    accountList.replaceChildren(fragment);

    // Attach click handlers
    accountList.querySelectorAll('.account-card').forEach((card) => {
        card.addEventListener('click', (e) => {
            const target = e.target;
            // Don't copy if clicking row action buttons or menus
            if (target.closest('.account-actions') || target.closest('.account-copy-btn')) return;
            const id = card.dataset.id;
            copyCode(id, card);
        });
    });

    accountList.querySelectorAll('.account-copy-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.dataset.id;
            const card = btn.closest('.account-card');
            if (card) copyCode(id, card);
        });
    });

    accountList.querySelectorAll('.edit-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.dataset.id;
            closeAllMoreMenus();
            openAccountModal(id);
        });
    });

    // Ellipsis menu toggle
    accountList.querySelectorAll('.more-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.dataset.id;
            // Close any other open menus
            accountList.querySelectorAll('.more-menu.open').forEach(m => {
                if (m.dataset.id !== id) m.classList.remove('open');
            });
            const menu = accountList.querySelector(`.more-menu[data-id="${id}"]`);
            if (menu) menu.classList.toggle('open');
        });
    });

    accountList.querySelectorAll('.delete-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.dataset.id;
            closeAllMoreMenus();
            openDeleteModal(id);
        });
    });

    updateProgressRings();
}

function closeAllMoreMenus() {
    document.querySelectorAll('.more-menu.open').forEach(m => m.classList.remove('open'));
}

// Close menus when clicking outside
document.addEventListener('click', () => closeAllMoreMenus());

// ========================================
// TOTP refresh loop
// ========================================
function startTOTPRefresh() {
    stopTOTPRefresh();
    totpInterval = setInterval(() => {
        updateCodes();
        updateProgressRings();
    }, 1000);
}

function stopTOTPRefresh() {
    if (totpInterval) {
        clearInterval(totpInterval);
        totpInterval = null;
    }
}

// Track last known TOTP counter per account to detect period rollovers
const lastCounters = new Map();

async function updateCodes() {
    const nowSec = Math.floor(Date.now() / 1000);
    const elements = accountList.querySelectorAll('.account-code');
    for (const el of elements) {
        const account = accounts.find(a => a.id === el.dataset.accountId);
        if (!account) continue;
        const period = account.period || 30;
        const counter = Math.floor(nowSec / period);

        // Only regenerate when the counter changes
        if (lastCounters.get(account.id) === counter) continue;
        lastCounters.set(account.id, counter);

        const epoch = captureLockEpoch();
        const code = await generateTOTP(account.secret, account.digits || 6, period, account.algorithm || 'SHA1');
        if (!isLockEpochCurrent(epoch)) return;
        el.textContent = formatCode(code);
    }
}

function updateProgressRings() {
    accountList.querySelectorAll('.progress-ring__fill').forEach((circle) => {
        const account = accounts.find(a => a.id === circle.dataset.accountId);
        const period = account?.period || 30;
        const remaining = getRemainingSeconds(period);
        const circumference = 2 * Math.PI * 10;
        const progress = remaining / period;
        const offset = circumference * (1 - progress);

        circle.style.strokeDashoffset = String(offset);

        // Color based on remaining time
        if (remaining <= 5) {
            circle.style.stroke = 'var(--ring-critical)';
        } else if (remaining <= 10) {
            circle.style.stroke = 'var(--ring-warn)';
        } else {
            circle.style.stroke = '';
        }
    });

    accountList.querySelectorAll('.progress-ring__text').forEach((text) => {
        const account = accounts.find(a => a.id === text.dataset.accountId);
        const period = account?.period || 30;
        const remaining = getRemainingSeconds(period);
        text.textContent = String(remaining);
    });
}

// ========================================
// Clipboard
// ========================================
let clipboardClearTimer = null;

/**
 * Schedule the clipboard to be wiped after the user's configured delay.
 * Cancels any previously scheduled clear so back-to-back copies extend
 * the lifetime of the most recent code rather than stacking timers.
 */
function scheduleClipboardClear() {
    const seconds = Number(settings?.clipboardClearSeconds);
    const delayMs = (Number.isFinite(seconds) && seconds > 0 ? seconds : 30) * 1000;
    if (clipboardClearTimer) clearTimeout(clipboardClearTimer);
    clipboardClearTimer = setTimeout(() => {
        clipboardClearTimer = null;
        navigator.clipboard.writeText('').catch(() => { });
    }, delayMs);
}

/**
 * Fire the scheduled clear immediately (and cancel the pending timer).
 * Called when the panel becomes hidden — its timer would otherwise die
 * with the page and leave the code on the clipboard indefinitely.
 *
 * Note: the write is async; the browser is unlikely to settle the promise
 * if the page is being torn down. This is a best-effort flush.
 */
function flushClipboardClear() {
    if (!clipboardClearTimer) return;
    clearTimeout(clipboardClearTimer);
    clipboardClearTimer = null;
    navigator.clipboard.writeText('').catch(() => { });
}

async function copyCode(accountId, cardElement) {
    const account = accounts.find(a => a.id === accountId);
    if (!account) return;

    const epoch = captureLockEpoch();
    const code = await generateTOTP(account.secret, account.digits, account.period, account.algorithm);
    // A lock while the code was being generated has already flushed the
    // clipboard, and it found nothing scheduled. Writing now would leave a
    // live code behind in a panel the user has closed.
    if (!isLockEpochCurrent(epoch)) return;

    try {
        await navigator.clipboard.writeText(code);
        if (!isLockEpochCurrent(epoch)) {
            // Locked between the check above and the write landing. Await the
            // clear: copyCode must not return while a live code is still on
            // the clipboard of a panel the user has closed.
            await navigator.clipboard.writeText('').catch(() => { });
            return;
        }
        flashCopyButton(cardElement?.querySelector('.account-copy-btn'));
        cardElement.classList.add('copied');
        setTimeout(() => cardElement.classList.remove('copied'), 600);
        scheduleClipboardClear();
    } catch {
        showToast('Failed to copy');
    }
}

// ========================================
// Account Modal
// ========================================
function openAccountModal(editId) {
    editingAccountId = editId || null;
    resetModal();

    if (editId) {
        const account = accounts.find(a => a.id === editId);
        if (!account) return;
        modalTitle.textContent = 'Edit Account';
        manualLabel.value = accountLabel(account);
        manualSecret.value = account.secret;
        // Copy button only makes sense in edit mode (migration flow) —
        // in add mode the user just pasted the secret themselves.
        copySecretBtn.style.display = 'flex';
        copySecretBtn.parentElement.classList.add('has-copy');
    } else {
        modalTitle.textContent = 'Add Account';
    }

    updateAllVisibilityToggles();
    accountModalOverlay.style.display = 'flex';
    manualLabel.focus();
}

function closeAccountModal() {
    accountModalOverlay.style.display = 'none';
    resetModal();
}

function resetModal() {
    manualLabel.value = '';
    manualSecret.value = '';
    manualSecret.type = 'password';
    copySecretBtn.style.display = 'none';
    copySecretBtn.parentElement.classList.remove('has-copy');
    updateAllVisibilityToggles();
    hideElement(secretValidation);
    hideElement(modalError);
}

async function handleSaveAccount() {
    if (modalSaveBtn.disabled) return;
    modalSaveBtn.disabled = true;
    try {
        // Editing keeps the account's algorithm / digits / period — see accounts.js.
        const existing = editingAccountId ? accounts.find(a => a.id === editingAccountId) : null;
        await saveAccountFromInputs(manualLabel.value, manualSecret.value, existing, {
            showError: (message) => showElement(modalError, message),
            onSaved: closeAccountModal,
        });
    } finally {
        modalSaveBtn.disabled = false;
    }
}

/**
 * Validate a name and secret key, then add the account (or update `existing`).
 * Shared by the Add/Edit dialog and the form in the Microsoft steps.
 * `onSaved` runs once it is stored, before the list is redrawn. True if saved.
 */
async function saveAccountFromInputs(rawLabel, rawSecret, existing, { showError, onSaved }) {
    const key = getSessionKey();
    if (!key) return false;

    const label = rawLabel.trim();
    const secret = rawSecret.trim();

    if (!label) {
        showError(LABEL_REQUIRED);
        return false;
    }
    if (!secret || !validateBase32(secret)) {
        showError(SECRET_REQUIRED);
        return false;
    }

    const account = accountFromForm(existing || null, { id: generateId(), label, secret });

    const isEditing = Boolean(existing);
    const next = isEditing
        ? accounts.map(a => (a.id === existing.id ? account : a))
        : [...accounts, account];

    try {
        if (!await persistAccounts(next)) return false;
    } catch {
        showError('Could not save. Please try again.');
        return false;
    }
    onSaved?.();
    renderAccounts();
    updateTopBarBackupBadge();
    showToast(isEditing ? 'Account updated' : 'Account added');
    return true;
}

// ========================================
// Delete
// ========================================
let deletingAccountId = null;

function openDeleteModal(id) {
    const account = accounts.find(a => a.id === id);
    if (!account) return;
    deletingAccountId = id;
    const issuer = (account.issuer || '').trim();
    const accountName = (account.accountName || '').trim();
    deleteAccountName.textContent = issuer && accountName && issuer !== accountName
        ? `${issuer} — ${accountName}`
        : issuer || accountName || 'Unknown';
    deleteModalOverlay.style.display = 'flex';
}

async function handleDeleteAccount() {
    if (!deletingAccountId) return;
    const key = getSessionKey();
    if (!key) return;

    try {
        if (!await persistAccounts(accounts.filter(a => a.id !== deletingAccountId))) return;
    } catch {
        showToast('Could not delete. Please try again.');
        return;
    }
    deleteModalOverlay.style.display = 'none';
    deletingAccountId = null;
    renderAccounts();
    updateTopBarBackupBadge();
    showToast('Account deleted');
}

// ========================================
// Change Passphrase
// ========================================
function openChangePassphraseModal() {
    $('current-passphrase').value = '';
    $('new-passphrase').value = '';
    $('new-passphrase-confirm').value = '';
    hideElement($('change-passphrase-error'));
    $('change-passphrase-overlay').style.display = 'flex';
    $('current-passphrase').focus();
}

function closeChangePassphraseModal() {
    $('current-passphrase').value = '';
    $('new-passphrase').value = '';
    $('new-passphrase-confirm').value = '';
    hideElement($('change-passphrase-error'));
    $('change-passphrase-overlay').style.display = 'none';
}

async function handleChangePassphrase() {
    // Checking the current passphrase takes a moment. If the panel locks in
    // that time, `accounts` is wiped — re-encrypting it would save an EMPTY
    // vault under the new passphrase. So: work from a snapshot, and stop if a
    // lock happened. (Found by Konrad Kollnig, PR #7.)
    const epoch = captureLockEpoch();
    const snapshot = accounts.map(a => ({ ...a }));
    const current = $('current-passphrase').value;
    const newPw = $('new-passphrase').value;
    const newPwConfirm = $('new-passphrase-confirm').value;
    const errorEl = $('change-passphrase-error');

    if (!current) {
        showElement(errorEl, 'Please enter your current passphrase.');
        return;
    }

    // Verify current passphrase
    const key = await unlockWithPassphrase(current);
    if (!isLockEpochCurrent(epoch)) return;
    if (!key) {
        showElement(errorEl, 'Current passphrase is incorrect.');
        return;
    }

    const policy = validateNewPassphrase(newPw);
    if (!policy.ok) {
        showElement(errorEl, policy.reason === 'too-short'
            ? `New passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
            : policy.message);
        return;
    }
    if (newPw !== newPwConfirm) {
        showElement(errorEl, 'New passphrases do not match.');
        return;
    }

    try {
        const newKey = await changePassphrase(snapshot, newPw);

        // Clear biometric data — it wraps the old passphrase. Do this even if
        // the panel locked while the vault was being written.
        await clearBiometricData().catch(err => console.error('Failed to clear old biometric data:', err));

        if (!isLockEpochCurrent(epoch)) return; // changed and saved; stay locked
        setSessionKey(newKey);
        hideLockPolicy.onUnlocked(); // re-locks if the panel was closed meanwhile

        closeChangePassphraseModal();
        updateBiometricToggle();
        showToast('Passphrase changed successfully');
    } catch (err) {
        if (handleStaleVault(err) || !isLockEpochCurrent(epoch)) return;
        showElement(errorEl, 'Failed to change passphrase. Please try again.');
    }
}

// ========================================
// Export
// ========================================
function openExportModal() {
    exportPassword.value = '';
    exportPasswordConfirm.value = '';
    hideElement(exportError);
    // Reset to encrypted format
    const encryptedRadio = document.querySelector('input[name="export-format"][value="encrypted"]');
    if (encryptedRadio) encryptedRadio.checked = true;
    $('export-password-section').style.display = 'block';
    $('export-plain-section').style.display = 'none';
    exportModalOverlay.style.display = 'flex';
}

/**
 * Close a modal when the backdrop is clicked. Only when both press and
 * release landed on the backdrop: dragging from a field onto the backdrop (or
 * from the backdrop into the dialog) fires a click on the overlay too, and
 * must not throw away what was typed.
 */
function closeOnBackdropClick(overlay, close) {
    let pressedOnBackdrop = false;
    let releasedOnBackdrop = false;
    overlay.addEventListener('mousedown', (e) => {
        pressedOnBackdrop = e.target === overlay;
        releasedOnBackdrop = false;
    });
    overlay.addEventListener('mouseup', (e) => {
        releasedOnBackdrop = e.target === overlay;
    });
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay && pressedOnBackdrop && releasedOnBackdrop) close();
        pressedOnBackdrop = false;
        releasedOnBackdrop = false;
    });
}

function closeExportModal() {
    exportPassword.value = '';
    exportPasswordConfirm.value = '';
    hideElement(exportError);
    exportModalOverlay.style.display = 'none';
}

async function handleExport() {
    const format = document.querySelector('input[name="export-format"]:checked')?.value || 'encrypted';

    if (format === 'plain') {
        // Plain text URI export
        const uris = accounts.map(a => buildOtpauthURI(a)).join('\n');
        downloadFile(uris, `redd-2fa-uris-${dateStamp()}.txt`, 'text/plain');
        closeExportModal();
        showToast('Plain text URIs exported');
        return;
    }

    // Encrypted export
    const pw = exportPassword.value;
    const pwConfirm = exportPasswordConfirm.value;

    // Same rules as the master passphrase: the backup file is an offline
    // copy of every secret, and nothing rate-limits guesses against it.
    const policy = validateNewPassphrase(pw);
    if (!policy.ok) {
        showElement(exportError, policy.reason === 'too-short'
            ? `Password must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
            : policy.message);
        return;
    }
    if (pw !== pwConfirm) {
        showElement(exportError, 'Passwords do not match.');
        return;
    }

    try {
        // Full account parameters are kept — see backup.js for the format.
        const epoch = captureLockEpoch();
        const exportData = await createBackup(accounts, pw);
        if (!isLockEpochCurrent(epoch)) return;

        downloadFile(
            JSON.stringify(exportData, null, 2),
            `redd-2fa-backup-${dateStamp()}.json`,
            'application/json'
        );

        // Save backup fingerprint so we can detect future changes
        await saveBackupFingerprint(accounts);
        $('backup-badge').style.display = 'none';
        updateTopBarBackupBadge();

        closeExportModal();
        showToast('Backup exported');
    } catch {
        showElement(exportError, 'Export failed.');
    }
}



// ========================================
// Restore from backup (lock screen)
// ========================================

/** Clear every secret this modal holds out of the DOM. */
function resetRestoreModal() {
    restoreFile.value = '';
    restorePassword.value = '';
    restoreNewPassphrase.value = '';
    restoreNewPassphraseConfirm.value = '';
    restoreConfirmCheckbox.checked = false;
    $('restore-no-backup-btn').ariaExpanded = 'false';
    hideElement(restoreError);
}

function openRestoreModal() {
    resetRestoreModal();
    restoreModalOverlay.style.display = 'flex';
}

function closeRestoreModal() {
    resetRestoreModal();
    restoreModalOverlay.style.display = 'none';
}

/**
 * Restore from an encrypted backup while locked out of the vault.
 *
 * This is the only path that destroys a vault. It is reachable without the
 * master passphrase by necessity — it exists for the case where that
 * passphrase is gone — so the backup password plus an explicit confirmation
 * are what stand in for it, and failures feed the same lockout as unlocking.
 */
async function handleRestore() {
    // Enter in the fields calls this directly, so a second Enter while a
    // restore is running must not start another one.
    if (restoreConfirmBtn.disabled) return;
    hideElement(restoreError);

    const now = Date.now();
    if (now < lockoutUntil) {
        const remaining = Math.ceil((lockoutUntil - now) / 1000);
        showElement(restoreError, `Too many failed attempts. Try again in ${remaining}s.`);
        return;
    }

    const file = restoreFile.files?.[0];
    if (!file) {
        showElement(restoreError, 'Please select a backup file.');
        return;
    }
    const backupPassword = restorePassword.value;
    if (!backupPassword) {
        showElement(restoreError, 'Please enter the backup password.');
        return;
    }

    const newPassphrase = restoreNewPassphrase.value;
    const policy = validateNewPassphrase(newPassphrase);
    if (!policy.ok) {
        showElement(restoreError, policy.reason === 'too-short'
            ? `New passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
            : policy.message);
        return;
    }
    if (newPassphrase !== restoreNewPassphraseConfirm.value) {
        showElement(restoreError, 'New passphrases must match.');
        return;
    }
    if (!restoreConfirmCheckbox.checked) {
        showElement(restoreError, 'Please confirm that the stored accounts will be erased.');
        return;
    }

    const originalLabel = restoreConfirmBtn.textContent;
    restoreConfirmBtn.disabled = true;
    restoreConfirmBtn.textContent = 'Restoring\u2026';
    const epoch = captureLockEpoch();
    try {
        let data;
        try {
            data = JSON.parse(await readImportFile(file));
        } catch {
            showElement(restoreError, 'Not a Phone-Free 2FA backup file.');
            return;
        }
        if (!isEncryptedBackup(data)) {
            showElement(restoreError, 'Restoring needs an encrypted Phone-Free 2FA backup.');
            return;
        }

        let restored;
        try {
            restored = await readBackup(data, backupPassword);
        } catch (err) {
            if (err?.code === 'wrong-password') {
                await registerFailedAttempt(restoreError, 'Wrong password or corrupted backup.');
            } else {
                showElement(restoreError, err?.code === 'too-new'
                    ? 'This backup was made by a newer version of Phone-Free 2FA. Please update the extension first.'
                    : 'Invalid backup file format.');
            }
            return;
        }

        const key = await replaceVault(newPassphrase, restored.map(a => ({ id: generateId(), ...a })));

        // The old credential wraps the passphrase that has just been replaced.
        // Clear it even if the panel locked while the vault was being written.
        await clearBiometricData().catch(err => console.error('Failed to clear old biometric data:', err));

        failedAttempts = 0;
        lockoutUntil = 0;
        await clearLockoutState();

        // Read the vault before publishing the key, so a lock in between
        // leaves nothing behind — as in the passphrase unlock path.
        const loaded = await loadAccounts(key);
        if (!isLockEpochCurrent(epoch)) return; // restored and saved; stay locked

        setSessionKey(key);
        setAutoLockMinutes(settings.autoLockMinutes);
        accounts = loaded;
        // The file just restored from is by definition a current backup.
        await saveBackupFingerprint(accounts);

        closeRestoreModal();
        updateAllVisibilityToggles();
        showScreen('main');
        renderAccounts();
        updateTopBarBackupBadge();
        hideLockPolicy.onUnlocked(); // re-locks if the panel was closed meanwhile
        // Firefox has no Touch ID, so do not send people looking for it.
        showToast(await isBiometricAvailable()
            ? 'Backup restored. Set up Touch ID again from Settings.'
            : 'Backup restored.');
    } catch {
        showElement(restoreError, 'Restore failed. Please try again.');
    } finally {
        restoreConfirmBtn.disabled = false;
        restoreConfirmBtn.textContent = originalLabel;
    }
}

// ========================================
// Import
// ========================================
function openImportModal() {
    importFile.value = '';
    importPassword.value = '';
    importPasswordSection.style.display = 'none';
    hideElement(importError);
    hideElement(importSuccess);
    importModalOverlay.style.display = 'flex';
}

function closeImportModal() {
    importFile.value = '';
    importPassword.value = '';
    importPasswordSection.style.display = 'none';
    hideElement(importError);
    hideElement(importSuccess);
    importModalOverlay.style.display = 'none';
}

async function handleImport() {
    const file = importFile.files?.[0];
    if (!file) {
        showElement(importError, 'Please select a file.');
        return;
    }

    const key = getSessionKey();
    if (!key) return;

    let skipped = 0;
    try {
        const text = await readImportFile(file);

        if (file.name.endsWith('.json')) {
            // Encrypted backup
            const data = JSON.parse(text);

            if (isEncryptedBackup(data)) {
                const pw = importPassword.value;
                if (!pw) {
                    showElement(importError, 'Please enter the backup password.');
                    return;
                }
                let restored;
                try {
                    restored = await readBackup(data, pw);
                } catch (err) {
                    const messages = {
                        'wrong-password': 'Wrong password or corrupted backup.',
                        'too-new': 'This backup was made by a newer version of Phone-Free 2FA. Please update the extension first.',
                    };
                    showElement(importError, messages[err?.code] || 'Invalid backup file format.');
                    return;
                }
                if (!await importMerge(restored.map(a => ({ id: generateId(), ...a })))) return;
            } else {
                // Unencrypted JSON list of accounts. All or nothing: every
                // entry is checked before anything is saved.
                if (!Array.isArray(data)) {
                    showElement(importError, 'Invalid backup file format.');
                    return;
                }
                let cleaned;
                try {
                    cleaned = data.map(cleanImportedAccount);
                } catch {
                    showElement(importError, 'Invalid backup file format.');
                    return;
                }
                if (!await importMerge(cleaned.map(a => ({ id: generateId(), ...a })))) return;
            }
        } else {
            // Plain text — otpauth:// URIs
            const result = accountsFromUriList(text);
            if (result.accounts.length === 0) {
                showElement(importError, result.skipped > 0
                    ? 'None of the otpauth:// URIs could be used (malformed, or settings this app does not support).'
                    : 'No valid otpauth:// URIs found.');
                return;
            }
            if (!await importMerge(result.accounts.map(a => ({ id: generateId(), ...a })))) return;
            skipped = result.skipped;
        }

        closeImportModal();
        renderAccounts();
        showToast(skipped > 0
            ? `Import complete. ${skipped} ${skipped === 1 ? 'entry was' : 'entries were'} skipped: malformed or unsupported settings.`
            : 'Import complete');
    } catch {
        showElement(importError, 'Import failed. Check file format.');
    }
}

/** Returns false if nothing was imported because the panel locked or the vault changed elsewhere. */
async function importMerge(imported) {
    const hadExistingAccounts = accounts.length > 0;
    const existingSecrets = new Set(accounts.map(a => a.secret));
    const newAccounts = imported.filter(a => !existingSecrets.has(a.secret));
    if (!await persistAccounts([...accounts, ...newAccounts])) return false;

    // If importing into an empty vault, the imported file is effectively
    // the backup — save its fingerprint so we don't nag about backups.
    if (!hadExistingAccounts && newAccounts.length > 0) {
        await saveBackupFingerprint(accounts);
    }

    updateTopBarBackupBadge();
    return true;
}

// ========================================
// Helpers
// ========================================

/**
 * Another window changed the vault, so this panel's copy is out of date and
 * storage.js refused to write it. Lock: unlocking again reads the current
 * vault. Returns true if `err` was that case.
 */
function handleStaleVault(err) {
    if (!(err instanceof StaleVaultError)) return false;
    lockNow();
    showToast(err.message);
    return true;
}

/**
 * Save a new account list and only then make it the list in memory, so
 * memory never runs ahead of storage. Returns false if `next` did not become
 * the current list (locked meanwhile, or the vault changed in another
 * window); throws on a storage error.
 */
async function persistAccounts(next) {
    const key = getSessionKey();
    if (!key) return false;
    const epoch = captureLockEpoch();
    try {
        await saveAccounts(next, key);
    } catch (err) {
        if (handleStaleVault(err)) return false;
        throw err;
    }
    if (!isLockEpochCurrent(epoch)) return false; // saved, but the panel has locked: keep memory wiped
    accounts = next;
    return true;
}

/**
 * Lock the session and wipe every piece of decrypted state.
 */
function lockNow() {
    lock();
    wipeSensitiveState();
    showScreen('lock');
    setupLockScreen();
}

/** When to lock because the panel was hidden/closed — see lock-policy.js. */
const hideLockPolicy = createHideLockPolicy({
    isHidden: () => document.visibilityState === 'hidden',
    isUnlocked,
    isCeremonyActive: () => biometricTab !== null,
    lockNow,
});

function onPanelHide() {
    flushClipboardClear();
    hideLockPolicy.onHide();
}

/**
 * Wipe every piece of decrypted state held in the popup on lock.
 * The session key alone isn't enough — `accounts` holds plaintext TOTP
 * secrets, rendered DOM holds the live codes, modal inputs may hold a
 * freshly-typed secret or passphrase, and the biometric-prompt path
 * briefly retains the passphrase. Clear all of it.
 */
function wipeSensitiveState() {
    accounts = [];
    lastCounters.clear();
    if (accountList) accountList.replaceChildren();
    stopTOTPRefresh();

    editingAccountId = null;
    deletingAccountId = null;

    pendingPassphrase = null;
    if (pendingPassphraseTimer) {
        clearTimeout(pendingPassphraseTimer);
        pendingPassphraseTimer = null;
    }
    flushClipboardClear();

    // Close any in-flight biometric tab and clear its state. Without this,
    // (a) the stale biometricTab id can cause the next "Enable Touch ID" click
    //     to silently no-op while openBiometricTab tries to focus a gone tab,
    // (b) a tab that completes setup after the side panel locks would dispatch
    //     biometric-setup-done and "succeed" against a locked panel that can't
    //     surface the result to the user.
    // Detach the onRemoved listener before removing the tab so we don't trip
    // the "Touch ID setup cancelled" toast on the lock screen we're transitioning to.
    if (biometricTab) {
        const closingTabId = biometricTab.id;
        clearBiometricTab();
        try { browser.tabs.remove(closingTabId).catch(() => { }); } catch { /* ignore */ }
    }

    // Clear any inputs that may hold a secret or passphrase.
    const clearValue = (el) => { if (el) el.value = ''; };
    clearValue(manualLabel);
    clearValue(manualSecret);
    clearValue($('guide-label'));
    clearValue($('guide-secret'));
    const guideValidation = $('guide-secret-validation');
    if (guideValidation) hideElement(guideValidation);
    const guideAddError = $('guide-add-error');
    if (guideAddError) hideElement(guideAddError);
    clearValue(searchInput);
    clearValue(exportPassword);
    clearValue(exportPasswordConfirm);
    clearValue(importPassword);
    // The restore modal lives on the lock screen, so a hide-lock can catch it
    // mid-entry holding a backup password and a would-be master passphrase.
    clearValue(restoreFile);
    clearValue(restorePassword);
    clearValue(restoreNewPassphrase);
    clearValue(restoreNewPassphraseConfirm);
    if (restoreConfirmCheckbox) restoreConfirmCheckbox.checked = false;
    clearValue(setupPassphraseInput);
    clearValue(setupPassphraseConfirm);
    clearValue($('current-passphrase'));
    clearValue($('new-passphrase'));
    clearValue($('new-passphrase-confirm'));
    clearValue($('biometric-setup-passphrase'));
    updateAllVisibilityToggles();

    // Close Settings and any open modal overlays so they don't reappear over the lock screen.
    if (settingsDropdown) settingsDropdown.style.display = 'none';
    accountModalOverlay.style.display = 'none';
    deleteModalOverlay.style.display = 'none';
    exportModalOverlay.style.display = 'none';
    importModalOverlay.style.display = 'none';
    restoreModalOverlay.style.display = 'none';
    biometricPromptOverlay.style.display = 'none';
    const changePassphraseOverlay = $('change-passphrase-overlay');
    if (changePassphraseOverlay) changePassphraseOverlay.style.display = 'none';
    const windowsHintOverlay = $('windows-hint-overlay');
    if (windowsHintOverlay) windowsHintOverlay.style.display = 'none';
}

function showElement(el, text) {
    if (text) el.textContent = text;
    el.style.display = 'block';
}

function hideElement(el) {
    el.style.display = 'none';
}

let toastHideTimer = null;

function showToast(message) {
    toast.textContent = message;
    toast.style.display = 'block';
    // Duration scales with length so long error messages stay readable.
    // Roughly 50ms/char + 1500ms base, clamped to a comfortable range.
    const duration = Math.max(2000, Math.min(7000, 1500 + message.length * 50));
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => {
        toast.style.display = 'none';
        toastHideTimer = null;
    }, duration);
}

function formatCode(code) {
    if (code.length === 6) return code.slice(0, 3) + ' ' + code.slice(3);
    if (code.length === 8) return code.slice(0, 4) + ' ' + code.slice(4);
    return code;
}

function generateId() {
    return crypto.randomUUID();
}

function dateStamp() {
    return new Date().toISOString().slice(0, 10);
}

function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoke after a short delay to ensure download has started
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

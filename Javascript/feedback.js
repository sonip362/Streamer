// =============================================================
// TICK SOUND & HAPTIC FEEDBACK ON EVERY INTERACTIVE CLICK
// Uses a separate AudioContext so it never conflicts with the music graph.
// =============================================================
let tickAudioCtx = null;

function ensureTickAudioCtx() {
    if (!tickAudioCtx || tickAudioCtx.state === 'closed') {
        tickAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (tickAudioCtx.state === 'suspended') {
        tickAudioCtx.resume();
    }
    return tickAudioCtx;
}

function playTickFeedback() {
    try {
        const ctx = ensureTickAudioCtx();
        const now = ctx.currentTime;

        // Short 25ms sine burst at 3200Hz with fast exponential decay
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 3200;
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.03);
    } catch (e) { }

    // Haptic feedback if available (Android Chrome)
    if ('vibrate' in navigator) {
        navigator.vibrate(50);
    }
}

// Interactive element selectors for delegated click listener
const TICK_INTERACTIVE_SELECTORS = [
    'button', 'a', 'input[type="range"]', 'input[type="checkbox"]',
    '.tab-chip', '.eq-preset-chip', '.speed-chip', '.reverb-chip',
    '.playlist-item', '.m3-switch', '.m3-switch-track', '.m3-switch-thumb',
    '.m3-pill-btn', '.m3-icon-btn', '.m3-fab', '.theme-chip',
    '.main-theme-chip', '.accent-chip', '.style-chip',
    '.design-style-chip', '.chip', '[role="button"]', '[role="tab"]',
    '.seek-slider', '.volume-slider', '.speed-slider', '.spatial-option-btn',
    '#btnOpenResonanceEditor', '.res-material-chip', '.res-tool-btn',
    '#btnResScripting', '#btnResScriptRun', '#btnResScriptTemplate', '#btnResScriptDone', '#btnResScriptClose'
].join(',');

document.body.addEventListener('click', (e) => {
    if (e.target.closest(TICK_INTERACTIVE_SELECTORS)) {
        playTickFeedback();
    }
}, { passive: true });

// Continuous haptic buzz while dragging any slider
document.body.addEventListener('input', (e) => {
    if (e.target.matches('input[type="range"]') && 'vibrate' in navigator) {
        navigator.vibrate(15);
    }
}, { passive: true });



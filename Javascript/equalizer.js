// =============================================================
// AUDIO SETTINGS PANEL
// =============================================================

// --- Settings Panel Toggle ---
const btnSettingsToggle = document.getElementById('btnSettingsToggle');
const btnPlayerSettings = document.getElementById('btnPlayerSettings');
const settingsPanel = document.getElementById('settingsPanel');

function toggleAudioSettingsPanel() {
    if (!settingsPanel) return;
    const isOpen = settingsPanel.classList.toggle('open');
    if (btnSettingsToggle) btnSettingsToggle.classList.toggle('active', isOpen);
    if (btnPlayerSettings) btnPlayerSettings.classList.toggle('active', isOpen);
    if (isOpen) {
        settingsPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

if (btnSettingsToggle) btnSettingsToggle.addEventListener('click', toggleAudioSettingsPanel);
if (btnPlayerSettings) btnPlayerSettings.addEventListener('click', toggleAudioSettingsPanel);

// --- EQ: 5-Band BiquadFilter ---
// Frequencies: 60Hz (lowshelf), 250Hz (peaking), 1kHz (peaking), 4kHz (peaking), 16kHz (highshelf)
const EQ_BANDS = [
    { id: 'eq60', freq: 60, type: 'lowshelf' },
    { id: 'eq250', freq: 250, type: 'peaking' },
    { id: 'eq1k', freq: 1000, type: 'peaking' },
    { id: 'eq4k', freq: 4000, type: 'peaking' },
    { id: 'eq16k', freq: 16000, type: 'highshelf' },
];

const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0],
    bass: [8, 5, 0, -2, -3],
    treble: [-3, -2, 0, 5, 8],
    vocal: [-4, -2, 5, 4, 2],
    rock: [6, 3, -2, 4, 6],
};

let isEqBypassed = false;

function updateEQRouting() {
    if (!audioCtx || !sourceNode || !eqBusNode) return;

    if (eqNodes.length === 0) {
        setupEQNodes();
        return;
    }

    const shouldBypass = isEqBypassed;

    try {
        sourceNode.disconnect();
    } catch (e) { }
    if (sourceNodeNext) {
        try { sourceNodeNext.disconnect(); } catch (e) { }
    }

    if (eqNodes.length > 0) {
        try { eqNodes[eqNodes.length - 1].disconnect(); } catch (e) { }
    }

    if (shouldBypass) {
        // Direct routing: zero filter DSP overhead!
        sourceNode.connect(eqBusNode);
        if (sourceNodeNext) sourceNodeNext.connect(eqBusNode);
    } else {
        // Route through the 5 biquad filters in series
        sourceNode.connect(eqNodes[0]);
        if (sourceNodeNext) sourceNodeNext.connect(eqNodes[0]);
        eqNodes[eqNodes.length - 1].connect(eqBusNode);
    }

    // Update UI switch state & dimmed controls
    const btnBypass = document.getElementById('btnEqBypass');
    const eqBandsEl = document.querySelector('.eq-bands');
    const eqPresetsEl = document.querySelector('.eq-presets');

    if (btnBypass) {
        if (isEqBypassed) {
            btnBypass.classList.remove('active');
            btnBypass.setAttribute('aria-checked', 'false');
            btnBypass.title = 'Equalizer is Off (Click to Enable)';
            if (eqBandsEl) eqBandsEl.style.opacity = '0.45';
            if (eqPresetsEl) eqPresetsEl.style.opacity = '0.45';
        } else {
            btnBypass.classList.add('active');
            btnBypass.setAttribute('aria-checked', 'true');
            btnBypass.title = 'Equalizer is On (Click to Bypass)';
            if (eqBandsEl) eqBandsEl.style.opacity = '1';
            if (eqPresetsEl) eqPresetsEl.style.opacity = '1';
        }
    }
}

const btnEqBypass = document.getElementById('btnEqBypass');
if (btnEqBypass) {
    btnEqBypass.addEventListener('click', () => {
        isEqBypassed = !isEqBypassed;
        if (audioCtx) {
            updateEQRouting();
        } else {
            btnEqBypass.classList.toggle('active', !isEqBypassed);
            btnEqBypass.setAttribute('aria-checked', isEqBypassed ? 'false' : 'true');
            const eqBandsEl = document.querySelector('.eq-bands');
            const eqPresetsEl = document.querySelector('.eq-presets');
            if (eqBandsEl) eqBandsEl.style.opacity = isEqBypassed ? '0.45' : '1';
            if (eqPresetsEl) eqPresetsEl.style.opacity = isEqBypassed ? '0.45' : '1';
        }
    });
}

function setupEQNodes() {
    if (!audioCtx || !sourceNode || !eqBusNode) return;

    if (eqNodes.length > 0) {
        eqNodes.forEach(node => {
            try { node.disconnect(); } catch (e) { }
        });
        eqNodes = [];
    }

    eqNodes = EQ_BANDS.map(band => {
        const filter = audioCtx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.freq;
        filter.gain.value = 0;
        filter.Q.value = 1.4;
        return filter;
    });

    // CRITICAL: Connect the 5 filters in series!
    for (let i = 0; i < eqNodes.length - 1; i++) {
        eqNodes[i].connect(eqNodes[i + 1]);
    }

    // Apply current slider values to the newly created EQ nodes
    EQ_BANDS.forEach((band, i) => {
        const slider = document.getElementById(band.id);
        if (slider) {
            applyEQBand(i, parseFloat(slider.value) || 0);
        }
    });

    // Connect audio route (direct or via filters)
    updateEQRouting();

    // Re-apply reverb so it feeds from eqBusNode
    applyReverbRouting();
}

function applyEQBand(index, gainDb) {
    if (eqNodes.length === 0) {
        return;
    }
    if (eqNodes[index]) {
        eqNodes[index].gain.value = gainDb;
    }
}

// Sync EQ sliders with nodes
EQ_BANDS.forEach((band, i) => {
    const slider = document.getElementById(band.id);
    const valEl = document.getElementById(band.id + 'Val');
    if (!slider) return;
    slider.addEventListener('input', () => {
        const v = parseFloat(slider.value);
        if (valEl) valEl.textContent = (v >= 0 ? '+' : '') + v;
        if (isEqBypassed) isEqBypassed = false;
        applyEQBand(i, v);
        updateEQRouting();
        // Deactivate preset chips
        document.querySelectorAll('.eq-preset-chip').forEach(c => c.classList.remove('active'));
        document.querySelector('.eq-preset-chip[data-preset="flat"]')?.classList.remove('active');
    });
});

// EQ Preset Chips
document.querySelectorAll('.eq-preset-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        const preset = chip.dataset.preset;
        const gains = EQ_PRESETS[preset] || EQ_PRESETS.flat;
        if (isEqBypassed) isEqBypassed = false;
        EQ_BANDS.forEach((band, i) => {
            const slider = document.getElementById(band.id);
            const valEl = document.getElementById(band.id + 'Val');
            if (slider) slider.value = gains[i];
            if (valEl) valEl.textContent = (gains[i] >= 0 ? '+' : '') + gains[i];
            applyEQBand(i, gains[i]);
        });
        updateEQRouting();
        document.querySelectorAll('.eq-preset-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
    });
});

// --- Playback Speed ---
document.querySelectorAll('.speed-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        currentPlaybackRate = parseFloat(chip.dataset.speed);
        audio.playbackRate = currentPlaybackRate;
        if (audioNext) audioNext.playbackRate = currentPlaybackRate;
        document.querySelectorAll('.speed-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const badge = document.getElementById('speedBadge');
        if (badge) badge.textContent = currentPlaybackRate + '×';
    });
});


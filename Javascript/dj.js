// =============================================================
// STREAMER - DUAL-DECK DJ CONTROLLER & WEB AUDIO MIXER
// =============================================================

(() => {
    'use strict';

    // --- CDN & API Constants (matching script.js) ---
    const JSDELIVR_BASE = 'https://cdn.jsdelivr.net/gh/sonip362/Video@main/Music/';
    const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/sonip362/Video/main/Music/';
    const MUSIC_JSON_CDN_URL = 'https://cdn.jsdelivr.net/gh/sonip362/Video@main/music.json';
    const MUSIC_JSON_RAW_URL = 'https://raw.githubusercontent.com/sonip362/Video/main/music.json';
    const JAMENDO_CLIENT_ID = '8dc02fdd';
    const DEFAULT_MP3_FILES = [
        'headlights.mp3',
        'montagem-alquimia.mp3',
        'montagem-guerreiro.mp3',
        'montagem-pegadora.mp3',
        'montagem-rugada.mp3',
        'montagem-uranium.mp3'
    ];

    // --- 1. Theme Sync ---
    const THEME_STORAGE_MAIN = 'streamer_main_theme';
    const THEME_STORAGE_ACCENT = 'streamer_accent_theme';
    const THEME_STORAGE_STYLE = 'streamer_design_style';
    const VALID_ACCENTS = ['cyan', 'blue', 'purple', 'pink', 'amber', 'green'];

    function applyThemeFromStorage() {
        try {
            const main = localStorage.getItem(THEME_STORAGE_MAIN) === 'dark' ? 'dark' : 'light';
            const rawAccent = localStorage.getItem(THEME_STORAGE_ACCENT);
            const accent = VALID_ACCENTS.includes(rawAccent) ? rawAccent : 'cyan';
            const style = localStorage.getItem(THEME_STORAGE_STYLE) === 'classic' ? 'classic' : 'expressive';
            document.documentElement.setAttribute('data-theme', main);
            document.documentElement.setAttribute('data-accent', accent);
            document.documentElement.setAttribute('data-style', style);
        } catch (e) { }
    }

    applyThemeFromStorage();

    window.addEventListener('storage', (e) => {
        if (e.key === THEME_STORAGE_MAIN && e.newValue) {
            document.documentElement.setAttribute('data-theme', e.newValue === 'dark' ? 'dark' : 'light');
        } else if (e.key === THEME_STORAGE_ACCENT && e.newValue) {
            const accent = VALID_ACCENTS.includes(e.newValue) ? e.newValue : 'cyan';
            document.documentElement.setAttribute('data-accent', accent);
        } else if (e.key === THEME_STORAGE_STYLE && e.newValue) {
            document.documentElement.setAttribute('data-style', e.newValue === 'classic' ? 'classic' : 'expressive');
        }
    });

    // --- SVG Icons for Play / Pause ---
    const PLAY_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
    const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';

    // --- Reverb Impulse Response Presets & Cache ---
    const REVERB_PRESETS = {
        none: { duration: 0, decay: 0, wet: 0 },
        room: { duration: 1.2, decay: 2.5, wet: 0.70 },
        studio: { duration: 1.8, decay: 3.0, wet: 0.85 },
        hall: { duration: 3.4, decay: 2.0, wet: 1.10 },
        arena: { duration: 5.5, decay: 1.3, wet: 1.35 }
    };
    const impulseResponseCache = new Map();

    function buildImpulseResponse(ctx, duration, decay) {
        const sampleRate = ctx.sampleRate;
        const length = Math.max(1, Math.floor(sampleRate * duration));
        const impulse = ctx.createBuffer(2, length, sampleRate);
        const decayRate = decay > 0 ? (4.5 / duration) : 4.5;

        for (let ch = 0; ch < 2; ch++) {
            const channel = impulse.getChannelData(ch);
            for (let i = 0; i < length; i++) {
                const t = i / sampleRate;
                const env = Math.exp(-t * decayRate);
                const noise = Math.random() * 2 - 1;
                let reflection = 0;
                if (t < 0.08 && (i % 250 === 0 || i % 370 === 0)) {
                    reflection = (Math.random() * 2 - 1) * 0.9;
                }
                channel[i] = (noise * 0.7 + reflection * 0.5) * env;
            }
        }
        return impulse;
    }

    function getCachedImpulseResponse(ctx, type) {
        const preset = REVERB_PRESETS[type];
        if (!preset || preset.duration <= 0) return null;
        const key = `${type}_${ctx.sampleRate}`;
        if (impulseResponseCache.has(key)) {
            return impulseResponseCache.get(key);
        }
        const ir = buildImpulseResponse(ctx, preset.duration, preset.decay);
        impulseResponseCache.set(key, ir);
        return ir;
    }

    // --- Utility Helpers ---
    function clamp(val, min, max) {
        return Math.min(max, Math.max(min, val));
    }

    function formatTime(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    function formatFreq(hz) {
        if (hz >= 1000) return `${(hz / 1000).toFixed(1)}k`;
        return `${Math.round(hz)}Hz`;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function fallbackMetadataFromFilename(filename) {
        const base = String(filename || '').replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const parts = base.split(' - ');
        if (parts.length >= 2) {
            return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
        }
        return { artist: 'Streamer Audio', title: base || 'Untitled Track' };
    }

    // --- Global Mixer State ---
    let audioCtx = null;
    let audioInitialized = false;
    let masterComp = null;
    let masterAnalyser = null;
    let masterGain = null;
    let convolverNode = null;
    let reverbWetGain = null;
    let reverbConnected = false;
    let currentReverbType = 'none';
    let masterVuData = null;

    let vuRafId = null;
    let vuRunning = false;

    // --- DOM References: Master & Drawer ---
    const elMasterVolume = document.getElementById('djMasterVolume');
    const elMasterVolVal = document.getElementById('djMasterVolVal');
    const elMasterVuBar = document.getElementById('djMasterVuBar');
    const elCrossfader = document.getElementById('djCrossfader');
    const elCrossfaderVal = document.getElementById('djCrossfaderVal');
    const reverbChips = document.querySelectorAll('.dj-reverb-chip');

    const elDrawer = document.getElementById('djTrackDrawer');
    const btnDrawerToggle = document.getElementById('btnDjDrawerToggle');
    const btnDrawerClose = document.getElementById('btnDjDrawerClose');
    const elSearchInput = document.getElementById('djSearchInput');
    const elTrackCount = document.getElementById('djTrackCount');
    const elTrackList = document.getElementById('djTrackList');
    const sourceTabs = document.querySelectorAll('.dj-source-tab');

    // --- Deck Factory & State ---
    function createDeckState(id) {
        return {
            id,
            audio: document.getElementById(`djAudio${id}`),
            slot: document.getElementById(`djDeckSlot${id}`),
            platter: document.getElementById(`djPlatter${id}`),
            cover: document.getElementById(`djCover${id}`),
            title: document.getElementById(`djTitle${id}`),
            artist: document.getElementById(`djArtist${id}`),
            bpmBadge: document.getElementById(`djBpm${id}`),
            timeCur: document.getElementById(`djTimeCur${id}`),
            timeDur: document.getElementById(`djTimeDur${id}`),
            seek: document.getElementById(`djSeek${id}`),
            playBtn: document.getElementById(`djPlay${id}`),
            cueBtn: document.getElementById(`djCue${id}`),
            syncBtn: document.getElementById(`djSync${id}`),
            tapBtn: document.getElementById(`djTap${id}`),
            pitchLockBtn: document.getElementById(`djPitchLock${id}`),
            tempoSlider: document.getElementById(`djTempo${id}`),
            tempoVal: document.getElementById(`djTempoVal${id}`),
            eqSliders: {
                high: document.getElementById(`djEqHigh${id}`),
                mid: document.getElementById(`djEqMid${id}`),
                low: document.getElementById(`djEqLow${id}`)
            },
            eqVals: {
                high: document.getElementById(`djEqHighVal${id}`),
                mid: document.getElementById(`djEqMidVal${id}`),
                low: document.getElementById(`djEqLowVal${id}`)
            },
            filterSlider: document.getElementById(`djFilter${id}`),
            filterVal: document.getElementById(`djFilterVal${id}`),
            reverbSendSlider: document.getElementById(`djReverbSend${id}`),
            reverbSendVal: document.getElementById(`djReverbSendVal${id}`),
            volSlider: document.getElementById(`djVol${id}`),
            volVal: document.getElementById(`djVolVal${id}`),
            vuFill: document.getElementById(`djVu${id}`),
            // Runtime state
            track: null,
            triedRawAudio: false,
            baseBpm: null,
            bpmRequestToken: 0,
            cuePoint: 0,
            isCuePreviewing: false,
            preservesPitch: true,
            isSeeking: false,
            isScrubbing: false,
            tapTimes: [],
            killed: { high: false, mid: false, low: false },
            savedEq: { high: 0, mid: 0, low: 0 },
            nodes: null,
            vuData: null
        };
    }

    const decks = {
        A: createDeckState('A'),
        B: createDeckState('B')
    };

    // --- 2. Web Audio DSP Graph (Lazy Initialization) ---
    function initDjAudio() {
        if (audioInitialized && audioCtx) {
            if (audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => { });
            }
            return audioCtx;
        }

        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;

        audioCtx = new AudioContextClass();

        // Master Chain: masterComp (limiter) -> masterAnalyser -> masterGain -> destination
        masterComp = audioCtx.createDynamicsCompressor();
        masterComp.threshold.value = -3;
        masterComp.knee.value = 6;
        masterComp.ratio.value = 12;
        masterComp.attack.value = 0.003;
        masterComp.release.value = 0.15;

        masterAnalyser = audioCtx.createAnalyser();
        masterAnalyser.fftSize = 256;
        masterAnalyser.smoothingTimeConstant = 0.75;
        masterVuData = new Uint8Array(masterAnalyser.fftSize);

        masterGain = audioCtx.createGain();
        masterComp.connect(masterAnalyser);
        masterAnalyser.connect(masterGain);
        masterGain.connect(audioCtx.destination);

        // Shared Reverb Convolver Bus
        convolverNode = audioCtx.createConvolver();
        reverbWetGain = audioCtx.createGain();
        reverbWetGain.gain.value = 0;

        // Per-Deck DSP Chains
        ['A', 'B'].forEach((id) => {
            const deck = decks[id];
            if (!deck.audio) return;

            const source = audioCtx.createMediaElementSource(deck.audio);
            const trimGain = audioCtx.createGain();
            trimGain.gain.value = 1.0;

            const lowFilter = audioCtx.createBiquadFilter();
            lowFilter.type = 'lowshelf';
            lowFilter.frequency.value = 320;
            lowFilter.gain.value = 0;

            const midFilter = audioCtx.createBiquadFilter();
            midFilter.type = 'peaking';
            midFilter.frequency.value = 1000;
            midFilter.Q.value = 0.7;
            midFilter.gain.value = 0;

            const highFilter = audioCtx.createBiquadFilter();
            highFilter.type = 'highshelf';
            highFilter.frequency.value = 3200;
            highFilter.gain.value = 0;

            const colorFilter = audioCtx.createBiquadFilter();
            colorFilter.type = 'allpass';
            colorFilter.frequency.value = 1000;
            colorFilter.Q.value = 0.707;

            const channelGain = audioCtx.createGain();
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.75;

            const crossfaderGain = audioCtx.createGain();
            const reverbSendGain = audioCtx.createGain();
            reverbSendGain.gain.value = 0;

            // Main dry path
            source.connect(trimGain);
            trimGain.connect(lowFilter);
            lowFilter.connect(midFilter);
            midFilter.connect(highFilter);
            highFilter.connect(colorFilter);
            colorFilter.connect(channelGain);
            channelGain.connect(analyser);
            analyser.connect(crossfaderGain);
            crossfaderGain.connect(masterComp);

            // Reverb send branches after colorFilter
            colorFilter.connect(reverbSendGain);

            deck.nodes = {
                source,
                trimGain,
                lowFilter,
                midFilter,
                highFilter,
                colorFilter,
                channelGain,
                analyser,
                crossfaderGain,
                reverbSendGain
            };
            deck.vuData = new Uint8Array(analyser.fftSize);
        });

        audioInitialized = true;
        applyAllAudioParams();

        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => { });
        }
        return audioCtx;
    }

    function applyAllAudioParams() {
        applyMasterVolume();
        applyCrossfader();
        applyReverbType(currentReverbType);
        ['A', 'B'].forEach((id) => {
            applyChannelVolume(id);
            applyColorFilter(id);
            applyReverbSend(id);
            ['high', 'mid', 'low'].forEach((band) => applyEqBand(id, band));
        });
    }

    function applyMasterVolume() {
        const val = elMasterVolume ? parseFloat(elMasterVolume.value) : 90;
        if (elMasterVolVal) elMasterVolVal.textContent = `${Math.round(val)}%`;
        if (audioCtx && masterGain) {
            masterGain.gain.setTargetAtTime(clamp(val / 100, 0, 1.5), audioCtx.currentTime, 0.015);
        }
    }

    function applyChannelVolume(id) {
        const deck = decks[id];
        const val = deck.volSlider ? parseFloat(deck.volSlider.value) : 85;
        if (deck.volVal) deck.volVal.textContent = `${Math.round(val)}%`;
        if (audioCtx && deck.nodes) {
            deck.nodes.channelGain.gain.setTargetAtTime(clamp(val / 100, 0, 1.2), audioCtx.currentTime, 0.015);
        }
    }

    function applyCrossfader() {
        const raw = elCrossfader ? parseFloat(elCrossfader.value) : 50;
        const x = clamp(raw / 100, 0, 1);
        const gainA = Math.cos(x * Math.PI / 2);
        const gainB = Math.sin(x * Math.PI / 2);

        if (elCrossfaderVal) {
            if (Math.abs(raw - 50) < 1) {
                elCrossfaderVal.textContent = 'Center';
            } else if (raw < 50) {
                elCrossfaderVal.textContent = `A ${Math.round((50 - raw) * 2)}%`;
            } else {
                elCrossfaderVal.textContent = `B ${Math.round((raw - 50) * 2)}%`;
            }
        }

        if (audioCtx) {
            const now = audioCtx.currentTime;
            if (decks.A.nodes) {
                decks.A.nodes.crossfaderGain.gain.setTargetAtTime(gainA, now, 0.015);
            }
            if (decks.B.nodes) {
                decks.B.nodes.crossfaderGain.gain.setTargetAtTime(gainB, now, 0.015);
            }
        }
    }

    function applyColorFilter(id) {
        const deck = decks[id];
        const v = deck.filterSlider ? parseFloat(deck.filterSlider.value) : 0;

        let label = 'Flat';
        let type = 'allpass';
        let freq = 1000;
        let q = 0.707;

        if (v < -0.5) {
            const t = clamp(Math.abs(v) / 100, 0, 1);
            type = 'lowpass';
            freq = 20000 * Math.pow(120 / 20000, t);
            q = 1.2;
            label = `LPF ${formatFreq(freq)}`;
        } else if (v > 0.5) {
            const t = clamp(v / 100, 0, 1);
            type = 'highpass';
            freq = 20 * Math.pow(12000 / 20, t);
            q = 1.2;
            label = `HPF ${formatFreq(freq)}`;
        }

        if (deck.filterVal) deck.filterVal.textContent = label;

        if (audioCtx && deck.nodes) {
            const cf = deck.nodes.colorFilter;
            const now = audioCtx.currentTime;
            if (cf.type !== type) {
                cf.type = type;
            }
            cf.Q.setTargetAtTime(q, now, 0.015);
            cf.frequency.setTargetAtTime(freq, now, 0.015);
        }
    }

    function applyReverbSend(id) {
        const deck = decks[id];
        const val = deck.reverbSendSlider ? parseFloat(deck.reverbSendSlider.value) : 0;
        if (deck.reverbSendVal) deck.reverbSendVal.textContent = `${Math.round(val)}%`;
        if (audioCtx && deck.nodes) {
            deck.nodes.reverbSendGain.gain.setTargetAtTime(clamp(val / 100, 0, 1), audioCtx.currentTime, 0.015);
        }
    }

    function applyReverbType(type) {
        currentReverbType = REVERB_PRESETS[type] ? type : 'none';
        reverbChips.forEach((chip) => {
            chip.classList.toggle('active', chip.dataset.reverb === currentReverbType);
        });

        if (!audioCtx || !convolverNode || !reverbWetGain) return;

        if (currentReverbType === 'none') {
            reverbWetGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.015);
            if (reverbConnected) {
                ['A', 'B'].forEach((id) => {
                    try { decks[id].nodes?.reverbSendGain.disconnect(convolverNode); } catch (e) { }
                });
                try { convolverNode.disconnect(reverbWetGain); } catch (e) { }
                try { reverbWetGain.disconnect(masterComp); } catch (e) { }
                reverbConnected = false;
            }
            return;
        }

        const ir = getCachedImpulseResponse(audioCtx, currentReverbType);
        if (ir) {
            convolverNode.buffer = ir;
        }

        if (!reverbConnected) {
            ['A', 'B'].forEach((id) => {
                if (decks[id].nodes) {
                    decks[id].nodes.reverbSendGain.connect(convolverNode);
                }
            });
            convolverNode.connect(reverbWetGain);
            reverbWetGain.connect(masterComp);
            reverbConnected = true;
        }

        const wetTarget = REVERB_PRESETS[currentReverbType].wet;
        reverbWetGain.gain.setTargetAtTime(wetTarget, audioCtx.currentTime, 0.02);
    }

    // --- VU Meter Loop (Runs ONLY while at least one deck is playing) ---
    function measureAnalyserLevel(analyser, dataArr) {
        if (!analyser || !dataArr) return 0;
        analyser.getByteTimeDomainData(dataArr);
        let sumSq = 0;
        for (let i = 0; i < dataArr.length; i++) {
            const norm = (dataArr[i] - 128) / 128;
            sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / dataArr.length);
        // Scale RMS to perceptual 0..100% range
        return clamp(Math.sqrt(rms * 2.8) * 100, 0, 100);
    }

    function resetVuMeters() {
        if (decks.A.vuFill) {
            decks.A.vuFill.style.height = '0%';
            decks.A.vuFill.classList.remove('peak');
        }
        if (decks.B.vuFill) {
            decks.B.vuFill.style.height = '0%';
            decks.B.vuFill.classList.remove('peak');
        }
        if (elMasterVuBar) {
            elMasterVuBar.style.width = '0%';
            elMasterVuBar.classList.remove('peak');
        }
    }

    function tickVuLoop() {
        const aPlaying = Boolean(decks.A.audio && !decks.A.audio.paused && !decks.A.audio.ended);
        const bPlaying = Boolean(decks.B.audio && !decks.B.audio.paused && !decks.B.audio.ended);

        if (!aPlaying && !bPlaying) {
            vuRunning = false;
            vuRafId = null;
            resetVuMeters();
            return;
        }

        const levelA = aPlaying && decks.A.nodes ? measureAnalyserLevel(decks.A.nodes.analyser, decks.A.vuData) : 0;
        const levelB = bPlaying && decks.B.nodes ? measureAnalyserLevel(decks.B.nodes.analyser, decks.B.vuData) : 0;
        const levelM = masterAnalyser ? measureAnalyserLevel(masterAnalyser, masterVuData) : Math.max(levelA, levelB);

        if (decks.A.vuFill) {
            decks.A.vuFill.style.height = `${levelA.toFixed(1)}%`;
            decks.A.vuFill.classList.toggle('peak', levelA >= 88);
        }
        if (decks.B.vuFill) {
            decks.B.vuFill.style.height = `${levelB.toFixed(1)}%`;
            decks.B.vuFill.classList.toggle('peak', levelB >= 88);
        }
        if (elMasterVuBar) {
            elMasterVuBar.style.width = `${levelM.toFixed(1)}%`;
            elMasterVuBar.classList.toggle('peak', levelM >= 88);
        }

        vuRafId = requestAnimationFrame(tickVuLoop);
    }

    function startVuLoopIfNeeded() {
        const anyPlaying = ['A', 'B'].some((id) => {
            const a = decks[id].audio;
            return a && !a.paused && !a.ended;
        });
        if (anyPlaying && !vuRunning) {
            vuRunning = true;
            vuRafId = requestAnimationFrame(tickVuLoop);
        } else if (!anyPlaying && vuRunning) {
            vuRunning = false;
            if (vuRafId) cancelAnimationFrame(vuRafId);
            vuRafId = null;
            resetVuMeters();
        }
    }

    // --- 3. Isolator EQ & Kill Buttons ---
    function applyEqBand(id, band) {
        const deck = decks[id];
        const slider = deck.eqSliders[band];
        const valEl = deck.eqVals[band];
        const db = slider ? clamp(parseFloat(slider.value), -40, 12) : 0;

        if (valEl) {
            const rounded = Math.round(db * 10) / 10;
            const sign = rounded > 0 ? '+' : '';
            valEl.textContent = `${sign}${rounded}dB`;
        }

        if (audioCtx && deck.nodes) {
            const nodeMap = {
                low: deck.nodes.lowFilter,
                mid: deck.nodes.midFilter,
                high: deck.nodes.highFilter
            };
            const filterNode = nodeMap[band];
            if (filterNode) {
                filterNode.gain.setTargetAtTime(db, audioCtx.currentTime, 0.015);
            }
        }
    }

    function setKillButtonVisual(id, band, isKilled) {
        const btn = document.querySelector(`.dj-kill-btn[data-deck="${id}"][data-band="${band}"]`);
        if (btn) btn.classList.toggle('active', isKilled);
    }

    function toggleEqKill(id, band) {
        const deck = decks[id];
        if (!deck || !['high', 'mid', 'low'].includes(band)) return;
        const slider = deck.eqSliders[band];
        if (!slider) return;

        if (!deck.killed[band]) {
            const cur = parseFloat(slider.value);
            deck.savedEq[band] = cur > -39.5 ? cur : 0;
            deck.killed[band] = true;
            slider.value = '-40';
        } else {
            deck.killed[band] = false;
            slider.value = String(deck.savedEq[band] ?? 0);
        }

        setKillButtonVisual(id, band, deck.killed[band]);
        applyEqBand(id, band);
    }

    // --- 4. BPM Detection, Tempo, Pitch Lock, Sync, Tap, Cue, Platter Scrub ---
    async function fetchAudioBufferBytes(url, fallbackUrl) {
        const tryFetch = async (targetUrl) => {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;
            try {
                const res = await fetch(targetUrl, {
                    mode: 'cors',
                    signal: controller ? controller.signal : undefined
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return await res.arrayBuffer();
            } finally {
                if (timer) clearTimeout(timer);
            }
        };

        try {
            return await tryFetch(url);
        } catch (err) {
            if (fallbackUrl && fallbackUrl !== url) {
                return await tryFetch(fallbackUrl);
            }
            throw err;
        }
    }

    async function detectTrackBPM(url, fallbackUrl) {
        if (!url) return null;
        try {
            const arrayBuffer = await fetchAudioBufferBytes(url, fallbackUrl);
            const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            if (!OfflineCtx) return null;

            const decodeCtx = audioCtx || new OfflineCtx(1, 1, 44100);
            const decoded = await decodeCtx.decodeAudioData(arrayBuffer);
            if (!decoded || decoded.duration < 2) return null;

            // Analyze first ~40s at 22050Hz through a 150Hz lowpass filter
            const targetRate = 22050;
            const analyzeDuration = Math.min(40, decoded.duration);
            const frameCount = Math.floor(analyzeDuration * targetRate);
            const offlineCtx = new OfflineCtx(1, frameCount, targetRate);

            const src = offlineCtx.createBufferSource();
            src.buffer = decoded;

            const lowpass = offlineCtx.createBiquadFilter();
            lowpass.type = 'lowpass';
            lowpass.frequency.value = 150;
            lowpass.Q.value = 1.0;

            src.connect(lowpass);
            lowpass.connect(offlineCtx.destination);
            src.start(0, 0, analyzeDuration);

            const rendered = await offlineCtx.startRendering();
            const samples = rendered.getChannelData(0);

            // Compute onset energy envelope (hop = 256 samples -> ~86.13 Hz)
            const hop = 256;
            const numFrames = Math.floor(samples.length / hop);
            if (numFrames < 64) return null;

            const energy = new Float32Array(numFrames);
            for (let f = 0; f < numFrames; f++) {
                let sum = 0;
                const offset = f * hop;
                for (let j = 0; j < hop; j++) {
                    const s = samples[offset + j];
                    sum += s * s;
                }
                energy[f] = Math.sqrt(sum / hop);
            }

            // Half-wave rectified onset flux
            const onset = new Float32Array(numFrames);
            for (let f = 1; f < numFrames; f++) {
                const diff = energy[f] - energy[f - 1];
                onset[f] = diff > 0 ? diff : 0;
            }

            // Local adaptive peak subtraction (window = +/- 6 frames)
            const whitened = new Float32Array(numFrames);
            const win = 6;
            for (let f = 0; f < numFrames; f++) {
                let localSum = 0;
                const start = Math.max(0, f - win);
                const end = Math.min(numFrames - 1, f + win);
                for (let k = start; k <= end; k++) localSum += onset[k];
                const mean = localSum / (end - start + 1);
                whitened[f] = Math.max(0, onset[f] - mean * 1.1);
            }

            // Autocorrelation over 60 - 180 BPM
            const frameRate = targetRate / hop;
            const minLag = Math.max(1, Math.floor((60 * frameRate) / 180));
            const maxLag = Math.min(Math.floor(numFrames / 2), Math.ceil((60 * frameRate) / 60));
            if (maxLag <= minLag) return null;

            const acf = new Float32Array(maxLag + 1);
            for (let lag = minLag; lag <= maxLag; lag++) {
                let sum = 0;
                const limit = numFrames - lag;
                for (let f = 0; f < limit; f++) {
                    sum += whitened[f] * whitened[f + lag];
                }
                acf[lag] = sum / limit;
            }

            // Score lags with harmonic boost & perceptual 120 BPM center prior
            let bestLag = minLag;
            let bestScore = -1;
            for (let lag = minLag; lag <= maxLag; lag++) {
                const rawBpm = (60 * frameRate) / lag;
                // Gentle Gaussian prior around 120 BPM to resolve 2x / 0.5x octave ambiguity
                const octavePrior = Math.exp(-0.5 * Math.pow((Math.log2(rawBpm / 120)) / 0.55, 2));
                const halfLag = Math.round(lag / 2);
                const dblLag = lag * 2;
                const harmonic = (halfLag >= minLag ? 0.35 * acf[halfLag] : 0) + (dblLag <= maxLag ? 0.35 * acf[dblLag] : 0);
                const score = (acf[lag] + harmonic) * octavePrior;
                if (score > bestScore) {
                    bestScore = score;
                    bestLag = lag;
                }
            }

            // Parabolic interpolation around bestLag
            let refinedLag = bestLag;
            if (bestLag > minLag && bestLag < maxLag) {
                const y0 = acf[bestLag - 1];
                const y1 = acf[bestLag];
                const y2 = acf[bestLag + 1];
                const denom = 2 * (y0 - 2 * y1 + y2);
                if (Math.abs(denom) > 1e-9) {
                    const delta = clamp((y0 - y2) / denom, -0.5, 0.5);
                    refinedLag = bestLag + delta;
                }
            }

            let bpm = (60 * frameRate) / refinedLag;
            while (bpm < 60) bpm *= 2;
            while (bpm > 180) bpm /= 2;

            return Math.round(bpm * 10) / 10;
        } catch (e) {
            return null;
        }
    }

    window.detectTrackBPM = detectTrackBPM;

    function getEffectiveBpm(id) {
        const deck = decks[id];
        if (!deck || !deck.baseBpm || !deck.audio) return null;
        return deck.baseBpm * (deck.audio.playbackRate || 1);
    }

    function updateDeckBpmDisplay(id) {
        const deck = decks[id];
        if (!deck || !deck.bpmBadge) return;
        const eff = getEffectiveBpm(id);
        if (eff && Number.isFinite(eff)) {
            deck.bpmBadge.textContent = `${eff.toFixed(1)} BPM`;
        } else {
            deck.bpmBadge.textContent = '--.- BPM';
        }
    }

    function applyDeckTempo(id, pct, clearSync = true) {
        const deck = decks[id];
        if (!deck || !deck.audio) return;
        const clampedPct = clamp(pct, -50, 50);
        const rate = 1 + clampedPct / 100;
        deck.audio.playbackRate = rate;
        applyPitchLockProperty(deck);
        if (deck.tempoSlider) deck.tempoSlider.value = String(clampedPct);
        if (deck.tempoVal) {
            const sign = clampedPct > 0 ? '+' : '';
            deck.tempoVal.textContent = `${sign}${clampedPct.toFixed(1)}%`;
        }
        if (clearSync && deck.syncBtn) {
            deck.syncBtn.classList.remove('active');
        }
        updateDeckBpmDisplay(id);
    }

    function applyPitchLockProperty(deck) {
        if (!deck || !deck.audio) return;
        deck.audio.preservesPitch = deck.preservesPitch;
        deck.audio.mozPreservesPitch = deck.preservesPitch;
        deck.audio.webkitPreservesPitch = deck.preservesPitch;
        if (deck.pitchLockBtn) {
            deck.pitchLockBtn.classList.toggle('active', deck.preservesPitch);
            deck.pitchLockBtn.setAttribute('aria-pressed', deck.preservesPitch ? 'true' : 'false');
        }
    }

    function syncDeckToOther(id) {
        const otherId = id === 'A' ? 'B' : 'A';
        const deck = decks[id];
        const otherEff = getEffectiveBpm(otherId);
        if (!deck || !deck.baseBpm || !otherEff) return;

        let targetRate = otherEff / deck.baseBpm;
        // Octave match if out of +/-50% range
        if (targetRate < 0.65 && targetRate * 2 <= 1.5) targetRate *= 2;
        if (targetRate > 1.5 && targetRate / 2 >= 0.5) targetRate /= 2;

        const pct = clamp((targetRate - 1) * 100, -50, 50);
        applyDeckTempo(id, pct, false);
        if (deck.syncBtn) deck.syncBtn.classList.add('active');
    }

    function handleTapTempo(id) {
        const deck = decks[id];
        if (!deck) return;
        const now = performance.now();
        if (deck.tapTimes.length > 0 && now - deck.tapTimes[deck.tapTimes.length - 1] > 2000) {
            deck.tapTimes = [];
        }
        deck.tapTimes.push(now);
        if (deck.tapTimes.length > 6) {
            deck.tapTimes.shift();
        }
        if (deck.tapTimes.length >= 2) {
            let sumIntervals = 0;
            for (let i = 1; i < deck.tapTimes.length; i++) {
                sumIntervals += deck.tapTimes[i] - deck.tapTimes[i - 1];
            }
            const avgMs = sumIntervals / (deck.tapTimes.length - 1);
            if (avgMs > 150) {
                const tappedEffectiveBpm = clamp(60000 / avgMs, 40, 220);
                const rate = deck.audio ? (deck.audio.playbackRate || 1) : 1;
                deck.baseBpm = Math.round((tappedEffectiveBpm / rate) * 10) / 10;
                updateDeckBpmDisplay(id);
            }
        }
    }

    // --- Transport, Cue & Platter Scrubbing ---
    function updateDeckPlayUI(id) {
        const deck = decks[id];
        if (!deck || !deck.audio) return;
        const playing = !deck.audio.paused && !deck.audio.ended;
        if (deck.slot) deck.slot.classList.toggle('playing', playing);
        if (deck.playBtn) {
            deck.playBtn.classList.toggle('active', playing);
            const iconPlay = deck.playBtn.querySelector('.dj-icon-play');
            const iconPause = deck.playBtn.querySelector('.dj-icon-pause');
            if (iconPlay && iconPause) {
                iconPlay.style.display = playing ? 'none' : '';
                iconPause.style.display = playing ? '' : 'none';
            } else {
                deck.playBtn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
            }
        }
        startVuLoopIfNeeded();
    }

    function togglePlayDeck(id) {
        const deck = decks[id];
        if (!deck || !deck.audio || !deck.audio.src) return;
        initDjAudio();
        if (deck.audio.paused) {
            deck.audio.play().catch(() => { });
        } else {
            deck.audio.pause();
        }
    }

    function updateDeckTimeUI(id) {
        const deck = decks[id];
        if (!deck || !deck.audio) return;
        const cur = deck.audio.currentTime || 0;
        const dur = deck.audio.duration;
        if (deck.timeCur) deck.timeCur.textContent = formatTime(cur);
        if (deck.timeDur) deck.timeDur.textContent = Number.isFinite(dur) ? formatTime(dur) : '0:00';
        if (deck.seek && !deck.isSeeking) {
            deck.seek.value = Number.isFinite(dur) && dur > 0 ? String((cur / dur) * 100) : '0';
        }
    }

    function setupDeckListeners(id) {
        const deck = decks[id];
        const audio = deck.audio;
        if (!audio) return;

        applyPitchLockProperty(deck);

        audio.addEventListener('play', () => updateDeckPlayUI(id));
        audio.addEventListener('pause', () => updateDeckPlayUI(id));
        audio.addEventListener('ended', () => updateDeckPlayUI(id));
        audio.addEventListener('timeupdate', () => updateDeckTimeUI(id));
        audio.addEventListener('loadedmetadata', () => updateDeckTimeUI(id));
        audio.addEventListener('durationchange', () => updateDeckTimeUI(id));

        audio.addEventListener('error', () => {
            if (deck.track && deck.track.rawUrl && !deck.triedRawAudio) {
                deck.triedRawAudio = true;
                const wasPlaying = !audio.paused;
                audio.src = deck.track.rawUrl;
                audio.load();
                if (wasPlaying) audio.play().catch(() => { });
            }
        });

        if (deck.playBtn) {
            deck.playBtn.addEventListener('click', () => togglePlayDeck(id));
        }

        // Cue button: sets cue point when paused away from cue; jumps & pauses if playing; previews while held at cue
        if (deck.cueBtn) {
            deck.cueBtn.addEventListener('pointerdown', (e) => {
                if (!audio.src) return;
                e.preventDefault();
                initDjAudio();

                if (!audio.paused) {
                    audio.pause();
                    audio.currentTime = clamp(deck.cuePoint, 0, audio.duration || 0);
                    updateDeckTimeUI(id);
                } else if (Math.abs(audio.currentTime - deck.cuePoint) > 0.15) {
                    deck.cuePoint = audio.currentTime;
                    deck.cueBtn.classList.add('active');
                    setTimeout(() => {
                        if (!deck.isCuePreviewing) deck.cueBtn.classList.remove('active');
                    }, 180);
                } else {
                    deck.isCuePreviewing = true;
                    deck.cueBtn.classList.add('active');
                    audio.currentTime = clamp(deck.cuePoint, 0, audio.duration || 0);
                    audio.play().catch(() => { });
                }
            });

            const stopCuePreview = () => {
                if (!deck.isCuePreviewing) return;
                deck.isCuePreviewing = false;
                deck.cueBtn.classList.remove('active');
                audio.pause();
                audio.currentTime = clamp(deck.cuePoint, 0, audio.duration || 0);
                updateDeckTimeUI(id);
            };

            deck.cueBtn.addEventListener('pointerup', stopCuePreview);
            deck.cueBtn.addEventListener('pointercancel', stopCuePreview);
            deck.cueBtn.addEventListener('pointerleave', stopCuePreview);
        }

        if (deck.syncBtn) {
            deck.syncBtn.addEventListener('click', () => syncDeckToOther(id));
        }

        if (deck.tapBtn) {
            deck.tapBtn.addEventListener('click', () => handleTapTempo(id));
        }

        if (deck.pitchLockBtn) {
            deck.pitchLockBtn.addEventListener('click', () => {
                deck.preservesPitch = !deck.preservesPitch;
                applyPitchLockProperty(deck);
            });
        }

        if (deck.tempoSlider) {
            deck.tempoSlider.addEventListener('input', () => {
                applyDeckTempo(id, parseFloat(deck.tempoSlider.value), true);
            });
            deck.tempoSlider.addEventListener('dblclick', () => {
                applyDeckTempo(id, 0, true);
            });
        }

        if (deck.seek) {
            deck.seek.addEventListener('pointerdown', () => { deck.isSeeking = true; });
            deck.seek.addEventListener('input', () => {
                if (Number.isFinite(audio.duration) && audio.duration > 0) {
                    const target = (parseFloat(deck.seek.value) / 100) * audio.duration;
                    if (deck.timeCur) deck.timeCur.textContent = formatTime(target);
                }
            });
            deck.seek.addEventListener('change', () => {
                if (Number.isFinite(audio.duration) && audio.duration > 0) {
                    audio.currentTime = clamp((parseFloat(deck.seek.value) / 100) * audio.duration, 0, audio.duration);
                }
                deck.isSeeking = false;
            });
            deck.seek.addEventListener('pointerup', () => { deck.isSeeking = false; });
        }

        // Platter drag/pointer jog scrubbing
        if (deck.platter) {
            let lastAngle = 0;
            let lastX = 0;

            deck.platter.addEventListener('pointerdown', (e) => {
                if (!audio.src || !Number.isFinite(audio.duration)) return;
                initDjAudio();
                deck.isScrubbing = true;
                deck.platter.setPointerCapture(e.pointerId);
                const rect = deck.platter.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                lastAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
                lastX = e.clientX;
                e.preventDefault();
            });

            deck.platter.addEventListener('pointermove', (e) => {
                if (!deck.isScrubbing || !Number.isFinite(audio.duration)) return;
                const rect = deck.platter.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const dx = e.clientX - cx;
                const dy = e.clientY - cy;
                const dist = Math.hypot(dx, dy);

                let deltaSec = 0;
                if (dist > 14) {
                    const angle = Math.atan2(dy, dx);
                    let dAngle = angle - lastAngle;
                    if (dAngle > Math.PI) dAngle -= Math.PI * 2;
                    if (dAngle < -Math.PI) dAngle += Math.PI * 2;
                    lastAngle = angle;
                    // One full revolution = 4 seconds of audio
                    deltaSec = (dAngle / (Math.PI * 2)) * 4.0;
                } else {
                    deltaSec = (e.clientX - lastX) * 0.03;
                }
                lastX = e.clientX;

                audio.currentTime = clamp(audio.currentTime + deltaSec, 0, audio.duration);
                updateDeckTimeUI(id);
            });

            const endScrub = (e) => {
                if (!deck.isScrubbing) return;
                deck.isScrubbing = false;
                try { deck.platter.releasePointerCapture(e.pointerId); } catch (err) { }
            };

            deck.platter.addEventListener('pointerup', endScrub);
            deck.platter.addEventListener('pointercancel', endScrub);
        }

        // EQ Sliders & Double-click Reset
        ['high', 'mid', 'low'].forEach((band) => {
            const slider = deck.eqSliders[band];
            if (!slider) return;
            slider.addEventListener('input', () => {
                initDjAudio();
                if (deck.killed[band]) {
                    deck.killed[band] = false;
                    setKillButtonVisual(id, band, false);
                }
                applyEqBand(id, band);
            });
            slider.addEventListener('dblclick', () => {
                initDjAudio();
                deck.killed[band] = false;
                setKillButtonVisual(id, band, false);
                slider.value = '0';
                applyEqBand(id, band);
            });
        });

        // Color Filter
        if (deck.filterSlider) {
            deck.filterSlider.addEventListener('input', () => {
                initDjAudio();
                applyColorFilter(id);
            });
            deck.filterSlider.addEventListener('dblclick', () => {
                initDjAudio();
                deck.filterSlider.value = '0';
                applyColorFilter(id);
            });
        }

        // Reverb Send
        if (deck.reverbSendSlider) {
            deck.reverbSendSlider.addEventListener('input', () => {
                initDjAudio();
                applyReverbSend(id);
            });
            deck.reverbSendSlider.addEventListener('dblclick', () => {
                initDjAudio();
                deck.reverbSendSlider.value = '0';
                applyReverbSend(id);
            });
        }

        // Channel Volume
        if (deck.volSlider) {
            deck.volSlider.addEventListener('input', () => {
                initDjAudio();
                applyChannelVolume(id);
            });
        }

        // Drag & Drop Target on Deck Slot
        if (deck.slot) {
            deck.slot.addEventListener('dragover', (e) => {
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                deck.slot.classList.add('drag-over');
            });

            deck.slot.addEventListener('dragleave', (e) => {
                if (e.relatedTarget && deck.slot.contains(e.relatedTarget)) return;
                deck.slot.classList.remove('drag-over');
            });

            deck.slot.addEventListener('drop', (e) => {
                e.preventDefault();
                deck.slot.classList.remove('drag-over');
                let track = null;
                try {
                    const raw = e.dataTransfer?.getData('application/json');
                    if (raw) track = JSON.parse(raw);
                } catch (err) { }
                if (!track) track = currentDraggedTrack;
                if (track) {
                    loadTrackToDeck(id, track);
                }
            });
        }
    }

    // --- Load Track Into Deck ---
    function loadTrackToDeck(id, track) {
        const deck = decks[id];
        if (!deck || !deck.audio || !track || !track.streamUrl) return;

        initDjAudio();
        deck.audio.pause();
        deck.track = track;
        deck.triedRawAudio = false;
        deck.cuePoint = 0;
        deck.isCuePreviewing = false;
        deck.baseBpm = null;

        if (deck.title) deck.title.textContent = track.title || 'Untitled Track';
        if (deck.artist) deck.artist.textContent = track.artist || 'Unknown Artist';
        if (deck.bpmBadge) deck.bpmBadge.textContent = '... BPM';
        if (deck.timeCur) deck.timeCur.textContent = '0:00';
        if (deck.timeDur) deck.timeDur.textContent = track.duration || '0:00';
        if (deck.seek) deck.seek.value = '0';
        if (deck.syncBtn) deck.syncBtn.classList.remove('active');

        // Cover art with raw GitHub fallback
        if (deck.cover) {
            const primaryCover = track.coverUrl || track.coverRawUrl || '';
            if (primaryCover) {
                let triedRawCover = !track.coverUrl && Boolean(track.coverRawUrl);
                deck.cover.onload = () => {
                    deck.cover.style.display = 'block';
                };
                deck.cover.onerror = () => {
                    if (!triedRawCover && track.coverRawUrl && deck.cover.src !== track.coverRawUrl) {
                        triedRawCover = true;
                        deck.cover.src = track.coverRawUrl;
                    } else {
                        deck.cover.style.display = 'none';
                    }
                };
                deck.cover.src = primaryCover;
            } else {
                deck.cover.removeAttribute('src');
                deck.cover.style.display = 'none';
            }
        }

        deck.audio.crossOrigin = 'anonymous';
        deck.audio.src = track.streamUrl;
        applyDeckTempo(id, deck.tempoSlider ? parseFloat(deck.tempoSlider.value) : 0, true);
        deck.audio.load();
        updateDeckPlayUI(id);

        // Run async BPM analysis with stale-request guard
        const token = ++deck.bpmRequestToken;
        detectTrackBPM(track.streamUrl, track.rawUrl).then((bpm) => {
            if (token !== deck.bpmRequestToken) return;
            deck.baseBpm = bpm;
            updateDeckBpmDisplay(id);
        });
    }

    // --- 5. Track Drawer, Fetching & Drag-and-Drop ---
    let currentDrawerSource = 'local';
    let localTracksCache = null;
    let jamendoTracksCache = null;
    let activeTracks = [];
    let currentDraggedTrack = null;
    let jamendoSearchTimer = null;

    async function fetchMusicJsonTracks() {
        const urls = [MUSIC_JSON_CDN_URL, MUSIC_JSON_RAW_URL];

        const fetchFromUrl = async (url) => {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
            try {
                const res = await fetch(url, {
                    cache: 'no-cache',
                    signal: controller ? controller.signal : undefined
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                const rawTracks = Array.isArray(data) ? data : (Array.isArray(data?.tracks) ? data.tracks : null);
                if (rawTracks && rawTracks.length > 0) return rawTracks;
                throw new Error('Empty tracks');
            } finally {
                if (timer) clearTimeout(timer);
            }
        };

        try {
            return await Promise.any(urls.map(fetchFromUrl));
        } catch (e) {
            return null;
        }
    }

    function normalizeLocalTracks(rawList) {
        const seen = new Set();
        const result = [];
        for (const item of rawList) {
            const filename = (item.file || item.id || '').normalize('NFC');
            if (!filename || seen.has(filename)) continue;
            seen.add(filename);

            const encodedFile = encodeURIComponent(filename);
            const fallback = fallbackMetadataFromFilename(filename);
            const encodedCover = item.cover ? item.cover.split('/').map(encodeURIComponent).join('/') : '';
            const coverUrl = item.coverUrl || (encodedCover ? `https://cdn.jsdelivr.net/gh/sonip362/Video@main/${encodedCover}` : '');
            const coverRawUrl = item.coverRawUrl || (encodedCover ? `https://raw.githubusercontent.com/sonip362/Video/main/${encodedCover}` : '');

            result.push({
                id: item.id || filename,
                file: filename,
                streamUrl: item.streamUrl || (JSDELIVR_BASE + encodedFile),
                rawUrl: item.rawUrl || (GITHUB_RAW_BASE + encodedFile),
                coverUrl,
                coverRawUrl,
                title: item.title || fallback.title,
                artist: item.artist || fallback.artist,
                duration: item.duration || '0:00',
                sourceTag: 'Local'
            });
        }
        return result;
    }

    async function loadLocalLibrary() {
        if (localTracksCache) {
            activeTracks = localTracksCache;
            renderTrackList();
            return;
        }
        if (elTrackCount) elTrackCount.textContent = 'Loading...';
        const rawTracks = await fetchMusicJsonTracks();
        if (rawTracks && rawTracks.length > 0) {
            localTracksCache = normalizeLocalTracks(rawTracks);
        } else {
            localTracksCache = normalizeLocalTracks(DEFAULT_MP3_FILES.map((file) => ({ file })));
        }
        if (currentDrawerSource === 'local') {
            activeTracks = localTracksCache;
            renderTrackList();
        }
    }

    async function loadJamendoLibrary(query = '') {
        const cleanQuery = query.trim();
        if (!cleanQuery && jamendoTracksCache) {
            activeTracks = jamendoTracksCache;
            renderTrackList();
            return;
        }
        if (elTrackCount) elTrackCount.textContent = 'Loading...';

        let url = `https://api.jamendo.com/v3.0/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=40&order=popularity_total`;
        if (cleanQuery) {
            url += `&search=${encodeURIComponent(cleanQuery)}`;
        }

        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            const tracks = (Array.isArray(data?.results) ? data.results : []).map((item) => ({
                id: item.id,
                file: item.name,
                streamUrl: item.audio,
                rawUrl: item.audio,
                coverUrl: item.album_image || item.image || '',
                coverRawUrl: '',
                title: item.name || 'Untitled',
                artist: item.artist_name || 'Jamendo Artist',
                duration: formatTime(item.duration),
                sourceTag: 'Jamendo'
            }));

            if (!cleanQuery) {
                jamendoTracksCache = tracks;
            }
            if (currentDrawerSource === 'jamendo') {
                activeTracks = tracks;
                renderTrackList();
            }
        } catch (e) {
            if (currentDrawerSource === 'jamendo') {
                activeTracks = [];
                renderTrackList();
            }
        }
    }

    function renderTrackList() {
        if (!elTrackList) return;
        const query = (elSearchInput ? elSearchInput.value : '').trim().toLowerCase();
        const filtered = query
            ? activeTracks.filter((t) =>
                (t.title || '').toLowerCase().includes(query) ||
                (t.artist || '').toLowerCase().includes(query)
            )
            : activeTracks;

        if (elTrackCount) {
            elTrackCount.textContent = `${filtered.length} track${filtered.length !== 1 ? 's' : ''}`;
        }

        elTrackList.innerHTML = '';

        if (filtered.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'dj-track-empty';
            empty.textContent = 'No tracks found';
            elTrackList.appendChild(empty);
            return;
        }

        const frag = document.createDocumentFragment();
        filtered.forEach((track) => {
            const li = document.createElement('li');
            li.className = 'dj-track-item';
            li.setAttribute('draggable', 'true');

            const coverSrc = track.coverUrl || track.coverRawUrl || '';
            li.innerHTML = `
                <div class="dj-track-thumb" style="display:flex;align-items:center;justify-content:center;overflow:hidden;">
                    ${coverSrc ? `<img src="${escapeHtml(coverSrc)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:none;border:0;border-radius:0;">` : ''}
                    <svg class="dj-track-thumb-fallback" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/>
                    </svg>
                </div>
                <div class="dj-track-item-info">
                    <div class="dj-track-item-title">${escapeHtml(track.title)}</div>
                    <div class="dj-track-item-artist">${escapeHtml(track.artist)} · ${escapeHtml(track.duration)}</div>
                </div>
                <div class="dj-track-item-actions">
                    <button type="button" class="dj-load-a-btn" title="Load to Deck A">A</button>
                    <button type="button" class="dj-load-b-btn" title="Load to Deck B">B</button>
                </div>
            `;

            const img = li.querySelector('img');
            if (img) {
                let triedRaw = !track.coverUrl && Boolean(track.coverRawUrl);
                img.addEventListener('load', () => {
                    img.style.display = 'block';
                    const fallbackIcon = li.querySelector('.dj-track-thumb-fallback');
                    if (fallbackIcon) fallbackIcon.style.display = 'none';
                });
                img.addEventListener('error', () => {
                    if (!triedRaw && track.coverRawUrl && img.src !== track.coverRawUrl) {
                        triedRaw = true;
                        img.src = track.coverRawUrl;
                    } else {
                        img.style.display = 'none';
                    }
                });
            }

            li.querySelector('.dj-load-a-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                loadTrackToDeck('A', track);
            });

            li.querySelector('.dj-load-b-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                loadTrackToDeck('B', track);
            });

            li.addEventListener('dragstart', (e) => {
                currentDraggedTrack = track;
                li.classList.add('dragging');
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'copy';
                    try {
                        e.dataTransfer.setData('application/json', JSON.stringify(track));
                        e.dataTransfer.setData('text/plain', `${track.artist} - ${track.title}`);
                    } catch (err) { }
                }
            });

            li.addEventListener('dragend', () => {
                currentDraggedTrack = null;
                li.classList.remove('dragging');
                [decks.A.slot, decks.B.slot].forEach((slot) => {
                    if (slot) slot.classList.remove('drag-over');
                });
            });

            frag.appendChild(li);
        });

        elTrackList.appendChild(frag);
    }

    function openDrawer() {
        if (elDrawer) elDrawer.classList.add('open');
        if (btnDrawerToggle) btnDrawerToggle.setAttribute('aria-expanded', 'true');
    }

    function closeDrawer() {
        if (elDrawer) elDrawer.classList.remove('open');
        if (btnDrawerToggle) btnDrawerToggle.setAttribute('aria-expanded', 'false');
    }

    // --- Wire Global Controls ---
    function initGlobalListeners() {
        // Delegated Kill Buttons
        document.addEventListener('click', (e) => {
            const killBtn = e.target.closest('.dj-kill-btn[data-deck][data-band]');
            if (killBtn) {
                initDjAudio();
                toggleEqKill(killBtn.dataset.deck, killBtn.dataset.band);
            }
        });

        // Master Volume
        if (elMasterVolume) {
            elMasterVolume.addEventListener('input', () => {
                initDjAudio();
                applyMasterVolume();
            });
        }

        // Crossfader
        if (elCrossfader) {
            elCrossfader.addEventListener('input', () => {
                initDjAudio();
                applyCrossfader();
            });
            elCrossfader.addEventListener('dblclick', () => {
                initDjAudio();
                elCrossfader.value = '50';
                applyCrossfader();
            });
        }

        // Master Reverb Chips
        reverbChips.forEach((chip) => {
            chip.addEventListener('click', () => {
                initDjAudio();
                applyReverbType(chip.dataset.reverb || 'none');
            });
        });

        // Drawer Toggle & Close
        if (btnDrawerToggle) {
            btnDrawerToggle.addEventListener('click', () => {
                if (elDrawer && elDrawer.classList.contains('open')) {
                    closeDrawer();
                } else {
                    openDrawer();
                }
            });
        }
        if (btnDrawerClose) {
            btnDrawerClose.addEventListener('click', closeDrawer);
        }

        // Source Tabs
        sourceTabs.forEach((tab) => {
            tab.addEventListener('click', () => {
                const src = tab.dataset.source === 'jamendo' ? 'jamendo' : 'local';
                currentDrawerSource = src;
                sourceTabs.forEach((t) => {
                    const isActive = t === tab;
                    t.classList.toggle('active', isActive);
                    t.setAttribute('aria-selected', isActive ? 'true' : 'false');
                });
                if (src === 'local') {
                    loadLocalLibrary();
                } else {
                    loadJamendoLibrary(elSearchInput ? elSearchInput.value : '');
                }
            });
        });

        // Search Filter
        if (elSearchInput) {
            elSearchInput.addEventListener('input', () => {
                renderTrackList();
                if (currentDrawerSource === 'jamendo') {
                    if (jamendoSearchTimer) clearTimeout(jamendoSearchTimer);
                    jamendoSearchTimer = setTimeout(() => {
                        loadJamendoLibrary(elSearchInput.value);
                    }, 350);
                }
            });
        }
    }

    // --- Active Deck & Keyboard Shortcuts / Mixing Guide ---
    let activeDeckId = 'A';
    const elActiveDeckPill = document.getElementById('djActiveDeckIndicator');
    const elActiveDeckLabel = document.getElementById('djActiveDeckLabel');
    const btnDjInfo = document.getElementById('btnDjInfo');
    const djGuideModal = document.getElementById('djGuideModal');
    const btnDjGuideClose = document.getElementById('btnDjGuideClose');
    const btnDjGuideDone = document.getElementById('btnDjGuideDone');

    function setActiveDeck(id) {
        activeDeckId = id === 'B' ? 'B' : 'A';
        if (elActiveDeckLabel) elActiveDeckLabel.textContent = activeDeckId;
        if (decks.A.slot) decks.A.slot.classList.toggle('active-deck', activeDeckId === 'A');
        if (decks.B.slot) decks.B.slot.classList.toggle('active-deck', activeDeckId === 'B');
    }

    function openDjGuideModal() {
        if (!djGuideModal) return;
        djGuideModal.style.display = 'flex';
        void djGuideModal.offsetHeight;
        djGuideModal.classList.add('show');
    }

    function closeDjGuideModal() {
        if (!djGuideModal) return;
        djGuideModal.classList.remove('show');
        setTimeout(() => {
            if (!djGuideModal.classList.contains('show')) {
                djGuideModal.style.display = 'none';
            }
        }, 300);
    }

    function adjustSliderBy(slider, delta, handler) {
        if (!slider) return;
        const min = parseFloat(slider.min ?? 0);
        const max = parseFloat(slider.max ?? 100);
        const step = parseFloat(slider.step ?? 1);
        const cur = parseFloat(slider.value ?? 0);
        const next = clamp(Math.round((cur + delta) / step) * step, min, max);
        slider.value = String(next);
        if (typeof handler === 'function') handler();
    }

    function initKeyboardAndGuide() {
        setActiveDeck('A');

        if (elActiveDeckPill) {
            elActiveDeckPill.addEventListener('click', () => {
                setActiveDeck(activeDeckId === 'A' ? 'B' : 'A');
            });
        }
        if (btnDjInfo) btnDjInfo.addEventListener('click', openDjGuideModal);
        if (btnDjGuideClose) btnDjGuideClose.addEventListener('click', closeDjGuideModal);
        if (btnDjGuideDone) btnDjGuideDone.addEventListener('click', closeDjGuideModal);
        if (djGuideModal) {
            djGuideModal.addEventListener('click', (e) => {
                if (e.target === djGuideModal) closeDjGuideModal();
            });
        }

        const REVERB_ORDER = ['none', 'room', 'studio', 'hall', 'arena'];

        document.addEventListener('keydown', (e) => {
            const target = e.target;
            const isTyping = target && (
                target.tagName === 'INPUT' && target.type !== 'range' ||
                target.tagName === 'TEXTAREA' ||
                target.isContentEditable
            );

            if (e.key === 'Escape') {
                if (isTyping && target.blur) target.blur();
                if (djGuideModal && djGuideModal.classList.contains('show')) closeDjGuideModal();
                if (elDrawer && elDrawer.classList.contains('open')) closeDrawer();
                return;
            }

            if (isTyping) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            const key = e.key.toLowerCase();
            const deck = decks[activeDeckId];
            if (!deck) return;

            // Open/Close Shortcuts & Guide
            if (e.key === '?' || e.key === '/') {
                e.preventDefault();
                if (djGuideModal && djGuideModal.classList.contains('show')) closeDjGuideModal();
                else openDjGuideModal();
                return;
            }

            // Switch Active Deck (stays active until switched)
            if (key === 'a') {
                e.preventDefault();
                setActiveDeck('A');
                return;
            }
            if (key === 'b') {
                e.preventDefault();
                setActiveDeck('B');
                return;
            }

            // Library Drawer Toggle
            if (key === 'l') {
                e.preventDefault();
                if (elDrawer && elDrawer.classList.contains('open')) closeDrawer();
                else openDrawer();
                return;
            }

            // Play / Pause Active Deck
            if (e.code === 'Space') {
                e.preventDefault();
                initDjAudio();
                if (deck.audio && deck.audio.src) {
                    if (deck.audio.paused) deck.audio.play().catch(() => {});
                    else deck.audio.pause();
                }
                return;
            }

            // Cue / Sync / Tap / Key Lock
            if (key === 'q') {
                e.preventDefault();
                deck.btnCue?.click();
                return;
            }
            if (key === 's') {
                e.preventDefault();
                deck.btnSync?.click();
                return;
            }
            if (key === 'w') {
                e.preventDefault();
                deck.btnTap?.click();
                return;
            }
            if (key === 'x') {
                e.preventDefault();
                deck.btnPitchLock?.click();
                return;
            }

            // Channel Volume: V = Up, C = Down
            if (key === 'v') {
                e.preventDefault();
                initDjAudio();
                adjustSliderBy(deck.volSlider, 5, () => applyChannelVolume(activeDeckId));
                return;
            }
            if (key === 'c') {
                e.preventDefault();
                initDjAudio();
                adjustSliderBy(deck.volSlider, -5, () => applyChannelVolume(activeDeckId));
                return;
            }

            // EQ Kills: 1 High, 2 Mid, 3 Low
            if (e.key === '1') { e.preventDefault(); initDjAudio(); toggleEqKill(activeDeckId, 'high'); return; }
            if (e.key === '2') { e.preventDefault(); initDjAudio(); toggleEqKill(activeDeckId, 'mid'); return; }
            if (e.key === '3') { e.preventDefault(); initDjAudio(); toggleEqKill(activeDeckId, 'low'); return; }

            // High EQ: E = Up, D = Down
            if (key === 'e' || key === 'd') {
                e.preventDefault();
                initDjAudio();
                if (deck.killed.high) {
                    deck.killed.high = false;
                    setKillButtonVisual(activeDeckId, 'high', false);
                }
                adjustSliderBy(deck.eqSliders.high, key === 'e' ? 2 : -2, () => applyEqBand(activeDeckId, 'high'));
                return;
            }

            // Mid EQ: R = Up, F = Down
            if (key === 'r' || key === 'f') {
                e.preventDefault();
                initDjAudio();
                if (deck.killed.mid) {
                    deck.killed.mid = false;
                    setKillButtonVisual(activeDeckId, 'mid', false);
                }
                adjustSliderBy(deck.eqSliders.mid, key === 'r' ? 2 : -2, () => applyEqBand(activeDeckId, 'mid'));
                return;
            }

            // Low EQ: T = Up, G = Down
            if (key === 't' || key === 'g') {
                e.preventDefault();
                initDjAudio();
                if (deck.killed.low) {
                    deck.killed.low = false;
                    setKillButtonVisual(activeDeckId, 'low', false);
                }
                adjustSliderBy(deck.eqSliders.low, key === 't' ? 2 : -2, () => applyEqBand(activeDeckId, 'low'));
                return;
            }

            // Color Filter: Y = Up (HPF), H = Down (LPF)
            if (key === 'y' || key === 'h') {
                e.preventDefault();
                initDjAudio();
                adjustSliderBy(deck.filterSlider, key === 'y' ? 10 : -10, () => applyColorFilter(activeDeckId));
                return;
            }

            // Reverb Send: U = Up, J = Down
            if (key === 'u' || key === 'j') {
                e.preventDefault();
                initDjAudio();
                adjustSliderBy(deck.reverbSendSlider, key === 'u' ? 5 : -5, () => applyReverbSend(activeDeckId));
                return;
            }

            // Tempo / BPM Fader: I = Up, K = Down (Shift for fine 0.5%)
            if (key === 'i' || key === 'k') {
                e.preventDefault();
                const step = e.shiftKey ? 0.5 : 1;
                adjustSliderBy(deck.tempoSlider, key === 'i' ? step : -step, () => applyDeckTempo(activeDeckId));
                return;
            }

            // 0 resets Active Deck EQ & Color Filter to 0
            if (e.key === '0') {
                e.preventDefault();
                initDjAudio();
                ['high', 'mid', 'low'].forEach((band) => {
                    deck.killed[band] = false;
                    setKillButtonVisual(activeDeckId, band, false);
                    if (deck.eqSliders[band]) deck.eqSliders[band].value = '0';
                    applyEqBand(activeDeckId, band);
                });
                if (deck.filterSlider) {
                    deck.filterSlider.value = '0';
                    applyColorFilter(activeDeckId);
                }
                return;
            }

            // Seek Active Deck: [ = -5s, ] = +5s
            if (e.key === '[' || e.key === ']') {
                e.preventDefault();
                if (deck.audio && Number.isFinite(deck.audio.duration)) {
                    const delta = e.key === ']' ? 5 : -5;
                    deck.audio.currentTime = clamp(deck.audio.currentTime + delta, 0, deck.audio.duration);
                    updateDeckTimeUI(activeDeckId);
                }
                return;
            }

            // Crossfader: ArrowLeft / ArrowRight (Shift snaps 0 / 50 / 100)
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                initDjAudio();
                if (!elCrossfader) return;
                if (e.shiftKey) {
                    const cur = parseFloat(elCrossfader.value ?? 50);
                    if (e.key === 'ArrowLeft') elCrossfader.value = cur > 55 ? '50' : '0';
                    else elCrossfader.value = cur < 45 ? '50' : '100';
                    applyCrossfader();
                } else {
                    adjustSliderBy(elCrossfader, e.key === 'ArrowRight' ? 5 : -5, applyCrossfader);
                }
                return;
            }

            // Master Volume: ArrowUp / ArrowDown
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                initDjAudio();
                adjustSliderBy(elMasterVolume, e.key === 'ArrowUp' ? 5 : -5, applyMasterVolume);
                return;
            }

            // Cycle Master Reverb: M
            if (key === 'm') {
                e.preventDefault();
                initDjAudio();
                const idx = REVERB_ORDER.indexOf(activeReverbType);
                const nextType = REVERB_ORDER[(idx + 1) % REVERB_ORDER.length];
                applyReverbType(nextType);
            }
        });
    }

    // --- Bootstrap ---
    setupDeckListeners('A');
    setupDeckListeners('B');
    initGlobalListeners();
    initKeyboardAndGuide();
    applyAllAudioParams();
    loadLocalLibrary();
})();

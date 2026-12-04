(function () {
    'use strict';

    window.SpatialEngines = window.SpatialEngines || {};

    const STORAGE_KEY = 'streamer_resonance_config';
    const SPEAKER_KEYS = ['L', 'R', 'C', 'W', 'Ls', 'Rs', 'Lb', 'Rb'];

    const DEFAULT_CONFIG = {
        width: 7.5,
        height: 4.0,
        depth: 8.5,
        material: 'wood-panel',
        speakers: {
            L: [-1.8, 0.2, -2.0],
            R: [1.8, 0.2, -2.0],
            C: [0.0, 0.2, -2.4],
            W: [0.55, -0.3, -2.35],
            Ls: [-2.5, 0.2, 0.0],
            Rs: [2.5, 0.2, 0.0],
            Lb: [-1.8, 0.3, 2.1],
            Rb: [1.8, 0.3, 2.1]
        }
    };

    const VALID_MATERIALS = new Set([
        'transparent',
        'acoustic-ceiling-tiles',
        'brick-bare',
        'brick-painted',
        'concrete-block-coarse',
        'concrete-block-painted',
        'curtain-heavy',
        'fiber-glass-insulation',
        'glass-thin',
        'glass-thick',
        'grass',
        'linoleum-on-concrete',
        'marble',
        'metal',
        'parquet-on-concrete',
        'plaster-smooth',
        'plywood-panel',
        'polished-concrete-or-tile',
        'sheetrock',
        'water-or-ice-surface',
        'wood-ceiling',
        'wood-panel',
        'uniform'
    ]);

    function clamp(val, min, max) {
        const n = Number(val);
        if (!Number.isFinite(n)) return min;
        return Math.min(max, Math.max(min, n));
    }

    function cloneSpeakers(spk) {
        const out = {};
        for (const k of SPEAKER_KEYS) {
            const src = spk && Array.isArray(spk[k]) ? spk[k] : DEFAULT_CONFIG.speakers[k];
            out[k] = [src[0], src[1], src[2]];
        }
        return out;
    }

    function cloneConfig(cfg) {
        return {
            width: cfg.width,
            height: cfg.height,
            depth: cfg.depth,
            material: cfg.material,
            materials: cfg.materials ? { ...cfg.materials } : null,
            speakers: cloneSpeakers(cfg.speakers),
            leftPos: cfg.speakers.L.slice(),
            rightPos: cfg.speakers.R.slice()
        };
    }

    function sanitizeSpeakerPos(pos, fallback, width, height, depth) {
        const arr = Array.isArray(pos) && pos.length >= 3 ? pos : fallback;
        const maxX = Math.max(0.2, width / 2 - 0.25);
        const maxY = Math.max(0.2, height / 2 - 0.2);
        const maxZ = Math.max(0.2, depth / 2 - 0.25);
        return [
            clamp(arr[0], -maxX, maxX),
            clamp(arr[1], -maxY, maxY),
            clamp(arr[2], -maxZ, maxZ)
        ];
    }

    function sanitizeMaterials(rawMats, fallbackMat) {
        if (!rawMats || typeof rawMats !== 'object') return null;
        const walls = ['left', 'right', 'front', 'back', 'down', 'up'];
        const out = {};
        let hasAny = false;
        for (const w of walls) {
            if (VALID_MATERIALS.has(rawMats[w])) {
                out[w] = rawMats[w];
                hasAny = true;
            } else {
                out[w] = w === 'down' ? 'wood-panel' : (w === 'up' ? 'acoustic-ceiling-tiles' : fallbackMat);
            }
        }
        return hasAny ? out : null;
    }

    function sanitizeConfig(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const width = clamp(src.width ?? DEFAULT_CONFIG.width, 2, 20);
        const height = clamp(src.height ?? DEFAULT_CONFIG.height, 2, 12);
        const depth = clamp(src.depth ?? DEFAULT_CONFIG.depth, 2, 20);
        const material = VALID_MATERIALS.has(src.material) ? src.material : DEFAULT_CONFIG.material;
        const materials = sanitizeMaterials(src.materials, material);

        const rawSpeakers = src.speakers && typeof src.speakers === 'object' ? src.speakers : {};
        // Backward compatibility with legacy leftPos/rightPos keys
        if (!rawSpeakers.L && Array.isArray(src.leftPos)) rawSpeakers.L = src.leftPos;
        if (!rawSpeakers.R && Array.isArray(src.rightPos)) rawSpeakers.R = src.rightPos;

        const speakers = {};
        for (const k of SPEAKER_KEYS) {
            speakers[k] = sanitizeSpeakerPos(rawSpeakers[k], DEFAULT_CONFIG.speakers[k], width, height, depth);
        }

        return { width, height, depth, material, materials, speakers };
    }

    function loadSavedConfig() {
        try {
            if (typeof localStorage !== 'undefined') {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    return sanitizeConfig(JSON.parse(raw));
                }
            }
        } catch (err) {
            // Ignore malformed storage data
        }
        return sanitizeConfig(DEFAULT_CONFIG);
    }

    function saveConfig(cfg) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    width: cfg.width,
                    height: cfg.height,
                    depth: cfg.depth,
                    material: cfg.material,
                    speakers: cfg.speakers
                }));
            }
        } catch (err) {
            // Ignore storage quota/privacy errors
        }
    }

    let currentConfig = loadSavedConfig();
    let input = null;
    let output = null;
    let scene = null;
    let splitter = null;
    let sources = {};
    let isAvailable = false;
    let isEnabled = false;
    let lastRoomKey = '';
    const BASE_GAINS = {
        L: 0.65,
        R: 0.65,
        C: 0.55,
        W: 0.75,
        Ls: 0.42,
        Rs: 0.42,
        Lb: 0.36,
        Rb: 0.36
    };

    function applyConfigToScene() {
        if (!scene) return;
        const wallMats = currentConfig.materials || {
            left: currentConfig.material,
            right: currentConfig.material,
            front: currentConfig.material,
            back: currentConfig.material,
            down: 'wood-panel',
            up: 'acoustic-ceiling-tiles'
        };
        const roomKey = `${currentConfig.width}|${currentConfig.height}|${currentConfig.depth}|${JSON.stringify(wallMats)}`;
        if (roomKey !== lastRoomKey) {
            lastRoomKey = roomKey;
            scene.setRoomProperties(
                {
                    width: currentConfig.width,
                    height: currentConfig.height,
                    depth: currentConfig.depth
                },
                wallMats
            );
        }

        for (const k of SPEAKER_KEYS) {
            const srcNode = sources[k];
            const pos = currentConfig.speakers[k];
            if (srcNode && pos) {
                srcNode.setPosition(pos[0], pos[1], pos[2]);
            }
        }
    }

    window.SpatialEngines['resonance'] = {
        id: 'resonance',

        init(audioCtx, inputNode, outputNode) {
            input = inputNode;
            output = outputNode;
            isEnabled = false;
            lastRoomKey = '';
            currentConfig = loadSavedConfig();

            if (typeof window.ResonanceAudio !== 'function') {
                isAvailable = false;
                scene = null;
                splitter = null;
                sources = {};
                return;
            }

            try {
                scene = new window.ResonanceAudio(audioCtx);
                scene.setListenerPosition(0, 0, 0);

                splitter = audioCtx.createChannelSplitter(2);

                // Create 7.1 virtual speaker array in Resonance Audio
                sources = {
                    L: scene.createSource({ position: currentConfig.speakers.L, gain: 0.65 }),
                    R: scene.createSource({ position: currentConfig.speakers.R, gain: 0.65 }),
                    C: scene.createSource({ position: currentConfig.speakers.C, gain: 0.55 }),
                    W: scene.createSource({ position: currentConfig.speakers.W, gain: 0.75 }),
                    Ls: scene.createSource({ position: currentConfig.speakers.Ls, gain: 0.42 }),
                    Rs: scene.createSource({ position: currentConfig.speakers.Rs, gain: 0.42 }),
                    Lb: scene.createSource({ position: currentConfig.speakers.Lb, gain: 0.36 }),
                    Rb: scene.createSource({ position: currentConfig.speakers.Rb, gain: 0.36 })
                };

                // 1) Front L & R (high-passed above 120Hz so W handles sub-bass cleanly)
                const frontHpL = audioCtx.createBiquadFilter();
                frontHpL.type = 'highpass';
                frontHpL.frequency.value = 120;
                const frontHpR = audioCtx.createBiquadFilter();
                frontHpR.type = 'highpass';
                frontHpR.frequency.value = 120;
                splitter.connect(frontHpL, 0);
                splitter.connect(frontHpR, 1);
                frontHpL.connect(sources.L.input);
                frontHpR.connect(sources.R.input);

                // 2) Center (C): Vocal/midrange mono sum (220Hz - 6.5kHz)
                const centerSum = audioCtx.createGain();
                centerSum.gain.value = 0.5;
                const centerHp = audioCtx.createBiquadFilter();
                centerHp.type = 'highpass';
                centerHp.frequency.value = 220;
                const centerLp = audioCtx.createBiquadFilter();
                centerLp.type = 'lowpass';
                centerLp.frequency.value = 6500;
                splitter.connect(centerSum, 0);
                splitter.connect(centerSum, 1);
                centerSum.connect(centerHp);
                centerHp.connect(centerLp);
                centerLp.connect(sources.C.input);

                // 3) Subwoofer / LFE (W): Mono sum low-passed at 120Hz
                const subSum = audioCtx.createGain();
                subSum.gain.value = 0.5;
                const subLp = audioCtx.createBiquadFilter();
                subLp.type = 'lowpass';
                subLp.frequency.value = 120;
                splitter.connect(subSum, 0);
                splitter.connect(subSum, 1);
                subSum.connect(subLp);
                subLp.connect(sources.W.input);

                // 4) Side Surrounds (Ls, Rs): L-R and R-L difference with 10ms Haas delay & 4.5kHz rolloff
                const invR = audioCtx.createGain();
                invR.gain.value = -1;
                splitter.connect(invR, 1);

                const invL = audioCtx.createGain();
                invL.gain.value = -1;
                splitter.connect(invL, 0);

                const lsSum = audioCtx.createGain();
                lsSum.gain.value = 0.5;
                splitter.connect(lsSum, 0);
                invR.connect(lsSum);

                const rsSum = audioCtx.createGain();
                rsSum.gain.value = 0.5;
                splitter.connect(rsSum, 1);
                invL.connect(rsSum);

                const lsDelay = audioCtx.createDelay(0.05);
                lsDelay.delayTime.value = 0.01;
                const rsDelay = audioCtx.createDelay(0.05);
                rsDelay.delayTime.value = 0.01;

                const lsLp = audioCtx.createBiquadFilter();
                lsLp.type = 'lowpass';
                lsLp.frequency.value = 4500;
                const rsLp = audioCtx.createBiquadFilter();
                rsLp.type = 'lowpass';
                rsLp.frequency.value = 4500;

                lsSum.connect(lsDelay);
                lsDelay.connect(lsLp);
                lsLp.connect(sources.Ls.input);

                rsSum.connect(rsDelay);
                rsDelay.connect(rsLp);
                rsLp.connect(sources.Rs.input);

                // 5) Back Surrounds (Lb, Rb): 22ms diffuse delay & 2.8kHz rolloff
                const lbDelay = audioCtx.createDelay(0.05);
                lbDelay.delayTime.value = 0.022;
                const rbDelay = audioCtx.createDelay(0.05);
                rbDelay.delayTime.value = 0.022;

                const lbLp = audioCtx.createBiquadFilter();
                lbLp.type = 'lowpass';
                lbLp.frequency.value = 2800;
                const rbLp = audioCtx.createBiquadFilter();
                rbLp.type = 'lowpass';
                rbLp.frequency.value = 2800;

                splitter.connect(lbDelay, 0);
                lbDelay.connect(lbLp);
                lbLp.connect(sources.Lb.input);

                splitter.connect(rbDelay, 1);
                rbDelay.connect(rbLp);
                rbLp.connect(sources.Rb.input);

                applyConfigToScene();
                isAvailable = true;
            } catch (err) {
                isAvailable = false;
                scene = null;
                splitter = null;
                sources = {};
            }
        },

        enable(isPlaying) {
            if (!isAvailable || !scene || !splitter || !input || !output) {
                return false;
            }
            if (isEnabled) {
                return true;
            }

            input.connect(splitter);
            scene.output.connect(output);
            isEnabled = true;
            return true;
        },

        disable() {
            if (input && splitter) {
                try {
                    input.disconnect(splitter);
                } catch (err) {
                    // Ignore if already disconnected
                }
            }
            if (scene && scene.output && output) {
                try {
                    scene.output.disconnect(output);
                } catch (err) {
                    // Ignore if already disconnected
                }
            }
            isEnabled = false;
        },

        getConfig() {
            return cloneConfig(currentConfig);
        },

        setConfig(partial, options) {
            const p = partial && typeof partial === 'object' ? partial : {};
            const opts = options && typeof options === 'object' ? options : {};
            const mergedSpeakers = cloneSpeakers(currentConfig.speakers);
            if (p.speakers && typeof p.speakers === 'object') {
                for (const k of SPEAKER_KEYS) {
                    if (Array.isArray(p.speakers[k])) {
                        mergedSpeakers[k] = p.speakers[k].slice();
                    }
                }
            }
            if (Array.isArray(p.leftPos)) mergedSpeakers.L = p.leftPos.slice();
            if (Array.isArray(p.rightPos)) mergedSpeakers.R = p.rightPos.slice();

            if (typeof p.material === 'string' && !p.materials) {
                p.materials = null;
            }
            const merged = {
                ...currentConfig,
                ...p,
                speakers: mergedSpeakers
            };
            currentConfig = sanitizeConfig(merged);
            if (!opts.skipSave) {
                saveConfig(currentConfig);
            }
            applyConfigToScene();
            return cloneConfig(currentConfig);
        },

        resetConfig() {
            currentConfig = sanitizeConfig(DEFAULT_CONFIG);
            saveConfig(currentConfig);
            applyConfigToScene();
            this.setOrbitFocus(false);
            return cloneConfig(currentConfig);
        },

        setOrbitFocus(active) {
            if (!scene) return;
            const cPos = currentConfig.speakers.C || [0, 0.2, -2.4];
            const cLen = Math.hypot(cPos[0], cPos[2]) || 1;
            const fx = cPos[0] / cLen;
            const fz = cPos[2] / cLen;

            for (const k of SPEAKER_KEYS) {
                const srcNode = sources[k];
                const base = BASE_GAINS[k] || 0.5;
                if (!srcNode || typeof srcNode.setGain !== 'function') continue;

                if (!active) {
                    srcNode.setGain(base);
                } else {
                    const pos = currentConfig.speakers[k];
                    const len = Math.hypot(pos[0], pos[2]) || 1;
                    const dot = (pos[0] * fx + pos[2] * fz) / len; // -1 (opposite side) .. +1 (active side)
                    // Smooth cardioid head-shadow: active side 1.2x, opposite side drops to 0.10x
                    const weight = 0.10 + 1.10 * Math.pow((dot + 1) * 0.5, 1.8);
                    srcNode.setGain(base * weight);
                }
            }
        },

        onPlay() {},

        onPause() {}
    };
})();

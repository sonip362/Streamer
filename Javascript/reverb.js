// --- Reverb (Algorithmic Convolver with Impulse Response Cache) ---
const impulseResponseCache = new Map();

function buildImpulseResponse(ctx, duration, decay) {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
        const channel = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) {
            const time = i / sampleRate;
            // Exponential decay envelope for realistic acoustic tails
            const decayEnvelope = Math.exp(-time * (4.5 / duration));

            // Random white noise
            const noise = (Math.random() * 2 - 1);

            // Early reflections (dense initial echoes for room acoustics)
            let reflection = 0;
            if (time < 0.08 && (i % 250 === 0 || i % 370 === 0)) {
                reflection = (Math.random() * 2 - 1) * 0.9;
            }

            channel[i] = (noise * 0.7 + reflection * 0.5) * decayEnvelope;
        }
    }
    return impulse;
}

function getCachedImpulseResponse(ctx, duration, decay) {
    const key = `${duration}_${decay}_${ctx.sampleRate}`;
    if (impulseResponseCache.has(key)) {
        return impulseResponseCache.get(key);
    }
    const impulse = buildImpulseResponse(ctx, duration, decay);
    impulseResponseCache.set(key, impulse);
    return impulse;
}

const REVERB_SETTINGS = {
    none: { dry: 1.00, wet: 0.00, delay: 0.000, duration: 0, decay: 0, cutoff: 20000 },
    room: { dry: 0.85, wet: 0.70, delay: 0.015, duration: 1.2, decay: 2.5, cutoff: 4200 },
    studio: { dry: 0.80, wet: 0.85, delay: 0.025, duration: 1.8, decay: 3.0, cutoff: 5500 },
    hall: { dry: 0.60, wet: 1.15, delay: 0.045, duration: 3.4, decay: 2.0, cutoff: 3500 },
    arena: { dry: 0.40, wet: 1.50, delay: 0.065, duration: 5.5, decay: 1.3, cutoff: 2600 },
};

function applyReverbRouting() {
    if (!audioCtx) return;

    // Disconnect any old reverb nodes
    if (reverbNode) { try { reverbNode.disconnect(); } catch (e) { } reverbNode = null; }
    if (reverbFilterNode) { try { reverbFilterNode.disconnect(); } catch (e) { } reverbFilterNode = null; }
    if (reverbGainNode) { try { reverbGainNode.disconnect(); } catch (e) { } reverbGainNode = null; }
    if (reverbDelayNode) { try { reverbDelayNode.disconnect(); } catch (e) { } reverbDelayNode = null; }

    const settings = REVERB_SETTINGS[currentReverbType] || REVERB_SETTINGS.none;

    if (eqBusNode) {
        eqBusNode.gain.value = settings.dry;
    }

    // When none is selected, leave nodes disconnected (0 CPU cost)
    if (currentReverbType === 'none') {
        if (eqBusNode) eqBusNode.gain.value = 1.0;
        return;
    }

    reverbDelayNode = audioCtx.createDelay(0.2);
    reverbDelayNode.delayTime.value = settings.delay;

    reverbNode = audioCtx.createConvolver();
    reverbNode.buffer = getCachedImpulseResponse(audioCtx, settings.duration, settings.decay);

    reverbFilterNode = audioCtx.createBiquadFilter();
    reverbFilterNode.type = 'lowpass';
    reverbFilterNode.frequency.value = settings.cutoff;

    reverbGainNode = audioCtx.createGain();
    reverbGainNode.gain.value = settings.wet;

    // Route: eqBusNode -> pre-delay -> convolver -> lowpass filter -> wet gain -> analyser
    const reverbSource = eqBusNode || (eqNodes.length > 0 ? eqNodes[eqNodes.length - 1] : dryGainNode);
    if (reverbSource) {
        reverbSource.connect(reverbDelayNode);
        reverbDelayNode.connect(reverbNode);
        reverbNode.connect(reverbFilterNode);
        reverbFilterNode.connect(reverbGainNode);
        reverbGainNode.connect(analyser);
    }
}

document.querySelectorAll('.reverb-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        currentReverbType = chip.dataset.reverb;
        document.querySelectorAll('.reverb-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        if (audioCtx) {
            applyReverbRouting();
        }
    });
});


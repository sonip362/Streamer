(function () {
    'use strict';

    let ctx = null;
    let inNode = null;
    let outNode = null;
    let splitter = null;
    let masterGain = null;
    let isEnabled = false;

    function setPannerPosition(panner, x, y, z) {
        if (typeof panner.positionX !== 'undefined') {
            panner.positionX.value = x;
            panner.positionY.value = y;
            panner.positionZ.value = z;
        } else if (typeof panner.setPosition === 'function') {
            panner.setPosition(x, y, z);
        }
    }

    function createFixedHRTFPanner(audioCtx, x, y, z) {
        const panner = audioCtx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'linear';
        panner.rolloffFactor = 0;
        panner.coneOuterGain = 1;
        setPannerPosition(panner, x, y, z);
        return panner;
    }

    function createLowPass(audioCtx, freq) {
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = freq;
        filter.Q.value = 0.707;
        return filter;
    }

    function createGain(audioCtx, value) {
        const gain = audioCtx.createGain();
        gain.gain.value = value;
        return gain;
    }

    function buildGraph(audioCtx) {
        splitter = audioCtx.createChannelSplitter(2);
        masterGain = createGain(audioCtx, 0.9);

        // 1. Mid bus: 0.5 * (L + R) routed to front-center (anchors vocals & bass cleanly)
        const midL = createGain(audioCtx, 0.5);
        const midR = createGain(audioCtx, 0.5);
        const midBus = createGain(audioCtx, 1.0);
        splitter.connect(midL, 0);
        splitter.connect(midR, 1);
        midL.connect(midBus);
        midR.connect(midBus);
        midBus.connect(masterGain);

        // 2. Side bus: 0.5*(L-R) and 0.5*(R-L) into fixed wide-angle HRTF PannerNodes
        const sideLFromL = createGain(audioCtx, 0.5);
        const sideLFromR = createGain(audioCtx, -0.5);
        const sideLBus = createGain(audioCtx, 1.0);
        const sideLPanner = createFixedHRTFPanner(audioCtx, -2.2, 0.4, -0.8);
        splitter.connect(sideLFromL, 0);
        splitter.connect(sideLFromR, 1);
        sideLFromL.connect(sideLBus);
        sideLFromR.connect(sideLBus);
        sideLBus.connect(sideLPanner);
        sideLPanner.connect(masterGain);

        const sideRFromR = createGain(audioCtx, 0.5);
        const sideRFromL = createGain(audioCtx, -0.5);
        const sideRBus = createGain(audioCtx, 1.0);
        const sideRPanner = createFixedHRTFPanner(audioCtx, 2.2, 0.4, -0.8);
        splitter.connect(sideRFromR, 1);
        splitter.connect(sideRFromL, 0);
        sideRFromR.connect(sideRBus);
        sideRFromL.connect(sideRBus);
        sideRBus.connect(sideRPanner);
        sideRPanner.connect(masterGain);

        // 3. Subtle binaural crossfeed (~0.25ms delay + 1800Hz LPF at ~0.18 gain)
        const crossfeedMerger = audioCtx.createChannelMerger(2);

        const cfDelayLR = audioCtx.createDelay(0.05);
        cfDelayLR.delayTime.value = 0.00025;
        const cfFilterLR = createLowPass(audioCtx, 1800);
        const cfGainLR = createGain(audioCtx, 0.18);
        splitter.connect(cfDelayLR, 0);
        cfDelayLR.connect(cfFilterLR);
        cfFilterLR.connect(cfGainLR);
        cfGainLR.connect(crossfeedMerger, 0, 1);

        const cfDelayRL = audioCtx.createDelay(0.05);
        cfDelayRL.delayTime.value = 0.00025;
        const cfFilterRL = createLowPass(audioCtx, 1800);
        const cfGainRL = createGain(audioCtx, 0.18);
        splitter.connect(cfDelayRL, 1);
        cfDelayRL.connect(cfFilterRL);
        cfFilterRL.connect(cfGainRL);
        cfGainRL.connect(crossfeedMerger, 0, 0);

        crossfeedMerger.connect(masterGain);

        // 4. Light early room reflections (~14ms & ~23ms short delay taps at ~0.12 gain)
        const reflMerger = audioCtx.createChannelMerger(2);

        const reflDelay1 = audioCtx.createDelay(0.1);
        reflDelay1.delayTime.value = 0.014;
        const reflFilter1 = createLowPass(audioCtx, 3200);
        const reflGain1 = createGain(audioCtx, 0.12);
        splitter.connect(reflDelay1, 0);
        reflDelay1.connect(reflFilter1);
        reflFilter1.connect(reflGain1);
        reflGain1.connect(reflMerger, 0, 1);

        const reflDelay2 = audioCtx.createDelay(0.1);
        reflDelay2.delayTime.value = 0.023;
        const reflFilter2 = createLowPass(audioCtx, 2800);
        const reflGain2 = createGain(audioCtx, 0.12);
        splitter.connect(reflDelay2, 1);
        reflDelay2.connect(reflFilter2);
        reflFilter2.connect(reflGain2);
        reflGain2.connect(reflMerger, 0, 0);

        reflMerger.connect(masterGain);
    }

    window.SpatialEngines = window.SpatialEngines || {};
    window.SpatialEngines['surround'] = {
        id: 'surround',

        init(audioCtx, inputNode, outputNode) {
            if (!audioCtx || !inputNode || !outputNode) return;
            if (isEnabled) {
                this.disable();
            }
            ctx = audioCtx;
            inNode = inputNode;
            outNode = outputNode;
            buildGraph(ctx);
        },

        enable(/* isPlaying */) {
            if (!ctx || !inNode || !outNode || !splitter || !masterGain) {
                return false;
            }
            if (isEnabled) {
                return true;
            }
            inNode.connect(splitter);
            masterGain.connect(outNode);
            isEnabled = true;
            return true;
        },

        disable() {
            if (inNode && splitter) {
                try {
                    inNode.disconnect(splitter);
                } catch (_) {
                    // Already disconnected
                }
            }
            if (masterGain && outNode) {
                try {
                    masterGain.disconnect(outNode);
                } catch (_) {
                    // Already disconnected
                }
            }
            isEnabled = false;
        },

        onPlay() {},

        onPause() {}
    };
})();

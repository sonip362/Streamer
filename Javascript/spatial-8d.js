(function () {
    'use strict';

    let ctx = null;
    let inNode = null;
    let outNode = null;
    let pannerNode = null;
    let orbitInterval = null;
    let orbitAngle = 0;
    let isEnabled = false;

    function setPannerPosition(x, y, z) {
        if (!pannerNode) return;
        if (pannerNode.positionX) {
            pannerNode.positionX.value = x;
            pannerNode.positionY.value = y;
            pannerNode.positionZ.value = z;
        } else {
            pannerNode.setPosition(x, y, z);
        }
    }

    function updateOrbit() {
        if (!isEnabled || !pannerNode) return;

        orbitAngle += 0.014;
        const radius = 1.5;
        const x = Math.sin(orbitAngle) * radius;
        const z = Math.cos(orbitAngle) * radius;
        const y = Math.sin(orbitAngle * 0.45) * 1.2;

        setPannerPosition(x, y, z);
    }

    const engine8D = {
        id: '8d',

        init(audioCtx, inputNode, outputNode) {
            this.onPause();
            isEnabled = false;
            orbitAngle = 0;

            ctx = audioCtx || null;
            inNode = inputNode || null;
            outNode = outputNode || null;

            if (!ctx) {
                pannerNode = null;
                return;
            }

            pannerNode = ctx.createPanner();
            pannerNode.panningModel = 'HRTF';
            pannerNode.distanceModel = 'linear';
            pannerNode.rolloffFactor = 0;
            pannerNode.coneOuterGain = 1;

            setPannerPosition(0, 0, 1);
        },

        enable(isPlaying) {
            if (!ctx || !inNode || !outNode || !pannerNode) return false;

            try { inNode.connect(pannerNode); } catch (e) { }
            try { pannerNode.connect(outNode); } catch (e) { }

            isEnabled = true;

            if (isPlaying) {
                this.onPlay();
            }

            return true;
        },

        disable() {
            isEnabled = false;
            this.onPause();
            setPannerPosition(0, 0, 1);

            if (inNode && pannerNode) {
                try { inNode.disconnect(pannerNode); } catch (e) { }
            }
            if (pannerNode && outNode) {
                try { pannerNode.disconnect(outNode); } catch (e) { }
            }
        },

        onPlay() {
            this.onPause();
            if (!isEnabled || !ctx || !pannerNode) return;
            orbitInterval = setInterval(updateOrbit, 35);
        },

        onPause() {
            if (orbitInterval) {
                clearInterval(orbitInterval);
                orbitInterval = null;
            }
        }
    };

    window.SpatialEngines = window.SpatialEngines || {};
    window.SpatialEngines['8d'] = engine8D;
})();

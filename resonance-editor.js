(function () {
    'use strict';

    const SPEAKER_KEYS = ['L', 'R', 'C', 'W', 'Ls', 'Rs', 'Lb', 'Rb'];

    const DEFAULT_CONFIG = {
        width: 7.5,
        depth: 8.5,
        height: 4.0,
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

    const modal = document.getElementById('resonanceEditorModal');
    const btnClose = document.getElementById('btnResonanceClose');
    const btnDone = document.getElementById('btnResonanceDone');
    const btnReset = document.getElementById('btnResonanceReset');
    const canvas = document.getElementById('resonanceRoomCanvas');
    const readout = document.getElementById('resRoomReadout');

    const widthSlider = document.getElementById('resWidthSlider');
    const widthVal = document.getElementById('resWidthVal');
    const depthSlider = document.getElementById('resDepthSlider');
    const depthVal = document.getElementById('resDepthVal');
    const heightSlider = document.getElementById('resHeightSlider');
    const heightVal = document.getElementById('resHeightVal');

    const btnSymV = document.getElementById('btnResSymV');
    const btnSymH = document.getElementById('btnResSymH');
    const btnOrbitCCW = document.getElementById('btnResOrbitCCW');
    const btnOrbitCW = document.getElementById('btnResOrbitCW');

    const materialChips = document.querySelectorAll('.res-material-chip[data-material]');

    const HORIZ_PAIR = { L: 'R', R: 'L', Ls: 'Rs', Rs: 'Ls', Lb: 'Rb', Rb: 'Lb' };
    const VERT_PAIR = { L: 'Lb', Lb: 'L', R: 'Rb', Rb: 'R' };

    let draggingSpeaker = null;
    let activePointerId = null;
    let lastLayout = null;
    let symVertical = false;
    let symHorizontal = false;
    let orbitDirection = 0; // 0 = off, 1 = clockwise, -1 = anticlockwise
    let orbitTimer = null;

    function getEngine() {
        return window.SpatialEngines && window.SpatialEngines['resonance']
            ? window.SpatialEngines['resonance']
            : null;
    }

    function cloneSpeakers(src) {
        const out = {};
        for (const k of SPEAKER_KEYS) {
            const arr = src && Array.isArray(src[k]) ? src[k] : DEFAULT_CONFIG.speakers[k];
            out[k] = [arr[0], arr[1], arr[2]];
        }
        return out;
    }

    function getConfigSafe() {
        const engine = getEngine();
        if (engine && typeof engine.getConfig === 'function') {
            const cfg = engine.getConfig();
            if (cfg) {
                return {
                    width: typeof cfg.width === 'number' ? cfg.width : DEFAULT_CONFIG.width,
                    depth: typeof cfg.depth === 'number' ? cfg.depth : DEFAULT_CONFIG.depth,
                    height: typeof cfg.height === 'number' ? cfg.height : DEFAULT_CONFIG.height,
                    material: cfg.material || DEFAULT_CONFIG.material,
                    speakers: cloneSpeakers(cfg.speakers)
                };
            }
        }
        return {
            width: DEFAULT_CONFIG.width,
            depth: DEFAULT_CONFIG.depth,
            height: DEFAULT_CONFIG.height,
            material: DEFAULT_CONFIG.material,
            speakers: cloneSpeakers(DEFAULT_CONFIG.speakers)
        };
    }

    function setConfigSafe(partial, options) {
        const engine = getEngine();
        if (engine && typeof engine.setConfig === 'function') {
            engine.setConfig(partial, options);
        }
    }

    function clamp(val, min, max) {
        if (min > max) return (min + max) * 0.5;
        return Math.max(min, Math.min(max, val));
    }

    function clampSpeakerPos(pos, width, depth) {
        const maxX = Math.max(0.2, width / 2 - 0.25);
        const maxZ = Math.max(0.2, depth / 2 - 0.25);
        return [
            Math.round(clamp(pos[0], -maxX, maxX) * 100) / 100,
            typeof pos[1] === 'number' ? pos[1] : 0.2,
            Math.round(clamp(pos[2], -maxZ, maxZ) * 100) / 100
        ];
    }

    function readThemeColors() {
        const styles = getComputedStyle(document.documentElement);
        const getVar = (name, fallback) => {
            const v = styles.getPropertyValue(name);
            return v && v.trim() ? v.trim() : fallback;
        };
        return {
            bgSecondary: getVar('--bg-secondary', '#F1F5F9'),
            bgCard: getVar('--bg-card', '#FFFFFF'),
            bgActive: getVar('--bg-active', '#E0F2FE'),
            borderColor: getVar('--border-color', '#E2E8F0'),
            borderActive: getVar('--border-active', '#BAE6FD'),
            textPrimary: getVar('--text-primary', '#0F172A'),
            textSecondary: getVar('--text-secondary', '#475569'),
            textMuted: getVar('--text-muted', '#94A3B8'),
            accent: getVar('--cyan-primary', '#06B6D4'),
            accentHover: getVar('--cyan-hover', '#0891B2'),
            textOnAccent: getVar('--text-on-accent', '#FFFFFF')
        };
    }

    function updateReadout(cfg) {
        if (readout) {
            readout.textContent = `7.1 Array • ${cfg.width.toFixed(1)}m x ${cfg.depth.toFixed(1)}m x ${cfg.height.toFixed(1)}m`;
        }
    }

    function syncUIFromConfig() {
        const cfg = getConfigSafe();

        if (widthSlider) widthSlider.value = String(cfg.width);
        if (widthVal) widthVal.textContent = `${cfg.width.toFixed(1)}m`;

        if (depthSlider) depthSlider.value = String(cfg.depth);
        if (depthVal) depthVal.textContent = `${cfg.depth.toFixed(1)}m`;

        if (heightSlider) heightSlider.value = String(cfg.height);
        if (heightVal) heightVal.textContent = `${cfg.height.toFixed(1)}m`;

        materialChips.forEach((chip) => {
            chip.classList.toggle('active', chip.dataset.material === cfg.material);
        });

        updateReadout(cfg);
    }

    function computeLayout(cssW, cssH, width, depth) {
        const pad = 24;
        const availW = Math.max(40, cssW - pad * 2);
        const availH = Math.max(40, cssH - pad * 2);
        const scale = Math.min(availW / width, availH / depth);
        const roomW = width * scale;
        const roomH = depth * scale;
        const roomLeft = (cssW - roomW) / 2;
        const roomTop = (cssH - roomH) / 2;
        const centerX = roomLeft + roomW / 2;
        const centerY = roomTop + roomH / 2;

        return { cssW, cssH, width, depth, scale, roomW, roomH, roomLeft, roomTop, centerX, centerY };
    }

    function metersToCanvas(x, z, layout) {
        return {
            cx: layout.centerX + x * layout.scale,
            cy: layout.centerY + z * layout.scale
        };
    }

    function canvasToMeters(cx, cy, layout) {
        const rawX = (cx - layout.centerX) / layout.scale;
        const rawZ = (cy - layout.centerY) / layout.scale;
        const maxX = Math.max(0.2, layout.width / 2 - 0.25);
        const maxZ = Math.max(0.2, layout.depth / 2 - 0.25);
        return {
            x: Math.round(clamp(rawX, -maxX, maxX) * 100) / 100,
            z: Math.round(clamp(rawZ, -maxZ, maxZ) * 100) / 100
        };
    }

    function drawSpeaker(ctx, cx, cy, label, isDragging, colors) {
        const isSub = label === 'W';
        const radius = isDragging ? 14 : (isSub ? 11 : 12);

        if (isDragging) {
            ctx.beginPath();
            ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
            ctx.fillStyle = colors.bgActive;
            ctx.fill();
        }

        if (isSub) {
            // Rounded square badge for Subwoofer (W)
            const s = radius * 2;
            const r = 5;
            const x0 = cx - radius;
            const y0 = cy - radius;
            ctx.beginPath();
            ctx.roundRect(x0, y0, s, s, r);
            ctx.fillStyle = isDragging ? colors.accentHover : colors.textPrimary;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = colors.accent;
            ctx.stroke();
        } else {
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fillStyle = isDragging ? colors.accentHover : colors.accent;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = colors.bgCard;
            ctx.stroke();
        }

        ctx.fillStyle = colors.textOnAccent;
        ctx.font = '700 10px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, cy + 0.5);
    }

    function drawListener(ctx, cx, cy, colors) {
        // Facing triangle pointing forward (-z / up)
        ctx.beginPath();
        ctx.moveTo(cx, cy - 19);
        ctx.lineTo(cx - 7, cy - 9);
        ctx.lineTo(cx + 7, cy - 9);
        ctx.closePath();
        ctx.fillStyle = colors.accent;
        ctx.fill();

        // Head circle
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fillStyle = colors.bgSecondary;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = colors.textPrimary;
        ctx.stroke();

        // Center dot
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = colors.textPrimary;
        ctx.fill();
    }

    function drawRoom() {
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const rect = canvas.getBoundingClientRect();
        const cssW = rect.width > 0 ? rect.width : (canvas.clientWidth || 320);
        const cssH = rect.height > 0 ? rect.height : (canvas.clientHeight || 220);
        const dpr = window.devicePixelRatio || 1;

        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const cfg = getConfigSafe();
        const colors = readThemeColors();
        const layout = computeLayout(cssW, cssH, cfg.width, cfg.depth);
        lastLayout = layout;

        ctx.clearRect(0, 0, cssW, cssH);

        // Room rectangle
        ctx.fillStyle = colors.bgCard;
        ctx.fillRect(layout.roomLeft, layout.roomTop, layout.roomW, layout.roomH);

        // Subtle 1-meter grid inside room
        ctx.save();
        ctx.beginPath();
        ctx.rect(layout.roomLeft, layout.roomTop, layout.roomW, layout.roomH);
        ctx.clip();

        ctx.strokeStyle = colors.borderColor;
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.65;

        const halfW = Math.floor(cfg.width / 2);
        for (let mx = -halfW; mx <= halfW; mx += 1) {
            const gx = layout.centerX + mx * layout.scale;
            ctx.beginPath();
            ctx.moveTo(gx, layout.roomTop);
            ctx.lineTo(gx, layout.roomTop + layout.roomH);
            ctx.stroke();
        }

        const halfD = Math.floor(cfg.depth / 2);
        for (let mz = -halfD; mz <= halfD; mz += 1) {
            const gz = layout.centerY + mz * layout.scale;
            ctx.beginPath();
            ctx.moveTo(layout.roomLeft, gz);
            ctx.lineTo(layout.roomLeft + layout.roomW, gz);
            ctx.stroke();
        }

        // Surround reference ring around listener
        const ringRadius = Math.min(layout.roomW, layout.roomH) * 0.34;
        ctx.beginPath();
        ctx.arc(layout.centerX, layout.centerY, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle = colors.borderActive;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.restore();

        // Symmetry guide lines
        if (symVertical || symHorizontal) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = colors.accent;
            ctx.lineWidth = 1.5;
            if (symVertical) {
                ctx.beginPath();
                ctx.moveTo(layout.centerX, layout.roomTop);
                ctx.lineTo(layout.centerX, layout.roomTop + layout.roomH);
                ctx.stroke();
            }
            if (symHorizontal) {
                ctx.beginPath();
                ctx.moveTo(layout.roomLeft, layout.centerY);
                ctx.lineTo(layout.roomLeft + layout.roomW, layout.centerY);
                ctx.stroke();
            }
            ctx.restore();
        }

        // Symmetry guide lines
        if (symVertical || symHorizontal) {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = colors.accent;
            ctx.lineWidth = 1.5;
            if (symVertical) {
                ctx.beginPath();
                ctx.moveTo(layout.centerX, layout.roomTop);
                ctx.lineTo(layout.centerX, layout.roomTop + layout.roomH);
                ctx.stroke();
            }
            if (symHorizontal) {
                ctx.beginPath();
                ctx.moveTo(layout.roomLeft, layout.centerY);
                ctx.lineTo(layout.roomLeft + layout.roomW, layout.centerY);
                ctx.stroke();
            }
            ctx.restore();
        }

        // Room border
        ctx.strokeStyle = colors.borderActive;
        ctx.lineWidth = 2;
        ctx.strokeRect(layout.roomLeft, layout.roomTop, layout.roomW, layout.roomH);

        // Front wall label
        ctx.fillStyle = colors.textMuted;
        ctx.font = '600 10px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('FRONT', layout.centerX, layout.roomTop - 5);

        // Compute canvas coordinates for all 8 speakers
        const pts = {};
        for (const k of SPEAKER_KEYS) {
            const p = cfg.speakers[k];
            pts[k] = metersToCanvas(p[0], p[2], layout);
        }

        // Acoustic sightlines from listener to all 8 speakers
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = colors.textMuted;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const k of SPEAKER_KEYS) {
            ctx.moveTo(layout.centerX, layout.centerY);
            ctx.lineTo(pts[k].cx, pts[k].cy);
        }
        ctx.stroke();
        ctx.restore();

        // Listener head + facing triangle at (0, 0)
        drawListener(ctx, layout.centerX, layout.centerY, colors);

        // Draw all 8 draggable speakers (draw dragged one last so it sits on top)
        for (const k of SPEAKER_KEYS) {
            if (k !== draggingSpeaker) {
                drawSpeaker(ctx, pts[k].cx, pts[k].cy, k, false, colors);
            }
        }
        if (draggingSpeaker && pts[draggingSpeaker]) {
            drawSpeaker(ctx, pts[draggingSpeaker].cx, pts[draggingSpeaker].cy, draggingSpeaker, true, colors);
        }
    }

    function getCanvasPoint(e) {
        const rect = canvas.getBoundingClientRect();
        return {
            cx: e.clientX - rect.left,
            cy: e.clientY - rect.top
        };
    }

    function findClosestSpeaker(pt, cfg, layout, hitRadius) {
        let bestKey = null;
        let bestDist = hitRadius;
        for (const k of SPEAKER_KEYS) {
            const p = cfg.speakers[k];
            const spPt = metersToCanvas(p[0], p[2], layout);
            const dist = Math.hypot(pt.cx - spPt.cx, pt.cy - spPt.cy);
            if (dist <= bestDist) {
                bestDist = dist;
                bestKey = k;
            }
        }
        return bestKey;
    }

    if (canvas) {
        canvas.addEventListener('pointerdown', (e) => {
            if (!lastLayout) return;
            const cfg = getConfigSafe();
            const pt = getCanvasPoint(e);
            const hit = findClosestSpeaker(pt, cfg, lastLayout, 22);

            if (hit) {
                draggingSpeaker = hit;
                activePointerId = e.pointerId;
                try {
                    canvas.setPointerCapture(e.pointerId);
                } catch (err) {
                    // Ignore if pointer capture is unsupported
                }
                canvas.style.cursor = 'grabbing';
                drawRoom();
            }
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!lastLayout) return;
            const pt = getCanvasPoint(e);
            const cfg = getConfigSafe();

            if (draggingSpeaker) {
                const meters = canvasToMeters(pt.cx, pt.cy, lastLayout);
                const curY = cfg.speakers[draggingSpeaker][1];
                const nextSpeakers = {
                    [draggingSpeaker]: clampSpeakerPos([meters.x, curY, meters.z], cfg.width, cfg.depth)
                };

                const hPartner = symVertical ? HORIZ_PAIR[draggingSpeaker] : null;
                const vPartner = symHorizontal ? VERT_PAIR[draggingSpeaker] : null;

                if (hPartner) {
                    const hY = cfg.speakers[hPartner][1];
                    nextSpeakers[hPartner] = clampSpeakerPos([-meters.x, hY, meters.z], cfg.width, cfg.depth);
                }
                if (vPartner) {
                    const vY = cfg.speakers[vPartner][1];
                    nextSpeakers[vPartner] = clampSpeakerPos([meters.x, vY, -meters.z], cfg.width, cfg.depth);
                }
                if (hPartner && vPartner) {
                    const diagPartner = VERT_PAIR[hPartner];
                    if (diagPartner) {
                        const dY = cfg.speakers[diagPartner][1];
                        nextSpeakers[diagPartner] = clampSpeakerPos([-meters.x, dY, -meters.z], cfg.width, cfg.depth);
                    }
                }

                setConfigSafe({ speakers: nextSpeakers }, { skipSave: true });
                drawRoom();
                return;
            }

            const hover = findClosestSpeaker(pt, cfg, lastLayout, 22);
            canvas.style.cursor = hover ? 'grab' : 'default';
        });

        const endDrag = () => {
            if (!draggingSpeaker) return;
            if (activePointerId !== null) {
                try {
                    canvas.releasePointerCapture(activePointerId);
                } catch (err) {
                    // Ignore if already released
                }
            }
            draggingSpeaker = null;
            activePointerId = null;
            canvas.style.cursor = 'default';
            setConfigSafe({}, { skipSave: false });
            drawRoom();
        };

        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);
    }

    function handleDimensionInput() {
        const width = widthSlider ? parseFloat(widthSlider.value) : DEFAULT_CONFIG.width;
        const depth = depthSlider ? parseFloat(depthSlider.value) : DEFAULT_CONFIG.depth;
        const height = heightSlider ? parseFloat(heightSlider.value) : DEFAULT_CONFIG.height;

        if (widthVal) widthVal.textContent = `${width.toFixed(1)}m`;
        if (depthVal) depthVal.textContent = `${depth.toFixed(1)}m`;
        if (heightVal) heightVal.textContent = `${height.toFixed(1)}m`;

        const cfg = getConfigSafe();
        const nextSpeakers = {};
        for (const k of SPEAKER_KEYS) {
            nextSpeakers[k] = clampSpeakerPos(cfg.speakers[k], width, depth);
        }

        setConfigSafe({
            width,
            depth,
            height,
            speakers: nextSpeakers
        });

        updateReadout({ width, depth, height });
        drawRoom();
    }

    if (widthSlider) widthSlider.addEventListener('input', handleDimensionInput);
    if (depthSlider) depthSlider.addEventListener('input', handleDimensionInput);
    if (heightSlider) heightSlider.addEventListener('input', handleDimensionInput);

    materialChips.forEach((chip) => {
        chip.addEventListener('click', () => {
            const mat = chip.dataset.material;
            if (!mat) return;
            materialChips.forEach((c) => c.classList.toggle('active', c === chip));
            setConfigSafe({ material: mat });
        });
    });

    let orbitLastTime = 0;
    let orbitLastDraw = 0;

    function updateOrbitButtons() {
        if (btnOrbitCW) btnOrbitCW.classList.toggle('active', orbitDirection === 1);
        if (btnOrbitCCW) btnOrbitCCW.classList.toggle('active', orbitDirection === -1);
    }

    function stopOrbit() {
        const wasActive = orbitDirection !== 0 || orbitTimer !== null;
        orbitDirection = 0;
        if (orbitTimer !== null) {
            cancelAnimationFrame(orbitTimer);
            orbitTimer = null;
        }
        orbitLastTime = 0;
        const engine = getEngine();
        if (engine && typeof engine.setOrbitFocus === 'function') {
            engine.setOrbitFocus(false);
        }
        if (wasActive) {
            setConfigSafe({}, { skipSave: false });
        }
        updateOrbitButtons();
    }

    function orbitFrame(now) {
        if (orbitDirection === 0) {
            stopOrbit();
            return;
        }
        const resModeBtn = document.querySelector('#spatialModal .spatial-option-btn[data-spatial-mode="resonance"]');
        if (resModeBtn && !resModeBtn.classList.contains('active')) {
            stopOrbit();
            return;
        }

        if (!orbitLastTime) orbitLastTime = now;
        const dt = Math.min(0.05, Math.max(0.001, (now - orbitLastTime) / 1000));
        orbitLastTime = now;

        const cfg = getConfigSafe();
        // Match Mode 1 (8D Orbit) slow, smooth angular speed (~0.40 rad/s)
        const dTheta = orbitDirection * 0.40 * dt;
        const cos = Math.cos(dTheta);
        const sin = Math.sin(dTheta);
        const maxX = Math.max(0.2, cfg.width / 2 - 0.25);
        const maxZ = Math.max(0.2, cfg.depth / 2 - 0.25);

        const nextSpeakers = {};
        for (const k of SPEAKER_KEYS) {
            const pos = cfg.speakers[k];
            const x = pos[0];
            const z = pos[2];
            const nx = x * cos - z * sin;
            const nz = x * sin + z * cos;
            nextSpeakers[k] = [
                clamp(nx, -maxX, maxX),
                typeof pos[1] === 'number' ? pos[1] : 0.2,
                clamp(nz, -maxZ, maxZ)
            ];
        }

        setConfigSafe({ speakers: nextSpeakers }, { skipSave: true });
        const engine = getEngine();
        if (engine && typeof engine.setOrbitFocus === 'function') {
            engine.setOrbitFocus(true);
        }
        if (modal && modal.classList.contains('show') && now - orbitLastDraw >= 33) {
            orbitLastDraw = now;
            drawRoom();
        }

        orbitTimer = requestAnimationFrame(orbitFrame);
    }

    function toggleOrbit(targetDir) {
        if (orbitDirection === targetDir) {
            stopOrbit();
            return;
        }
        orbitDirection = targetDir;
        orbitLastTime = 0;
        orbitLastDraw = 0;
        updateOrbitButtons();
        if (orbitTimer === null) {
            orbitTimer = requestAnimationFrame(orbitFrame);
        }
    }

    if (btnSymV) {
        btnSymV.addEventListener('click', () => {
            symVertical = !symVertical;
            btnSymV.classList.toggle('active', symVertical);
            drawRoom();
        });
    }

    if (btnSymH) {
        btnSymH.addEventListener('click', () => {
            symHorizontal = !symHorizontal;
            btnSymH.classList.toggle('active', symHorizontal);
            drawRoom();
        });
    }

    if (btnOrbitCW) {
        btnOrbitCW.addEventListener('click', () => toggleOrbit(1));
    }

    if (btnOrbitCCW) {
        btnOrbitCCW.addEventListener('click', () => toggleOrbit(-1));
    }

    document.querySelectorAll('#spatialModal .spatial-option-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (btn.dataset.spatialMode !== 'resonance') {
                stopOrbit();
            }
        });
    });

    if (btnReset) {
        btnReset.addEventListener('click', () => {
            stopOrbit();
            const engine = getEngine();
            if (engine && typeof engine.resetConfig === 'function') {
                engine.resetConfig();
            } else {
                setConfigSafe(DEFAULT_CONFIG);
            }
            syncUIFromConfig();
            drawRoom();
        });
    }

    window.openResonanceEditor = function openResonanceEditor() {
        if (typeof window.setSpatialMode === 'function') {
            window.setSpatialMode('resonance');
        }
        syncUIFromConfig();
        if (modal) {
            modal.style.display = 'flex';
            void modal.offsetHeight;
            modal.classList.add('show');
        }
        drawRoom();
    };

    window.closeResonanceEditor = function closeResonanceEditor() {
        if (modal) {
            modal.classList.remove('show');
            setTimeout(() => {
                if (!modal.classList.contains('show')) {
                    modal.style.display = 'none';
                }
            }, 300);
        }
    };

    if (btnClose) btnClose.addEventListener('click', window.closeResonanceEditor);
    if (btnDone) btnDone.addEventListener('click', window.closeResonanceEditor);
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                window.closeResonanceEditor();
            }
        });
    }

    window.addEventListener('resize', () => {
        if (modal && modal.classList.contains('show')) {
            drawRoom();
        }
    });
})();

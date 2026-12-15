// --- True Dual-Audio Overlapping Crossfade Engine ---
const crossfadeSlider = document.getElementById('crossfadeSlider');
const crossfadeBadge = document.getElementById('crossfadeBadge');
if (crossfadeSlider) {
    crossfadeSlider.addEventListener('input', () => {
        crossfadeDuration = parseFloat(crossfadeSlider.value);
        if (crossfadeBadge) {
            crossfadeBadge.textContent = crossfadeDuration === 0 ? 'Off' : crossfadeDuration + 's';
        }
    });
}

function getNextTrackIndex() {
    if (!playlist || playlist.length === 0) return -1;
    if (isShuffle) {
        if (shuffleOrder.length === 0) generateShuffleOrder();
        const nextShuffleIdx = shuffleIndex + 1;
        if (nextShuffleIdx >= shuffleOrder.length) {
            return repeatMode === 1 ? shuffleOrder[0] : -1;
        }
        return shuffleOrder[nextShuffleIdx];
    } else {
        if (currentIndex >= playlist.length - 1) {
            return repeatMode === 1 ? 0 : -1;
        }
        return currentIndex + 1;
    }
}

function cancelCrossfade() {
    isCrossfading = false;
    if (audioNext) {
        audioNext.onerror = null;
        try {
            audioNext.pause();
            audioNext.currentTime = 0;
            audioNext.removeAttribute('src');
            audioNext.load();
        } catch (e) { }
    }
    const userVol = parseFloat(document.getElementById('volumeSlider')?.value ?? 0.8);
    if (audio) {
        audio.volume = userVol;
    }
}

// When EQ is needed but nodes haven't been created, initialize after first play
const _origInitWebAudio = initWebAudio;
function initWebAudioAndEQ() {
    _origInitWebAudio();
    if (audioCtx && eqNodes.length === 0) {
        setupEQNodes();
    }
    if (audioCtx && currentReverbType !== 'none') {
        applyReverbRouting();
    }
}
window.initWebAudio = initWebAudioAndEQ;


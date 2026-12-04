# Streamer - Web Audio & PWA Music Player

A lightweight, Material 3 Progressive Web App (PWA) for streaming and offline-rendering music with **4 selectable Spatial Audio modes**, a **7.1 Google Resonance Room Editor** (with live JS scripting), a **5-band Biquad Equalizer** with true bypass, **Algorithmic Reverb**, **gapless dual-deck Crossfade**, and a **Download Studio**.

---

## Key Features

### Spatial Audio Engine (4 Modes)
Tap the **8D / Spatial** button in the player or Download Studio to open the sliding bottom-sheet selector:
1. **Pure Stereo (Off)** — Direct, uncolored stereo playback.
2. **8D Orbit (`spatial-8d.js`)** — Smooth 360° HRTF `PannerNode` orbital sweep.
3. **Virtual Surround (`spatial-surround.js`)** — Zero-timer native Web Audio **Mid/Side** upmix with center-anchored vocals/bass, wide HRTF Side panners, binaural crossfeed, and early room reflections.
4. **Google Resonance Audio 7.1 (`spatial-resonance.js`)** — Full **7.1 virtual speaker array** (`L`, `R`, `C`, `W` Subwoofer, `Ls`, `Rs`, `Lb`, `Rb`) inside a modeled acoustic room via `resonance-audio.min.js`.

### Interactive 7.1 Resonance Room Editor (`resonance-editor.js`)
Open **Customize Room Acoustics** to tweak Google Resonance live while music keeps playing:
- **2D Top-Down Room Canvas**: Drag any of the 8 virtual speakers (`L`, `R`, `C`, `W`, `Ls`, `Rs`, `Lb`, `Rb`) around the listener in real time.
- **Symmetry Toggles (`V-Sym` / `H-Sym`)**: Toggle vertical and horizontal symmetry lines to mirror speaker positions symmetrically while dragging.
- **Center Orbit (`Orbit CCW` / `Orbit CW`)**: Slowly orbit all 8 speakers around the listener with a directional 8D ear-to-ear sweep.
- **Room Dimensions & Wall Materials**: Live sliders for Width (`2–20m`), Depth (`2–20m`), Height (`2–12m`) and wall material presets (`Wood`, `Curtain`, `Brick`, `Marble`, `Glass`, `Acoustic`).
- **Live JS Scripting (`Script`)**: Run custom JavaScript snippets to configure room dimensions, per-wall materials, and 7.1 speaker coordinates — see [SCRIPTING.md](SCRIPTING.md).

### Core Audio & UI Pipeline
- **5-Band Biquad Equalizer + True Bypass**: 60Hz, 250Hz, 1kHz, 4kHz, 16kHz bands with presets and an M3 toggle switch that genuinely disconnects the filter chain when bypassed.
- **Algorithmic Room Reverb**: Cached impulse response convolution (*Room*, *Studio*, *Hall*, *Arena*) with wet/dry routing.
- **Dual-Deck Crossfade (`deckA` / `deckB`)**: Configurable 0s–5s overlapping track transitions with preloading.
- **Variable Playback Speed**: 0.5× to 2× speed control.
- **16-Bar GPU CSS Equalizer**: Zero-rAF, hardware-composited `scaleY()` visualizer bars.
- **Tick Sound & Haptic Feedback**: Isolated Web Audio tick sound + `navigator.vibrate()` haptics on interactive controls and slider drags.
- **Download Studio (`download.html` / `download.js`)**: Full parity for live preview and `OfflineAudioContext` `.wav` export across EQ, Reverb, Speed, and all 3 spatial modes.
- **Music Sources**: Prebuilt `music.json` metadata from GitHub/jsDelivr (with `/api/tracks` & ID3 fallback) plus Jamendo API streaming.
- **Base-Path-Aware PWA (`sw.js` & `manifest.json`)**: Works seamlessly at domain root (`localhost`) and GitHub Pages subdirectories (`/Streamer/`).

---

## Getting Started

1. **Clone & install:**
   ```bash
   git clone https://github.com/sonip362/Streamer.git
   cd Streamer
   npm install
   ```
2. **Build Tailwind CSS (if editing `input.css`):**
   ```bash
   npm run build:css
   ```
3. **Run locally:**
   ```bash
   npm start
   # or for static PWA testing:
   python -m http.server 3000
   ```
   Open `http://localhost:3000`.

---

## Project Structure

```text
├── index.html            # Main player UI, spatial bottom sheet & Resonance editors
├── download.html         # Download Studio UI with full spatial parity
├── input.css             # Tailwind CSS v4 source styles (zero gradients)
├── style.css             # Compiled stylesheet
├── script.js             # Main player engine, music.json loader, EQ/Reverb/Crossfade
├── download.js           # Download Studio live preview & OfflineAudioContext WAV renderer
├── spatial-8d.js         # 8D Orbit spatial engine
├── spatial-surround.js   # Mid/Side Virtual Surround engine
├── spatial-resonance.js  # Google Resonance Audio 7.1 engine & room config
├── resonance-editor.js   # Interactive 2D room canvas, symmetry, orbit & JS scripting
├── sw.js                 # Base-path-aware Service Worker
├── manifest.json         # Base-path-aware Web App Manifest
├── server.js             # Optional Express dev server with Range streaming
├── SCRIPTING.md          # Resonance JS Scripting API reference & examples
└── README.md             # Project documentation
```

---

## License
This project is licensed under the [MIT License](LICENSE).

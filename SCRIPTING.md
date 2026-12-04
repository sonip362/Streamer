# Resonance Audio JS Scripting Guide

The **Resonance JS Scripting** modal (**Resonance Room Editor → Script**) lets you configure Google Resonance room acoustics, per-wall materials, and all **7.1 speaker positions** live using JavaScript while music continues playing.

Scripts are saved in `localStorage` (`streamer_resonance_script`) and update the 2D room canvas, sliders, and audio scene immediately when you click **Run & Apply**.

---

## Available Functions

### 1. Room Dimensions
```js
setRoom(width, depth, height);
```
- **`width`** (meters): `2` to `20` (X-axis, Left ↔ Right)
- **`depth`** (meters): `2` to `20` (Z-axis, Front ↔ Back)
- **`height`** (meters): `2` to `12` (Y-axis, Floor ↔ Ceiling)

---

### 2. Wall Materials

#### Set all 4 walls to one material:
```js
setMaterial('wood-panel');
```

#### Set each wall, floor, and ceiling individually:
```js
setMaterials({
  left: 'wood-panel',
  right: 'wood-panel',
  front: 'curtain-heavy',
  back: 'brick-bare',
  down: 'parquet-on-concrete',
  up: 'acoustic-ceiling-tiles'
});
```

#### Valid Material Names
| Absorptive / Soft | Wood & Plaster | Hard / Reflective |
|---|---|---|
| `transparent` | `wood-panel` | `marble` |
| `curtain-heavy` | `wood-ceiling` | `glass-thin` |
| `acoustic-ceiling-tiles` | `plywood-panel` | `glass-thick` |
| `fiber-glass-insulation` | `parquet-on-concrete` | `metal` |
| `grass` | `plaster-smooth` | `polished-concrete-or-tile` |
| | `sheetrock` | `linoleum-on-concrete` |
| | `brick-bare` | `water-or-ice-surface` |
| | `brick-painted` | `concrete-block-coarse` |
| | | `concrete-block-painted` |
| | | `uniform` |

---

### 3. 7.1 Speaker Positions

The listener's head is at `(0, 0, 0)` facing `-Z` (Front):
- **`x`**: `-` is Left, `+` is Right
- **`y`**: `-` is Below ear level, `+` is Above ear level
- **`z`**: `-` is Front, `+` is Back

Speaker keys: **`L`**, **`R`**, **`C`**, **`W`** (Subwoofer), **`Ls`**, **`Rs`**, **`Lb`**, **`Rb`**.

#### Move a single speaker:
```js
setSpeaker('W', 0.0, -0.4, -2.5);
// or pass an array:
setSpeaker('C', [0.0, 0.2, -2.8]);
```

#### Move multiple speakers at once:
```js
setSpeakers({
  L:  [-2.2, 0.2, -2.4],
  R:  [ 2.2, 0.2, -2.4],
  C:  [ 0.0, 0.2, -2.8],
  W:  [ 0.6, -0.35, -2.7],
  Ls: [-3.0, 0.2,  0.0],
  Rs: [ 3.0, 0.2,  0.0],
  Lb: [-2.1, 0.3,  2.5],
  Rb: [ 2.1, 0.3,  2.5]
});
```

---

### 4. Utility Helpers
- `getConfig()` — Returns the current room & speaker config object.
- `setConfig(partial)` — Merges a raw config object (`{ width, depth, height, material, materials, speakers }`).
- `reset()` — Restores default 7.1 room & speaker positions.

---

## Example Presets

### Concert Hall
```js
setRoom(16, 20, 9);
setMaterials({
  left: 'wood-panel',
  right: 'wood-panel',
  front: 'wood-panel',
  back: 'curtain-heavy',
  down: 'parquet-on-concrete',
  up: 'plaster-smooth'
});
setSpeakers({
  L:  [-4.0, 0.8, -5.0],
  R:  [ 4.0, 0.8, -5.0],
  C:  [ 0.0, 0.8, -5.8],
  W:  [ 1.2, -0.5, -5.5],
  Ls: [-5.5, 1.0,  0.0],
  Rs: [ 5.5, 1.0,  0.0],
  Lb: [-4.2, 1.2,  5.0],
  Rb: [ 4.2, 1.2,  5.0]
});
```

### Tight Warm Studio
```js
setRoom(5.5, 6.5, 3.2);
setMaterial('curtain-heavy');
setSpeakers({
  L:  [-1.4, 0.1, -1.6],
  R:  [ 1.4, 0.1, -1.6],
  C:  [ 0.0, 0.1, -1.8],
  W:  [ 0.0, -0.4, -1.7],
  Ls: [-1.8, 0.2,  0.0],
  Rs: [ 1.8, 0.2,  0.0],
  Lb: [-1.4, 0.2,  1.6],
  Rb: [ 1.4, 0.2,  1.6]
});
```

### Glass & Marble Atrium (Bright Echo)
```js
setRoom(12, 12, 7);
setMaterials({
  left: 'glass-thick',
  right: 'glass-thick',
  front: 'marble',
  back: 'marble',
  down: 'polished-concrete-or-tile',
  up: 'glass-thin'
});
```

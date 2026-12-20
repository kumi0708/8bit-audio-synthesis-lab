# Fourier Transform & 8-bit Console Music — 8bit Audio Synthesis Lab

[日本語](README.md) | **English**

**▶ Play in your browser: https://kumi0708.github.io/8bit-audio-synthesis-lab/**

An interactive explainer that re-creates the Famicom / NES sound chip (the APU inside the 2A03) **cycle by cycle** in the browser,
so you can **hear it, watch the waveform and check it with a Fourier transform**: why does a 2-bit duty-cycle setting change the timbre?
It is a static site with no build step and no dependencies, and runs as is on GitHub Pages.

> The page itself is in Japanese. The screenshots below show what each part does.

![Hero: a pixel-art CRT TV on a hill, a sound-chip mascot and a game console](docs/images/screenshot-hero.png)

---

## Contents

- [What you can do](#what-you-can-do)
- [Architecture](#architecture)
- [Technical notes](#technical-notes)
  - [1. Pulse waves and duty cycle](#1-pulse-waves-and-duty-cycle)
  - [2. Harmonics from the Fourier series](#2-harmonics-from-the-fourier-series)
  - [3. The APU emulator (AudioWorklet)](#3-the-apu-emulator-audioworklet)
  - [4. Triangle, noise and the frame counter](#4-triangle-noise-and-the-frame-counter)
  - [5. Non-linear mixer and filters](#5-non-linear-mixer-and-filters)
  - [6. Sound driver and score data](#6-sound-driver-and-score-data)
  - [7. Measured spectrum (FFT) and drawing](#7-measured-spectrum-fft-and-drawing)
  - [8. Pixel art](#8-pixel-art)
- [Common misconceptions](#common-misconceptions)
- [Files](#files)
- [Running locally](#running-locally)
- [Limitations](#limitations)
- [License](#license)

---

## What you can do

### 1. Sound lab: flip register bits and listen

Pick pulse, triangle or noise, click individual bits of the control register (`$4000` and friends) and play.
The right side overlays the **theoretical harmonics (bars)** with the **measured values (◆)** taken from an FFT of the emulator's output.

| 25% (`01`): harmonics 4, 8, 12, 16 vanish | 12.5% (`00`): harmonics 8, 16 vanish |
| --- | --- |
| ![25% duty: theory vs measured](docs/images/screenshot-lab-25.png) | ![12.5% duty: theory vs measured](docs/images/screenshot-lab-12.png) |
| **Triangle: odd harmonics only, falling as 1/n²** | **Noise: no harmonic series, energy spread over a band** |
| ![Triangle spectrum](docs/images/screenshot-lab-tri.png) | ![Noise spectrum](docs/images/screenshot-lab-noise.png) |

- **D bits (7–6)**: duty cycle. Changing them does not reset the phase, so the pitch stays and only the timbre changes.
- **L bit (5)**: length-counter halt. With L = 0 the note stops after about 2.1 s, exactly like the hardware.
- **C bit (4)**: 1 = constant volume, 0 = envelope decay.
- **V bits (3–0)**: volume, or the envelope speed.

### 2. The four duty cycles side by side

![Waveforms and spectra of the four duty cycles](docs/images/screenshot-duty.png)

### 3. Four-channel playback

An original tune, "Hajimari no Oka" (the hill where it begins), plays on pulse × 2, triangle and noise.
While it plays you can change duty cycles and mute channels, and a **register monitor** shows the 16 bytes `$4000–$400F` being rewritten every frame.

![Playback: per-channel oscilloscopes, register monitor and spectrum](docs/images/screenshot-song.png)

### 4. Works on phones

<img src="docs/images/screenshot-mobile.png" alt="Phone-width layout" width="300">

---

## Architecture

![Signal flow: UI and score on the main thread, sound driver, APU registers, four channels and mixer on the AudioWorklet thread, then Web Audio and visualisation](docs/images/architecture.svg)

| Layer | On the real hardware | In this project |
| --- | --- | --- |
| Score | Music data in cartridge ROM | `js/song.js` (note names and lengths only) |
| Sound driver | Game code, run from the per-frame interrupt | `Driver` in `apu-worklet.js` (60 Hz) |
| APU registers | `$4000–$4017` | `APU.write(addr, value)` |
| Sound circuits | Dividers, sequencers and LFSR inside the 2A03 | `Pulse` / `Triangle` / `Noise` classes, clocked at 1.79 MHz |
| Mixer | Resistor ladder + output filters | Non-linear mixer approximation + high-pass / low-pass |
| Speaker | The TV | Web Audio API → `AnalyserNode` → output |

---

## Technical notes

### 1. Pulse waves and duty cycle

The pulse control register `$4000` (`$4004` for the second channel) is laid out like this:

![Register $4000 bit layout DDLC VVVV](docs/images/register-4000.svg)

The waveform comes from an **8-step sequencer**. Every `t+1` timer counts the sequencer advances one step
and outputs the fixed 8-bit pattern for the selected duty:

![8-step sequencer patterns](docs/images/pulse-sequencer.svg)

The pulse timer is clocked every second CPU cycle, so one period is `8 × 2 × (t+1) = 16(t+1)` CPU cycles.
The pitch is (with `t` the 11-bit value from `$4002` plus the low 3 bits of `$4003`):

```
f = 1789773 / (16 × (t + 1))      e.g. t = 427 → 261.4 Hz (about C4)
```

Writing `$4003` restarts the sequencer and the envelope, so the waveform starts from the top.
That is why real sound drivers avoid rewriting `$4003` when the high bits have not changed; the driver here does the same.

### 2. Harmonics from the Fourier series

Expanding a pulse wave with duty d into a Fourier series gives the amplitude of the n-th harmonic as

```
|c_n| ∝ |sin(nπd)| / n
```

Whenever `sin(nπd) = 0`, that is **whenever n × d is an integer, the harmonic disappears completely**.

![Waveform and harmonic spectrum per duty cycle](docs/images/duty-spectra.svg)

| Duty | Missing harmonics | Strength of harmonics 1–8 (fundamental = 1) |
| --- | --- | --- |
| 12.5% (`00`) | 8, 16, 24 … | 1, 0.92, 0.81, 0.65, 0.48, 0.31, 0.14, **0** |
| 25% (`01`) | 4, 8, 12 … | 1, 0.71, 0.33, **0**, 0.20, 0.24, 0.14, **0** |
| 50% (`10`) | 2, 4, 6 … (all even) | 1, **0**, 0.33, **0**, 0.20, **0**, 0.14, **0** |
| 75% (`11`) | same as 25% | same as 25% (it is 25% upside down, so magnitudes match) |

The theory values on the page come from `harmonics()` in `js/theory.js`.
The ◆ markers in the lab show that an FFT of the emulator's output matches them.

### 3. The APU emulator (AudioWorklet)

`js/apu-worklet.js` is an APU emulator running inside an `AudioWorkletProcessor`.

- **Clocked per CPU cycle**: for every output sample (about 37 CPU cycles at 48 kHz) it steps the circuits through every cycle in between.
  - Triangle and noise timers tick every cycle; pulse timers every second cycle
  - The frame counter fires at cycles 7457 / 14913 / 22371 / 29829
- **Band-limiting by cycle averaging**: each channel's output is averaged over the interval before it becomes a sample. This aliases much less than plain decimation.
- **Talking to the main thread** with `port.postMessage`:
  - main → worklet: register writes `{writes: [[addr, value], …]}`, the score, play / stop, mute, duty overrides
  - worklet → main, about 30 times a second: 1024 samples per channel, the 16 register bytes, the length counters

```js
// work for one output sample (excerpt)
this.acc += CPU / sampleRate;
const n = Math.floor(this.acc); this.acc -= n;
for (let c = 0; c < n; c++) {
  if (apu.step()) driver.frame();       // call the sound driver on frame boundaries
  s1 += apu.p1.out(); s2 += apu.p2.out(); st += apu.tri.out(); sn += apu.noise.out();
}
s1 /= n; s2 /= n; st /= n; sn /= n;     // cycle average
```

### 4. Triangle, noise and the frame counter

The **triangle** is a **32-step staircase** 15→0→15. It has no volume register; the linear counter (`$4008`) and the length counter decide how long it sounds.
Its timer ticks every CPU cycle, so `f = 1789773 / (32 × (t + 1))`. Only odd harmonics are present and they fall as 1/n², which gives the round tone used for bass.

The **noise** channel is a **15-bit linear-feedback shift register (LFSR)**; the feedback tap sets the sequence length.

![15-bit LFSR](docs/images/lfsr.svg)

The **frame counter** clocks envelopes and the linear counter at about 240 Hz and length counters at about 120 Hz.

![Frame counter timing](docs/images/frame-counter.svg)

### 5. Non-linear mixer and filters

The hardware mixes channels through resistor ladders, so the output is not a plain sum. The well-known approximation is used:

```
pulse_out = 95.88 / (8128 / (pulse1 + pulse2) + 100)
tnd_out   = 159.79 / (1 / (triangle / 8227 + noise / 12241) + 100)
```

![Non-linear mixer curve vs linear sum](docs/images/mixer.svg)

The result then passes a high-pass filter (about 37 Hz) that removes DC and a low-pass filter (about 14 kHz), both first-order IIR.
The slight tilt on top of the square wave in the lab's oscilloscope comes from that high-pass filter; a real console's TV output shows the same.

### 6. Sound driver and score data

Famicom games do not store recorded music. The first Dragon Quest cartridge held 64 KB in total.
Music was stored as **performance data: pitch, length, volume and waveform**, and the game's sound driver read it every 1/60 s and wrote the registers.

The demo tune here works the same way. `js/song.js` is nothing but strings like:

```js
const MELODY = [
  'E5:2 G5:2 C6:4 B5:2 G5:2 E5:4',   // note:length (1 = sixteenth note = 7 frames)
  ...
];
```

Every frame (every 29830 CPU cycles) the `Driver` class inside the worklet:

1. When a new note is due, converts note name → frequency → 11-bit timer value and writes `$4002/$4003` (or the triangle's registers)
2. Computes the volume with a software envelope and writes `duty | 0x30 | volume` to `$4000`
3. For drums, steps through a table of `[noise period, volume]` per frame and writes `$400E/$400C`

The register monitor on the playback screen shows exactly these writes.

### 7. Measured spectrum (FFT) and drawing

- An `AnalyserNode` (`fftSize = 16384`, about 2.9 Hz per bin at 48 kHz) Fourier-transforms the output
- The lab picks the peak within ±3 bins of each multiple of f0, normalises by the fundamental and draws ◆
- The playback screen groups 50 Hz – 12 kHz into 64 log-spaced bands drawn as blocks
- Oscilloscopes trigger on a rising edge so the waveform stands still
- Theory waveforms and spectra are SVG; live views are Canvas, resized with `ResizeObserver`

### 8. Pixel art

The hero picture uses no image files: `js/art.js` draws it in code onto a **320×120-pixel** canvas, scaled up with `image-rendering: pixelated`.

- The sky is colour bands joined by checkerboard dithering; light comes from the upper left, shadows fall to the lower right
- The static background (sky, mountains, castle, hills, ground) is drawn once to an offscreen canvas; only clouds, the TV screen, the mascot and notes are redrawn each frame
- **The TV screen shows the waveform that is actually playing** (colour bars when idle)
- The mascot "Piko" is an original character: a sound chip with arms and legs. It bounces while music plays
- Motion stops when `prefers-reduced-motion` is set

The game console drawing is a generic design, not a specific product.

---

## Common misconceptions

Some explanations of Famicom sound that circulate do not hold up when you compute them:

1. **"25% also contains even harmonics" is incomplete.** It has harmonics 2, 6, 10 … but **4, 8, 12 (multiples of 4) vanish completely**.
2. **A bar chart falling smoothly as 1, 0.5, 0.33, 0.25 … is a sawtooth, not a 25% pulse.** The 25% pulse has a strong 2nd harmonic (0.71) and zero 4th and 8th.
3. **75% is 25% upside down.** The magnitude spectrum is identical and the ear cannot tell them apart, so there are really three timbres: 12.5%, 25% and 50%.

---

## Files

```
index.html              the page (Japanese)
css/style.css           styles (retro palette, responsive)
js/main.js              UI, Web Audio graph, drawing loop
js/apu-worklet.js       APU emulator + sound driver (AudioWorkletProcessor)
js/theory.js            Fourier-series theory, note / timer conversion
js/song.js              demo tune score (original composition)
js/art.js               hero pixel art (drawn procedurally on a canvas)
scripts/gen-figures.mjs generates the SVG figures for the README
scripts/capture.mjs     takes the README screenshots with headless Chrome
docs/images/            figures and screenshots
```

---

## Running locally

AudioWorklet and ES modules need an HTTP server, not `file://`:

```bash
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/.

Regenerate figures and screenshots (Node.js 22+ and Google Chrome; no npm packages):

```bash
node scripts/gen-figures.mjs
```

```bash
node scripts/capture.mjs http://127.0.0.1:8765/
```

### GitHub Pages

The repository root is published as is (Settings → Pages → Branch: `main` / root). There is no build step.

---

## Limitations

- The DPCM channel and the pulse sweep units are not implemented
- Frame counter: 4-step mode only, no IRQ
- The mixer is an approximation; unit-to-unit analogue differences are not modelled
- Band-limiting by cycle averaging is simple, so a little aliasing remains on high notes

## License

[MIT](LICENSE)

# Home Sonar

A single-page web app that turns an iPhone (built for the iPhone 14 Plus) into a short-range acoustic sonar. It senses presence, motion and breathing. It is plain HTML, CSS and JS with no build step. Use it only in your own home, and only with people who know it is running.

**Everything runs on the phone. No audio and no data leave the device.**

## How it works

1. **Transmit.** A looped 2048-sample buffer (42.7 ms at 48 kHz) holds a 10 ms linear chirp, 18–20 kHz by default, with Tukey-tapered edges, followed by silence. The speaker and mic share the AudioContext clock, so every 2048-sample RX block holds exactly one chirp period.
2. **Receive.** `getUserMedia` is called with echoCancellation, noiseSuppression and autoGainControl all off. The settings the browser actually applied are shown under Diagnostics. An inline AudioWorklet (ScriptProcessor as a fallback) sends timestamped chunks to a Web Worker, which assembles N-sample blocks and counts dropped samples.
3. **Matched filter** (in the Worker, `dsp.js`). It computes FFT(rx) × H, where H = Hann(f) · conj(C)/|C|² over [f0, f1] and zero elsewhere, then takes the IFFT. This one step band-passes the signal, compresses the pulse with low range sidelobes, and produces a complex (analytic) echo profile. You get about 23 profiles per second.
4. **Alignment.** The strongest lag is the direct speaker→mic path and is defined as 0 m. Each profile is divided by that complex value, which removes volume and clock-phase drift. It is then shifted to baseband and binned at 2 cm. Distance = lag · 343 / (2 · fs).
5. **Motion.** A complex EMA background (about 4 s) is subtracted, so motion = |profile − background|. Bins that differ from the background but no longer change from frame to frame are "ghosts" of someone who left, and they are re-learned quickly. Motion power is averaged over about 3 frames. The strongest bin beyond 0.3 m that is more than 3.5× the median noise becomes the target; once tracked, 2.8× near the predicted distance is enough. A gated alpha-beta tracker smooths it and holds it for 1.5 s.
6. **Breathing.** The app keeps a 30 s complex history per range bin. Once a second it scores each bin by its share of 0.1–0.5 Hz energy times how sharp its spectral peak is. Among the bins that look like breathing, it picks the one with the strongest modulation; you can also tap the map to lock a distance. Chest displacement comes from the phase about a circle fit to the I/Q trace (λ/4π per radian ≈ 1.4 mm/rad), with a PCA fallback. The rate is the interpolated spectral peak. It is shown only when quality is at least 0.2, breathing SNR versus the 1–3 Hz noise is at least 12 dB, and the peak is not at a band edge.

| Parameter | Value |
|---|---|
| Range resolution | c/2B = 8.6 cm for 2 kHz (about 12 cm after the Hann window) |
| Lag step | 3.6 mm at 48 kHz |
| Displayed range | 0.3–5 m (unambiguous up to 7.3 m; farther echoes wrap around) |
| Frame rate | 23.4 profiles/s |

## Display modes

Four modes show the same live measurement. The last one used is remembered, and switching never restarts the microphone or the DSP.

- **Radar** (default). The phone is the centre and the radius is distance. The figure stands on a ring at the measured distance, always at 12 o'clock, because one speaker and one mic can't tell direction. The whole ring is lit: the person can be anywhere on it. The glow in the disc is measured motion at each distance. The rotating sweep is an animation, not a bearing. When the target disappears the figure fades and the screen reads "Signal lost".
- **Signal.** Live waveform, raw and filtered chirp period, spectrum, spectrogram, echo profile with peaks and their time of flight, and a range map. Show or hide graphs, choose time windows, zoom (pinch, drag, buttons, double tap to reset), freeze, and tap the range map to pin breathing to one distance. The extra signal analysis runs only while this mode is open.
- **Dashboard.** Current values as cards, charts over 1, 5 or 10 minutes, and the detection history.
- **3D Hologram.** WebGL 2, no library. The figure moves only toward or away from the phone. Its pose, its side position and the room are drawn, not measured. The acoustic waves are slowed down enormously so they can be seen.

What the derived values mean:

- **Confidence** is a score, not a probability. It combines echo strength over the noise, signal quality and how steadily the target is detected (or breathing quality).
- **Detected targets** counts separate movements, each tracked on its own (`tracker.js`) and drawn as a dashed ring on the radar. Two people at the same distance count as one, and a wall reflection can look like a second person.
- **Under 0.4 m** means something is right at the phone. Echoes from closer than about 0.4 m pile up at the first distance that is measured, so no number is shown. Somebody further away is shown instead when there is one.
- **Phone is moving** means every echo, walls included, is changing at once. Distances mean nothing then. Put the phone on a table, bottom edge toward the room.
- **Latency** runs from the end of a sound block to its result, and does not include the phone's own input buffering.
- A completely still person whose breathing can't be detected shows as "No one detected".

Visuals are capped at 30 frames per second (15 with **Battery saver visuals**), only the visible mode draws, and nothing is drawn while idle. Reduce Motion is respected. Themes: dark, light or automatic.

## Using it

Open the HTTPS URL in Safari, keep the volume low, turn off Silent mode, and tap **Start sensing**. Lay the phone flat with its bottom edge (speaker and mic) facing the room. Use **Demo** to see the app with synthetic data. **Export CSV** (in Settings) writes one row per frame through the share sheet: time, direct-path SNR, mic level, target distance and strength, breathing range, rate, quality and SNR.

The screen stays awake while sensing (Wake Lock). Sensing stops as soon as the page is hidden or the phone locks. A "Sensing active" indicator stays visible in every mode the whole time it runs.

⚠️ **Pets (dogs, cats, rodents) can hear 16–22 kHz.** Don't run it around animals.

## Limits and iOS risks to check on the device

- **Safari audio processing.** Safari may ignore the request to turn processing off. Check *applied mic settings* under Diagnostics. Voice processing would suppress the chirp and shows up as a low or unstable direct-path SNR.
- **Lower speaker volume or a different output route while recording.** When the mic is open, iOS uses a play-and-record session, which can lower the volume or route audio to the earpiece. The app sets `navigator.audioSession.type = 'play-and-record'` where available. If the SNR is low, try a higher volume, or check that sound comes out of the bottom speaker.
- **Response above 18 kHz.** The phone's speaker and mic (and Safari's resampling) may roll off near 20 kHz. If the direct-path SNR stays under 15 dB for 5 s, the app offers the **16–18 kHz** fallback, which some people can faintly hear. 20–22 kHz is only possible at 48 kHz.
- **Range only, no direction.** There is one speaker and one mic, and the browser can't choose which mic is used. Sound does not go through walls, so sensing is limited to the same room. Soft furnishings absorb ultrasound.
- **Breathing needs stillness.** It needs about 12–30 s of a still person, roughly 0.3–2 m away, ideally facing the phone. Fans, air conditioning and other movers in the room ruin it. It is not a medical device.
- **Validation so far.** The DSP is unit-tested on synthetic signals (`npm test`) and has been exercised end to end in desktop Chromium. It has not yet been validated on a real iPhone.

## Recording for offline analysis

While sensing, open Settings and tap **Record 10 s of raw audio**. The app saves the raw mic signal as a 32-bit float WAV, plus a JSON file with the settings (sample rate, band, volume, the mic settings Safari applied, latency, and so on), and opens the share sheet. To analyse it on a computer:

```
node tools/analyze.js home-sonar-….wav --png motion.png
```

It prints the mic level and clipping, how much chirp-band energy arrives, the direct-path SNR and lock, the strongest static echoes, motion level by range zone, and target and breathing second by second. With `--png` it also writes a range–time motion image.

## No-signal guard

If the direct speaker→mic path is below 15 dB SNR (speaker covered, volume too low, or iOS processing removing the chirp), the app reports **No sonar signal** and shows no targets and no breathing. Without that guard, room noise produced phantom "people".

## Reading the signal meter

The direct-path SNR must be much higher than it sounds, because a person's echo is tens of dB weaker than the direct path. In simulation, about 75 dB tracks a person reliably to 3 m, 62 dB most of the time, and 56 dB only about half the time. The app calls the signal good from 55 dB. These numbers come from the simulator, not from a real phone.

## Development

```
npm test            # DSP, signal lab and data model tests (Node 18+, no dependencies)
npm run serve       # http://localhost:8000 (localhost counts as a secure context)
```

Data flows one way, and each layer only knows the one before it:

| Layer | Files |
|---|---|
| Acoustic engine: speaker, mic, recording, CSV, wake lock | `engine.js` |
| Signal processing and detection, in a Worker | `worker.js`, `dsp.js`, `lab.js` (Signal mode only) |
| Data model: status, confidence, history | `model.js` |
| Animation clock, easing, theme colours | `anim.js` |
| Views | `view-radar.js`, `view-signal.js`, `view-dashboard.js`, `view-hologram.js`, with `charts.js`, `body.js`, `format.js` |
| Shell: mode switcher, dock, settings | `app.js`, `index.html`, `style.css` |

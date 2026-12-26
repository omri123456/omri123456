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

## Radar view

The radar is a fan with the phone at the bottom and rings at every metre. The detected person is drawn as a figure on an arc at the measured distance:

- **Orange:** someone is moving. Their recent distances leave a fading trail.
- **Turquoise:** someone is present and still (their range has stayed within 15 cm for 3 s). Once a breathing rate is available, it shows "Still, breathing N/min" and the arc pulses at that rate.

The confidence bar comes from the motion detector's strength over the noise, or from the breathing quality. This is **range only**: a person can be anywhere along the arc, because one speaker and one mic can't tell direction. There is no pose or skeleton, and nothing behind walls. A completely still person whose breathing can't be detected shows as "No one detected".

## Using it

Open the HTTPS URL in Safari, keep the volume low, turn off Silent mode, and tap **Start sensing**. Lay the phone flat with its bottom edge (speaker and mic) facing the room. Use **Demo (no mic)** to see the UI with synthetic data. **Export CSV** writes one row per frame through the share sheet: time, direct-path SNR, mic level, target distance and strength, breathing range, rate, quality and SNR.

The screen stays awake while sensing (Wake Lock). Sensing stops as soon as the page is hidden or the phone locks. A red "SENSING ACTIVE" bar stays visible the whole time it runs.

⚠️ **Pets (dogs, cats, rodents) can hear 16–22 kHz.** Don't run it around animals.

## Limits and iOS risks to check on the device

- **Safari audio processing.** Safari may ignore the request to turn processing off. Check *applied mic settings* under Diagnostics. Voice processing would suppress the chirp and shows up as a low or unstable direct-path SNR.
- **Lower speaker volume or a different output route while recording.** When the mic is open, iOS uses a play-and-record session, which can lower the volume or route audio to the earpiece. The app sets `navigator.audioSession.type = 'play-and-record'` where available. If the SNR is low, try a higher volume, or check that sound comes out of the bottom speaker.
- **Response above 18 kHz.** The phone's speaker and mic (and Safari's resampling) may roll off near 20 kHz. If the direct-path SNR stays under 15 dB for 5 s, the app offers the **16–18 kHz** fallback, which some people can faintly hear. 20–22 kHz is only possible at 48 kHz.
- **Range only, no direction.** There is one speaker and one mic, and the browser can't choose which mic is used. Sound does not go through walls, so sensing is limited to the same room. Soft furnishings absorb ultrasound.
- **Breathing needs stillness.** It needs about 12–30 s of a still person, roughly 0.3–2 m away, ideally facing the phone. Fans, air conditioning and other movers in the room ruin it. It is not a medical device.
- **Validation so far.** The DSP is unit-tested on synthetic signals (`npm test`) and has been exercised end to end in desktop Chromium. It has not yet been validated on a real iPhone.

## Recording for offline analysis

While sensing, tap **Record 10 s for analysis**. The app saves the raw mic signal as a 32-bit float WAV, plus a JSON file with the settings (sample rate, band, volume, the mic settings Safari applied, latency, and so on), and opens the share sheet. To analyse it on a computer:

```
node tools/analyze.js home-sonar-….wav --png motion.png
```

It prints the mic level and clipping, how much chirp-band energy arrives, the direct-path SNR and lock, the strongest static echoes, motion level by range zone, and target and breathing second by second. With `--png` it also writes a range–time motion image.

## No-signal guard

If the direct speaker→mic path is below 15 dB SNR (speaker covered, volume too low, or iOS processing removing the chirp), the app reports **No sonar signal** and shows no targets and no breathing. Without that guard, room noise produced phantom "people".

## Reading the signal meter

The direct-path SNR must be much higher than it sounds, because a person's echo is tens of dB weaker than the direct path. In simulation, about 75 dB tracks a person reliably to 3 m, 62 dB most of the time, and 56 dB only about half the time. The meter is green from 55 dB. These numbers come from the simulator, not from a real phone.

## Development

```
npm test            # DSP unit tests (Node 18+, no dependencies)
npm run serve       # http://localhost:8000 (localhost counts as a secure context)
```

Files: `dsp.js` (pure DSP, shared by the Worker and the tests), `worker.js` (DSP thread and demo scene), `app.js` (audio I/O and UI), `index.html`, `style.css`, `tests/dsp.test.js`.

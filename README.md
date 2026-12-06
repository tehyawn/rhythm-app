# Drum Timing Prototype

A browser-based rhythm practice tool for drummers. Connect an e-kit or pad over USB MIDI, choose an exercise, and get real-time timing feedback on drum notation.

This is the v3 prototype: notation and grading from v2, plus an adaptive rush/drag needle, a click and playback mixer, review (every take recorded, a summary card with a pass-by-pass heatmap, replay with sound, and "Practise this"), and tempo guidance that knows slower isn't always easier: each exercise's easiest tempos are shaded under the tempo slider, and step-up and ease-off suggestions follow them.

## Run it on your computer

Open `index.html` in Chrome or Edge. Safari doesn't support Web MIDI.

## Put it online with GitHub Pages (free)

You don't need any developer tools: everything happens on github.com.

1. **Create an account** at github.com if you don't have one.
2. **Create a repository.** Click **+** (top right), then **New repository**.
   - Name: `rhythm-app` (or anything you like).
   - Visibility: **Public**. GitHub Pages is free for public repositories, which means anyone can see the code.
   - Click **Create repository**.
3. **Upload the files.** On the new repository page, click **uploading an existing file**. Drag in the *contents* of this folder (`index.html`, `README.md` and the `css` and `js` folders), not the folder itself. Click **Commit changes**.
4. **Turn on Pages.** Go to **Settings → Pages**. Under **Build and deployment**, set Source to **Deploy from a branch**, Branch to **main** and folder to **/ (root)**, then click **Save**.
5. **Wait a minute or two**, then refresh the Pages settings. Your link appears at the top, in the form:
   `https://YOUR-USERNAME.github.io/rhythm-app/`
6. **Open the link in Chrome** and click **Connect MIDI**. Send the same link to testers.

To update the site later, upload the changed files the same way. The site refreshes within a minute or two.

## Why online is better than a downloaded file

- Nothing to download: testers just open a link.
- It's served over HTTPS, so Chrome allows its modern audio features. (Opened as a local file, the app falls back to an older recording method.)
- Each person's latency setting and progress are saved in their own browser.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page layout |
| `css/styles.css` | Styling |
| `js/data.js` | Pads, voices, built-in exercises, rhythm generator |
| `js/state.js` | Page elements, shared state, audio clock |
| `js/notation.js` | Exercise setup and drum notation drawing |
| `js/scoring.js` | Grading windows, metronome and loop, hit scoring, step-up and ease-off offers |
| `js/difficulty.js` | Difficulty across tempo: typical score per tempo, easiest range, tempo steps, tempo hint |
| `js/display.js` | Live display, stats, charts, end-of-session checks |
| `js/latency.js` | Latency tools: quick estimate, mic measurement, pad loopback |
| `js/midi.js` | MIDI input |
| `js/needle.js` | Adaptive rush/drag needle |
| `js/review.js` | Take recording, summary card, heatmap, replay, Practise this |
| `js/main.js` | Controls and start-up |

The scripts load in that order and share state. They're plain scripts rather than modules, so the app still works when `index.html` is opened directly from your computer.

# Aging, Rewired

A cozy pixel-art video essay about AI and aging, built as a self-contained
localhost player.

![The host and the projector](docs/preview.png)

## Preview

```bash
cd player
python3 serve_range.py 8100
```

Open <http://localhost:8100/>.

Use `serve_range.py`, not `python3 -m http.server`. The player needs byte-range
requests so the narration WAV can seek.

## The edit

- 57 projector scenes, each timed to the narration.
- The host and projector open the film. At **0:08** the camera pushes into the
  projector once.
- The projector stays deployed for the rest of the film. Cards advance with a
  **0.32s next-slide transition**, and the next card is preloaded ahead of the
  cut.
- The host returns for short cutaways at **0:52**, **2:49**, **4:33**, **6:23**,
  **7:52**, **10:23**, and **10:58**. That is about **9%** of the runtime.
- Runtime **11:14**, including a quiet end card.

![A full-screen projector scene](docs/projector.png)

## Layout

```text
player/              the localhost player
  index.html         stage shell and preloads
  app.js             audio clock, scene sync, slides, host cutaways, lip-sync
  video.css          bridge, projector, host, HUD, end card
  episode.js         the edit — 57 scenes and 7 host cutaways
  envelope.js        precomputed mouth envelope for the narration
  timeline-words.js  word timestamps
  audio.wav          24 kHz mono narration
  scenes/            the 57 projector scenes, with player font/embed hooks
  assets/            bridge, alien SVG, fonts
  serve_range.py     byte-range server

assets/              original scene sources (same 57 scenes)
audio/               narration text, timings, transcript, captions
output/              narration.srt
tools/               capture and screenshot helpers
docs/                preview screenshots
```

## Notes

- The visual system uses **Silkscreen** for type and **VT323** for large
  numbers. Both fonts are bundled and loaded inside every projector scene.
- `assets/` holds the original scene pages. `player/scenes/` holds the copies
  used by the player; they add the bundled fonts, hide the preview controls,
  and expose a small seek/play API.
- `player/audio.wav` is the copy the player loads. The duplicate source WAV in
  `audio/` is excluded from git to keep the repository light.
- No MP4 render is included.

# Stillroom

Stillroom is a small Mac app that composes and plays endless ambient piano music, after Nils Frahm and Hania Rani. You give it a seed and it builds a piece with its own key, tempo and chords that slowly grows through Intro, Theme, Rise, Bloom, Release and Coda, then moves on to the next one. You shape the character, mood, room and tape sound, mix the four layers, and can record what you hear to a WAV file.

![Stillroom](docs/screenshot.png)

## Download

[Download Stillroom for Mac (zip)](download/Stillroom-mac.zip?raw=1), for Apple Silicon Macs with macOS 13 or later.

Unzip it and move Stillroom to Applications. The app is not signed by Apple, so the first time macOS will refuse to open it: right-click the app and choose Open, or go to System Settings, Privacy & Security, and click Open Anyway.

## How it was built

Every sound is synthesised live with the Web Audio API, with no samples: a felt-muted piano, an arpeggiator, a slow analog pad and a bowed cello, run through a tape stage (wow, flutter, saturation, hiss), a room reverb and a tape echo. The composer is plain JavaScript driven by a seeded random generator, so the same seed always gives the same piece. A short Swift program hosts the page in a native macOS window (WKWebView) and adds a menu bar, background playback and saving recordings to disk. Built in October 2026 with Claude Code.

- `web/engine.js`: the sound engine
- `web/composer.js`: turns a seed into a piece and plays it
- `web/ui.js`, `web/index.html`, `web/style.css`: the interface
- `Sources/main.swift`: the macOS app shell
- `Sources/icon.swift`: draws the app icon
- `build.sh`: builds Stillroom.app (needs the Xcode command line tools)
- `build-web.py`: bundles the web version into one HTML file

To try it without building, open `web/index.html` in a browser and press space.

Jasper Engelhardt, 2026

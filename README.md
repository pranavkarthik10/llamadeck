<p align="center">
  <img src="build/icon.png" width="88" alt="LlamaDeck icon" />
</p>

<h1 align="center">LlamaDeck</h1>

<p align="center">
  A lightweight desktop launcher for <a href="https://github.com/ggml-org/llama.cpp">llama.cpp</a>.
  <br />
  Download from <a href="https://github.com/pranavkarthik10/llamadeck/releases">GitHub Releases</a>.
</p>

<p align="center">
  <img src="docs/screenshots/run.png" alt="LlamaDeck Run tab" width="920" />
</p>

## Why LlamaDeck

When you're deep into testing local LLMs you probably want to run the latest llama.cpp for llama-server but it's hard to keep track of the different variants of args you're trying and saving which ones work best. Copy-pasting from notes or shell history gets old fast.

LlamaDeck is a small desktop panel for that workflow. No chat UI, no inference wrapper. Just your binary, your models, and presets you can flip on and off.

- Save launch presets with toggleable args instead of one giant command string
- Preview and copy the exact command LlamaDeck generates
- Point at any llama.cpp build you downloaded or built yourself
- Pick a model, hit Run, read logs, stop from the tray
- Optional **Main** build slot if you want one managed binary without giving up raw control

<p align="center">
  <img src="docs/screenshots/builds.png" alt="Builds" width="49%" />
  <img src="docs/screenshots/models.png" alt="Models" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/presets.png" alt="Presets" width="49%" />
  <img src="docs/screenshots/settings.png" alt="Settings" width="49%" />
</p>

## Quick start

1. Install and open LlamaDeck.
2. **Builds** → point at your llama.cpp folder or download a release.
3. **Models** → add your GGUF folder and rescan.
4. **Presets** → save your usual flags once, toggle them per run.
5. **Run** → pick build, model, and preset, then hit **Run**.
6. Point your client at `http://127.0.0.1:8080` (default preset).

## Run locally

```bash
npm install
npm run dev
```

Build an installer with `npm run dist`.

## License

MIT. See [LICENSE](LICENSE).

<p align="center">
  <img src="build/icon.png" width="88" alt="LlamaDeck icon" />
</p>

<h1 align="center">LlamaDeck</h1>

<p align="center">
  A lightweight desktop launcher for <a href="https://github.com/ggml-org/llama.cpp">llama.cpp</a>.
  <br />
  Download from <a href="https://github.com/pranavkarthik10/llamadeck/releases">GitHub Releases</a>.
  <br />
  Made by <a href="https://pranavkarthik.com">Pranav</a>.
</p>

<p align="center">
  <img src="docs/screenshots/run.png" alt="LlamaDeck Run tab" width="920" />
</p>

## Why LlamaDeck

Tools like LM Studio are great, but you are often waiting on their release cycle for new llama.cpp builds, backends, or fixes. LlamaDeck is the opposite: a small control panel that stays out of your way.

- Pull official or custom llama.cpp binaries yourself
- Pin builds or keep one managed **Main** slot with optional auto-updates
- Save toggleable launch presets instead of retyping flags
- Run `llama-server`, watch logs, and copy the exact command when you need it
- No bundled chat UI, no heavy runtime stack. Just setup and go.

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
2. **Builds** → download a llama.cpp release and install as **Main**.
3. **Models** → add your GGUF folder and rescan.
4. **Presets** → tweak launch flags or keep the default.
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

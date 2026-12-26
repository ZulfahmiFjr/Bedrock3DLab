# Bedrock3DLab

High-performance browser-based Minecraft Bedrock 3D model workbench, bone editor, and 2-way live Altay/PMMP player skin relay built with **Vite, TypeScript, Svelte 5, Three.js, and Cloudflare Workers**.

🌐 **[Live Workbench](https://zulfahmifjr.github.io/Bedrock3DLab/)**

---

## Repository Structure & Branches

- **Branch `main`** — Modern Workbench core: **Model 3D Viewer & Bone Editor** + **2-Way Live Skin Relay (Multi-Device)**.
  - **`src/`** — Vite + TypeScript strict + Svelte 5 Runes + Three.js (`r176`) renderer (custom Minecraft directional GLSL shader with WebGL2 `centroid` UV, render-on-demand loop, interactive SVG axis gizmo, docked Outliner & scrubbable numeric Inspector).
  - **`public/assets/`** — Built-in sample models (`player`, `boat`, `sniffer`) and default PMMP humanoid geometries.
  - **[`relay/`](relay/)** — **Cloudflare Workers + Durable Objects** WebSocket relay (`ServerRoom` with WebSocket Hibernation API and per-server pairing codes).
- **Branch `cosmetics`** — Legacy 5-workspace edition including Cosmetics Studio, SaaS Admin, and Seller Marketplace.

---

## Key Features

- **Docked Pro-Tool Workbench** — Resizable Outliner, clean 3D viewport with vertical Tool Rail, contextual Inspector with scrubbable `X/Y/Z` inputs, Command Palette (`Ctrl+K`), and drag-and-drop `.json`/`.png` loading.
- **Custom Minecraft GLSL Renderer (Render-on-Demand)** — Authentic 6-way directional Minecraft lighting, WebGL2 `centroid` UV anti-bleed, instant shading modes (`Shaded`, `Flat`, `Clay`, `UV`, `Wire`), Perspective/Orthographic toggle, and 0% idle GPU loop.
- **Interactive Axis Gizmo & Bone Transforms** — Click `+X/-X/+Y/-Y/+Z/-Z` to smoothly snap camera angles or drag to orbit; transform bones with `V` (Select), `W` (Move), `E` (Rotate), `R` (Scale), `Q` (Local/World), `S` (Snap), `G` (Grid), `F` (Frame), `Ctrl+Z` / `Ctrl+Y` (Undo/Redo).
- **Edited Bedrock JSON Export (with Scale Baking) & Transparent Renders** — Export updated pivots, cube origins, rotations, and optional baked bone scales back into Bedrock `.json`, or capture clean auto-cropped PNG renders.
- **Zero-Config 2-Way Live Skin Relay (`Bedrock3DLabBridge`)** — Run `/b3dlab link` on your Altay/PMMP server and open the pairing URL to inspect online players' skins in 3D, edit bones/textures across multiple devices in real time, and apply or revert directly on the server.

---

## Local Development & Deployment

### 1. Web Workbench (GitHub Pages via GitHub Actions)
```bash
npm install
npm run dev      # local dev server
npm run check    # svelte-check + TypeScript strict validation
npm run build    # production build to dist/
```

### 2. Relay Server (Cloudflare Workers)
```bash
cd relay
npm install
npm test         # Durable Object WebSocket integration tests
npx wrangler deploy
```

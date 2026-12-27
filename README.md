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

- **Docked Pro-Tool Workbench & Mobile Ergonomics** — Resizable desktop Outliner, vertical Tool Rail, contextual Inspector with scrubbable `X/Y/Z` inputs, Command Palette (`Ctrl+K`), drag-and-drop `.bbmodel`/`.json`/`.png` loading, and a dedicated mobile bottom thumb dock + expandable bottom sheet that keeps the 3D viewport unobstructed.
- **Full Cube & Bone Modeling (Blockbench-Grade)** — Add, rename, duplicate (`Ctrl+D`), delete (`Del`), and Flip-X (`Shift+X`) cubes & bones; switch 3D picking between Cubes (`C`) and Bones (`B`); edit Cube `Origin`, `Size`, `Pivot` (+ `Center`), `Rotation`, `Inflate`, `Mirror`, and Box / Per-Face UV (`U/V/W/H/Rot`); reparent bones & move cubes via Outliner drag-and-drop or touch-friendly parent selectors; unified document Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).
- **Timeline Keyframe Animation & Bedrock `.animation.json` Codec** — Interactive Dope Sheet timeline (`T`) with 60fps playback (`Space`), scrubbing, draggable keyframe diamonds (`Rotation`, `Position`, `Scale`), **Linear / Catmull-Rom Smooth / Step** interpolation, Auto-Key recording, built-in presets (`Idle`, `Walk`, `Wave`), safe Molang expression evaluator, `.bbmodel` embedded animation import, and spec-compliant Bedrock `1.8.0` `.animation.json` import/export.
- **Interactive 2D UV Editor & Pixel Texture Painter (2D + 3D Direct Paint)** — Zoomable/pannable 2D pixel canvas synced directly to the live GPU `CanvasTexture` at 60fps; drag Box UV or drag/resize Per-Face UV handles directly; paint in 2D or directly onto the 3D model (`P`) with Brush, Eraser, Flood Fill, Eyedropper, Line, Rect, Mirror X symmetry, UV template generator, texture resizing, PNG export, and chronological Undo/Redo across modeling & canvas strokes (synced automatically via Live Skin Relay).
- **Blockbench `.bbmodel` Importer** — Direct import for `.bbmodel` v3/v4/v5 projects (flat `groups` and nested `outliner`), automatic coordinate/UV conversion to Bedrock geometry, and embedded PNG texture extraction.
- **Custom Minecraft GLSL Renderer (Render-on-Demand)** — Authentic 6-way directional Minecraft lighting, WebGL2 `centroid` UV anti-bleed, instant shading modes (`Shaded`, `Flat`, `Clay`, `UV`, `Wire`), Perspective/Orthographic toggle, interactive SVG axis gizmo, and 0% idle GPU loop.
- **Edited Bedrock JSON Export (with Scale Baking) & Transparent Renders** — Clean Bedrock `.json` export with automatic editor-metadata stripping and optional bone scale baking, plus auto-cropped transparent PNG renders.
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

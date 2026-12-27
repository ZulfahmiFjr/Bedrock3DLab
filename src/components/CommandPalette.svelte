<script lang="ts">
    import Search from "@lucide/svelte/icons/search";
    import { workbench } from "../lib/state/workbench.svelte";

    interface CommandEntry {
        id: string;
        label: string;
        group: string;
        shortcut?: string;
        run: () => void;
    }

    let query = $state("");
    let activeIndex = $state(0);
    let inputEl = $state<HTMLInputElement | null>(null);

    const COMMANDS: CommandEntry[] = [
        { id: "new-blank", label: "New Blank Model", group: "File", run: () => void workbench.newBlankModel() },
        { id: "sample-player", label: "Load Sample: Player", group: "Model", run: () => void workbench.loadSample("player") },
        { id: "sample-boat", label: "Load Sample: Boat", group: "Model", run: () => void workbench.loadSample("boat") },
        { id: "sample-sniffer", label: "Load Sample: Sniffer", group: "Model", run: () => void workbench.loadSample("sniffer") },
        { id: "add-cube", label: "Add Cube", group: "Modeling", shortcut: "Shift+A", run: () => void workbench.addCube() },
        { id: "add-bone", label: "Add Bone", group: "Modeling", shortcut: "Shift+B", run: () => void workbench.addBone() },
        { id: "dup-selected", label: "Duplicate Selected Cube / Bone", group: "Modeling", shortcut: "Ctrl+D", run: () => void workbench.duplicateSelected() },
        { id: "flip-x", label: "Flip Selected Across X Axis", group: "Modeling", shortcut: "Shift+X", run: () => void workbench.flipSelectedX() },
        { id: "del-selected", label: "Delete Selected Cube / Bone", group: "Modeling", shortcut: "Del", run: () => void workbench.deleteSelected() },
        { id: "bake-scale", label: "Bake Selected Bone Scale", group: "Modeling", run: () => void workbench.bakeSelectedBoneScale() },
        { id: "pick-cube", label: "Pick Mode: Cube", group: "Select", shortcut: "C", run: () => workbench.setPickMode("cube") },
        { id: "pick-bone", label: "Pick Mode: Bone", group: "Select", shortcut: "B", run: () => workbench.setPickMode("bone") },
        { id: "export-json", label: "Export Edited Bedrock JSON", group: "File", run: () => workbench.exportJson() },
        { id: "screenshot", label: "Render Transparent Screenshot PNG", group: "File", run: () => workbench.takeScreenshot() },
        { id: "tool-move", label: "Tool: Move (Translate)", group: "Transform", shortcut: "W", run: () => workbench.setTool("translate") },
        { id: "tool-rotate", label: "Tool: Rotate", group: "Transform", shortcut: "E", run: () => workbench.setTool("rotate") },
        { id: "tool-scale", label: "Tool: Scale", group: "Transform", shortcut: "R", run: () => workbench.setTool("scale") },
        { id: "tool-select", label: "Tool: Select Only", group: "Transform", shortcut: "V", run: () => workbench.setTool("select") },
        { id: "tool-paint3d", label: "Toggle 3D Paint Mode", group: "Paint", shortcut: "P", run: () => workbench.toggle3DPaintMode() },
        { id: "open-uv-panel", label: "Open UV Editor & Pixel Painter", group: "Paint", shortcut: "U", run: () => workbench.toggleRightPanel("uv") },
        { id: "paint-brush", label: "Paint Tool: Brush", group: "Paint", run: () => { workbench.uvCanvasMode = "paint"; workbench.paintTool = "brush"; } },
        { id: "paint-eraser", label: "Paint Tool: Eraser", group: "Paint", run: () => { workbench.uvCanvasMode = "paint"; workbench.paintTool = "eraser"; } },
        { id: "paint-fill", label: "Paint Tool: Flood Fill Bucket", group: "Paint", run: () => { workbench.uvCanvasMode = "paint"; workbench.paintTool = "fill"; } },
        { id: "paint-picker", label: "Paint Tool: Eyedropper", group: "Paint", run: () => { workbench.uvCanvasMode = "paint"; workbench.paintTool = "eyedropper"; } },
        { id: "gen-uv-template", label: "Generate UV Template onto Texture", group: "Paint", run: () => workbench.generateUvTemplateOnCanvas(true) },
        { id: "export-png-tex", label: "Export Painted Texture PNG", group: "File", run: () => workbench.exportPaintedTexturePng() },
        { id: "toggle-timeline", label: "Toggle Animation Timeline", group: "Animate", shortcut: "T", run: () => workbench.toggleTimeline() },
        { id: "anim-play", label: "Play / Pause Animation", group: "Animate", shortcut: "Space", run: () => workbench.togglePlayAnimation() },
        { id: "anim-key", label: "Insert Keyframe (Selected Bone)", group: "Animate", shortcut: "K", run: () => workbench.addKeyframeForSelectedBone("all") },
        { id: "anim-preset-idle", label: "Load Animation Preset: Idle Breathe", group: "Animate", run: () => workbench.loadPresetAnimation("idle") },
        { id: "anim-preset-walk", label: "Load Animation Preset: Walk Cycle", group: "Animate", run: () => workbench.loadPresetAnimation("walk") },
        { id: "anim-preset-wave", label: "Load Animation Preset: Wave Hello", group: "Animate", run: () => workbench.loadPresetAnimation("wave") },
        { id: "anim-export", label: "Export Bedrock .animation.json", group: "Animate", run: () => workbench.exportAnimationsJson() },
        { id: "toggle-space", label: "Toggle Local / World Space", group: "Transform", shortcut: "Q", run: () => workbench.toggleSpace() },
        { id: "toggle-snap", label: "Toggle Grid & Angle Snap", group: "Transform", shortcut: "S", run: () => workbench.toggleSnap() },
        { id: "shade-mc", label: "Shading: Minecraft Directional", group: "Viewport", run: () => workbench.setShadingMode("minecraft") },
        { id: "shade-flat", label: "Shading: Flat Unlit", group: "Viewport", run: () => workbench.setShadingMode("flat") },
        { id: "shade-solid", label: "Shading: Solid Clay", group: "Viewport", run: () => workbench.setShadingMode("solid") },
        { id: "shade-uv", label: "Shading: UV Checker Grid", group: "Viewport", run: () => workbench.setShadingMode("uv") },
        { id: "shade-wire", label: "Shading: Wireframe", group: "Viewport", run: () => workbench.setShadingMode("wireframe") },
        { id: "cam-proj", label: "Toggle Perspective / Orthographic", group: "Camera", shortcut: "5", run: () => workbench.toggleProjection() },
        { id: "cam-frame", label: "Frame Model", group: "Camera", shortcut: "F", run: () => workbench.frameModel() },
        { id: "cam-front", label: "Camera: Front (-Z)", group: "Camera", shortcut: "1", run: () => workbench.snapCamera("-z") },
        { id: "cam-right", label: "Camera: Right (+X)", group: "Camera", shortcut: "3", run: () => workbench.snapCamera("+x") },
        { id: "cam-top", label: "Camera: Top (+Y)", group: "Camera", shortcut: "7", run: () => workbench.snapCamera("+y") },
        { id: "toggle-grid", label: "Toggle Viewport Grid", group: "Viewport", shortcut: "G", run: () => workbench.toggleGrid() },
        { id: "open-relay", label: "Open Live Skin Relay Panel", group: "Relay", run: () => workbench.toggleRightPanel("relay") },
        { id: "undo", label: "Undo", group: "History", shortcut: "Ctrl+Z", run: () => void workbench.undo() },
        { id: "redo", label: "Redo", group: "History", shortcut: "Ctrl+Y", run: () => void workbench.redo() },
    ];

    let filtered = $derived(
        query.trim()
            ? COMMANDS.filter((c) =>
                  `${c.label} ${c.group}`.toLowerCase().includes(query.trim().toLowerCase())
              )
            : COMMANDS
    );

    $effect(() => {
        if (workbench.commandPaletteOpen) {
            query = "";
            activeIndex = 0;
            requestAnimationFrame(() => inputEl?.focus());
        }
    });

    function runItem(item: CommandEntry) {
        workbench.commandPaletteOpen = false;
        item.run();
    }

    function handleKeyDown(event: KeyboardEvent) {
        if (event.key === "Escape") {
            event.preventDefault();
            workbench.commandPaletteOpen = false;
        } else if (event.key === "ArrowDown") {
            event.preventDefault();
            activeIndex = (activeIndex + 1) % Math.max(filtered.length, 1);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            activeIndex = (activeIndex - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1);
        } else if (event.key === "Enter" && filtered[activeIndex]) {
            event.preventDefault();
            runItem(filtered[activeIndex]);
        }
    }
</script>

{#if workbench.commandPaletteOpen}
    <div
        class="palette-backdrop"
        role="presentation"
        onclick={() => (workbench.commandPaletteOpen = false)}
    >
        <div
            class="palette-box"
            role="dialog"
            aria-label="Command Palette"
            tabindex="-1"
            onclick={(e) => e.stopPropagation()}
            onkeydown={handleKeyDown}
        >
            <div class="palette-input-row">
                <Search size={14} class="p-ico" />
                <input
                    bind:this={inputEl}
                    class="palette-input"
                    type="text"
                    placeholder="Ketik perintah (cube, bone, shading, kamera, relay)..."
                    bind:value={query}
                    oninput={() => (activeIndex = 0)}
                />
            </div>
            <div class="palette-list">
                {#if filtered.length === 0}
                    <div class="palette-empty">Tidak ada perintah yang cocok</div>
                {:else}
                    {#each filtered as cmd, idx (cmd.id)}
                        <button
                            type="button"
                            class={["palette-item", { "is-active": idx === activeIndex }]}
                            onmouseenter={() => (activeIndex = idx)}
                            onclick={() => runItem(cmd)}
                        >
                            <span class="item-group">{cmd.group}</span>
                            <span class="item-label">{cmd.label}</span>
                            {#if cmd.shortcut}
                                <kbd class="mono">{cmd.shortcut}</kbd>
                            {/if}
                        </button>
                    {/each}
                {/if}
            </div>
        </div>
    </div>
{/if}

<style>
    .palette-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(8, 9, 12, 0.58);
        z-index: 60;
        display: flex;
        justify-content: center;
        align-items: flex-start;
        padding-top: 10vh;
    }

    .palette-box {
        width: min(460px, calc(100vw - 24px));
        background: var(--bg-panel);
        border: 1px solid var(--border-strong);
        border-radius: 6px;
        overflow: hidden;
        box-shadow: 0 18px 44px rgba(0, 0, 0, 0.55);
    }

    .palette-input-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 12px;
        height: 40px;
        border-bottom: 1px solid var(--border);
        background: var(--bg-input);
    }

    .palette-input-row :global(.p-ico) {
        color: var(--text-dim);
        flex-shrink: 0;
    }

    .palette-input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
        color: var(--text);
        font-size: 12.5px;
    }

    .palette-list {
        max-height: 320px;
        overflow-y: auto;
        padding: 4px;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .palette-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        height: 30px;
        padding: 0 8px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--text);
        text-align: left;
        cursor: pointer;
    }

    .palette-item.is-active {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .item-group {
        font-size: 10px;
        color: var(--text-dim);
        width: 64px;
        flex-shrink: 0;
    }

    .item-label {
        flex: 1;
        font-size: 12px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .palette-item kbd {
        font-size: 10px;
        color: var(--text-muted);
        background: var(--bg-input);
        border: 1px solid var(--border);
        border-radius: 3px;
        padding: 1px 5px;
        flex-shrink: 0;
    }

    .palette-empty {
        padding: 18px;
        text-align: center;
        color: var(--text-dim);
        font-size: 11.5px;
    }
</style>

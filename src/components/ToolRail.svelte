<script lang="ts">
    import Bone from "@lucide/svelte/icons/bone";
    import Box from "@lucide/svelte/icons/box";
    import Brush from "@lucide/svelte/icons/brush";
    import Clapperboard from "@lucide/svelte/icons/clapperboard";
    import Copy from "@lucide/svelte/icons/copy";
    import FlipHorizontal2 from "@lucide/svelte/icons/flip-horizontal-2";
    import Focus from "@lucide/svelte/icons/focus";
    import FolderPlus from "@lucide/svelte/icons/folder-plus";
    import Globe from "@lucide/svelte/icons/globe";
    import Grid3x3 from "@lucide/svelte/icons/grid-3x3";
    import Magnet from "@lucide/svelte/icons/magnet";
    import Maximize2 from "@lucide/svelte/icons/maximize-2";
    import MousePointer2 from "@lucide/svelte/icons/mouse-pointer-2";
    import Move from "@lucide/svelte/icons/move";
    import PackagePlus from "@lucide/svelte/icons/package-plus";
    import Palette from "@lucide/svelte/icons/palette";
    import Redo2 from "@lucide/svelte/icons/redo-2";
    import RotateCw from "@lucide/svelte/icons/rotate-cw";
    import Trash from "@lucide/svelte/icons/trash";
    import Undo2 from "@lucide/svelte/icons/undo-2";
    import { workbench } from "../lib/state/workbench.svelte";
</script>

<aside class="tool-rail" aria-label="Viewport tools">
    <!-- mode seleksi klik 3D: cube satuan atau grup bone -->
    <div class="rail-group">
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.pickMode === "cube" }]}
            onclick={() => workbench.setPickMode("cube")}
            title="Pick Cube di Viewport (C)"
        >
            <Box size={14} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.pickMode === "bone" }]}
            onclick={() => workbench.setPickMode("bone")}
            title="Pick Bone di Viewport (B)"
        >
            <Bone size={14} />
        </button>
    </div>

    <div class="rail-sep"></div>

    <div class="rail-group">
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.tool === "select" }]}
            onclick={() => workbench.setTool("select")}
            title="Select (V)"
        >
            <MousePointer2 size={15} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.tool === "translate" }]}
            onclick={() => workbench.setTool("translate")}
            title="Move (W)"
        >
            <Move size={15} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.tool === "rotate" }]}
            onclick={() => workbench.setTool("rotate")}
            title="Rotate (E)"
        >
            <RotateCw size={15} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.tool === "scale" }]}
            onclick={() => workbench.setTool("scale")}
            title="Scale (R)"
        >
            <Maximize2 size={15} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.tool === "paint" }]}
            onclick={() => workbench.toggle3DPaintMode()}
            title="3D Paint langsung di model (P)"
        >
            <Brush size={15} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.rightPanelOpen && workbench.rightTab === "uv" }]}
            onclick={() => workbench.toggleRightPanel("uv")}
            title="Buka UV Editor & Pixel Painter (U)"
        >
            <Palette size={14} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.timelineOpen }]}
            onclick={() => workbench.toggleTimeline()}
            title="Timeline Animasi Keyframe (T)"
        >
            <Clapperboard size={14} />
        </button>
    </div>

    <div class="rail-sep"></div>

    <!-- alat tambah, duplikat, cermin, sama hapus cube / bone -->
    <div class="rail-group">
        <button
            type="button"
            class="rail-btn"
            onclick={() => void workbench.addCube()}
            title="Tambah Cube Baru (Shift+A)"
        >
            <PackagePlus size={14} />
        </button>
        <button
            type="button"
            class="rail-btn"
            onclick={() => void workbench.addBone()}
            title="Tambah Bone Baru (Shift+B)"
        >
            <FolderPlus size={14} />
        </button>
        <button
            type="button"
            class="rail-btn"
            disabled={!workbench.selection}
            onclick={() => void workbench.duplicateSelected()}
            title="Duplikat Pilihan (Ctrl+D)"
        >
            <Copy size={14} />
        </button>
        <button
            type="button"
            class="rail-btn"
            disabled={!workbench.selection}
            onclick={() => void workbench.flipSelectedX()}
            title="Flip X Mirror (Shift+X)"
        >
            <FlipHorizontal2 size={14} />
        </button>
        <button
            type="button"
            class="rail-btn is-danger"
            disabled={!workbench.selection}
            onclick={() => void workbench.deleteSelected()}
            title="Hapus Pilihan (Delete)"
        >
            <Trash size={14} />
        </button>
    </div>

    <div class="rail-sep"></div>

    <div class="rail-group">
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.space === "world" }]}
            onclick={() => workbench.toggleSpace()}
            title={`Transform Space: ${workbench.space === "local" ? "Local" : "World"} (Q)`}
        >
            <Globe size={14} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.snapEnabled }]}
            onclick={() => workbench.toggleSnap()}
            title="Toggle Grid / Angle Snap (S)"
        >
            <Magnet size={14} />
        </button>
        <button
            type="button"
            class={["rail-btn", { "is-active": workbench.gridVisible }]}
            onclick={() => workbench.toggleGrid()}
            title="Toggle Viewport Grid (G)"
        >
            <Grid3x3 size={14} />
        </button>
        <button
            type="button"
            class="rail-btn"
            onclick={() => workbench.frameModel()}
            title="Frame Model (F)"
        >
            <Focus size={14} />
        </button>
    </div>

    <div class="rail-sep"></div>

    <div class="rail-group">
        <button
            type="button"
            class="rail-btn"
            disabled={workbench.undoCount === 0}
            onclick={() => void workbench.undo()}
            title="Undo (Ctrl+Z)"
        >
            <Undo2 size={14} />
        </button>
        <button
            type="button"
            class="rail-btn"
            disabled={workbench.redoCount === 0}
            onclick={() => void workbench.redo()}
            title="Redo (Ctrl+Y)"
        >
            <Redo2 size={14} />
        </button>
    </div>
</aside>

<style>
    .tool-rail {
        width: 38px;
        flex-shrink: 0;
        background: var(--bg-bar);
        border-right: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 6px 0;
        gap: 3px;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-width: none;
    }

    .tool-rail::-webkit-scrollbar {
        display: none;
    }

    .rail-group {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
    }

    .rail-sep {
        width: 20px;
        height: 1px;
        background: var(--border);
        margin: 2px 0;
        flex-shrink: 0;
    }

    .rail-btn {
        width: 28px;
        height: 28px;
        border-radius: 4px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--text-muted);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
    }

    .rail-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--text);
    }

    .rail-btn.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.45);
        color: #ffffff;
    }

    .rail-btn.is-danger:hover:not(:disabled) {
        background: rgba(224, 85, 85, 0.18);
        color: #f28a8a;
    }

    .rail-btn:disabled {
        opacity: 0.32;
        cursor: not-allowed;
    }

    /* di layar hp pindah ke dock bawah biar viewport 3D dapet lebar 100% penuh */
    @media (max-width: 860px) {
        .tool-rail {
            display: none;
        }
    }
</style>

<script lang="ts">
    import Focus from "@lucide/svelte/icons/focus";
    import Globe from "@lucide/svelte/icons/globe";
    import Grid3x3 from "@lucide/svelte/icons/grid-3x3";
    import Magnet from "@lucide/svelte/icons/magnet";
    import Maximize2 from "@lucide/svelte/icons/maximize-2";
    import MousePointer2 from "@lucide/svelte/icons/mouse-pointer-2";
    import Move from "@lucide/svelte/icons/move";
    import Redo2 from "@lucide/svelte/icons/redo-2";
    import RotateCw from "@lucide/svelte/icons/rotate-cw";
    import Undo2 from "@lucide/svelte/icons/undo-2";
    import { workbench } from "../lib/state/workbench.svelte";
</script>

<aside class="tool-rail" aria-label="Viewport tools">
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
            onclick={() => workbench.undo()}
            title="Undo (Ctrl+Z)"
        >
            <Undo2 size={14} />
        </button>
        <button
            type="button"
            class="rail-btn"
            disabled={workbench.redoCount === 0}
            onclick={() => workbench.redo()}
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
        gap: 4px;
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
        margin: 3px 0;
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

    .rail-btn:disabled {
        opacity: 0.32;
        cursor: not-allowed;
    }
</style>

<script lang="ts">
    import Bone from "@lucide/svelte/icons/bone";
    import Box from "@lucide/svelte/icons/box";
    import Brush from "@lucide/svelte/icons/brush";
    import Copy from "@lucide/svelte/icons/copy";
    import FlipHorizontal2 from "@lucide/svelte/icons/flip-horizontal-2";
    import Focus from "@lucide/svelte/icons/focus";
    import FolderPlus from "@lucide/svelte/icons/folder-plus";
    import ListTree from "@lucide/svelte/icons/list-tree";
    import Magnet from "@lucide/svelte/icons/magnet";
    import Maximize2 from "@lucide/svelte/icons/maximize-2";
    import MousePointer2 from "@lucide/svelte/icons/mouse-pointer-2";
    import Move from "@lucide/svelte/icons/move";
    import PackagePlus from "@lucide/svelte/icons/package-plus";
    import Palette from "@lucide/svelte/icons/palette";
    import Radio from "@lucide/svelte/icons/radio";
    import Redo2 from "@lucide/svelte/icons/redo-2";
    import RotateCw from "@lucide/svelte/icons/rotate-cw";
    import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
    import Trash from "@lucide/svelte/icons/trash";
    import Undo2 from "@lucide/svelte/icons/undo-2";
    import { workbench } from "../lib/state/workbench.svelte";
</script>

<!-- dock bawah khusus hp biar jempol gampang klik alat sama panel tanpa nyempitin viewport -->
<nav class="mobile-bottom-bar" aria-label="Mobile quick tools and panels">
    <div class="tools-strip">
        <button
            type="button"
            class={["m-pill", { "is-accent": workbench.pickMode === "cube" }]}
            onclick={() => workbench.setPickMode(workbench.pickMode === "cube" ? "bone" : "cube")}
            title="Ganti mode klik 3D: Cube / Bone"
        >
            {#if workbench.pickMode === "cube"}
                <Box size={14} />
                <span>Cube</span>
            {:else}
                <Bone size={14} />
                <span>Bone</span>
            {/if}
        </button>

        <button
            type="button"
            class={["m-btn", { "is-active": workbench.tool === "select" }]}
            onclick={() => workbench.setTool("select")}
            aria-label="Select"
            title="Select"
        >
            <MousePointer2 size={15} />
        </button>
        <button
            type="button"
            class={["m-btn", { "is-active": workbench.tool === "translate" }]}
            onclick={() => workbench.setTool("translate")}
            aria-label="Move"
            title="Move"
        >
            <Move size={15} />
        </button>
        <button
            type="button"
            class={["m-btn", { "is-active": workbench.tool === "rotate" }]}
            onclick={() => workbench.setTool("rotate")}
            aria-label="Rotate"
            title="Rotate"
        >
            <RotateCw size={15} />
        </button>
        <button
            type="button"
            class={["m-btn", { "is-active": workbench.tool === "scale" }]}
            onclick={() => workbench.setTool("scale")}
            aria-label="Scale"
            title="Scale"
        >
            <Maximize2 size={15} />
        </button>
        <button
            type="button"
            class={["m-btn", { "is-active": workbench.tool === "paint" }]}
            onclick={() => workbench.toggle3DPaintMode()}
            aria-label="3D Paint"
            title="Cat langsung di model 3D"
        >
            <Brush size={15} />
        </button>

        <span class="m-sep"></span>

        <button
            type="button"
            class="m-btn"
            onclick={() => void workbench.addCube()}
            aria-label="Tambah Cube"
            title="Tambah Cube"
        >
            <PackagePlus size={15} />
        </button>
        <button
            type="button"
            class="m-btn"
            onclick={() => void workbench.addBone()}
            aria-label="Tambah Bone"
            title="Tambah Bone"
        >
            <FolderPlus size={15} />
        </button>
        <button
            type="button"
            class="m-btn"
            disabled={!workbench.selection}
            onclick={() => void workbench.duplicateSelected()}
            aria-label="Duplikat"
            title="Duplikat"
        >
            <Copy size={14} />
        </button>
        <button
            type="button"
            class="m-btn"
            disabled={!workbench.selection}
            onclick={() => void workbench.flipSelectedX()}
            aria-label="Flip X"
            title="Flip X"
        >
            <FlipHorizontal2 size={14} />
        </button>
        <button
            type="button"
            class="m-btn is-danger"
            disabled={!workbench.selection}
            onclick={() => void workbench.deleteSelected()}
            aria-label="Hapus"
            title="Hapus"
        >
            <Trash size={14} />
        </button>

        <span class="m-sep"></span>

        <button
            type="button"
            class="m-btn"
            disabled={workbench.undoCount === 0}
            onclick={() => void workbench.undo()}
            aria-label="Undo"
            title="Undo"
        >
            <Undo2 size={15} />
        </button>
        <button
            type="button"
            class="m-btn"
            disabled={workbench.redoCount === 0}
            onclick={() => void workbench.redo()}
            aria-label="Redo"
            title="Redo"
        >
            <Redo2 size={15} />
        </button>
        <button
            type="button"
            class={["m-btn", { "is-active": workbench.snapEnabled }]}
            onclick={() => workbench.toggleSnap()}
            aria-label="Snap"
            title="Snap"
        >
            <Magnet size={14} />
        </button>
        <button
            type="button"
            class="m-btn"
            onclick={() => workbench.frameModel()}
            aria-label="Frame"
            title="Frame Model"
        >
            <Focus size={14} />
        </button>
    </div>

    <div class="sheets-group">
        <button
            type="button"
            class={["sheet-tab", { "is-active": workbench.leftPanelOpen }]}
            onclick={() => workbench.toggleLeftPanel()}
            title="Toggle Outliner"
        >
            <ListTree size={14} />
            <span>Tree</span>
        </button>
        <button
            type="button"
            class={[
                "sheet-tab",
                { "is-active": workbench.rightPanelOpen && workbench.rightTab === "inspector" },
            ]}
            onclick={() => workbench.toggleRightPanel("inspector")}
            title="Toggle Inspector"
        >
            <SlidersHorizontal size={14} />
            <span>Edit</span>
        </button>
        <button
            type="button"
            class={[
                "sheet-tab",
                { "is-active": workbench.rightPanelOpen && workbench.rightTab === "uv" },
            ]}
            onclick={() => workbench.toggleRightPanel("uv")}
            title="Toggle UV & Pixel Painter"
        >
            <Palette size={14} />
            <span>Paint</span>
        </button>
        <button
            type="button"
            class={[
                "sheet-tab",
                {
                    "is-active": workbench.rightPanelOpen && workbench.rightTab === "relay",
                    "is-online": workbench.canRelayControl,
                },
            ]}
            onclick={() => workbench.toggleRightPanel("relay")}
            title="Toggle Live Relay"
        >
            <span class="relay-ico-wrap">
                <Radio size={14} />
                <span class="mini-dot"></span>
            </span>
            <span>Relay</span>
        </button>
    </div>
</nav>

<style>
    .mobile-bottom-bar {
        display: none;
    }

    @media (max-width: 860px) {
        .mobile-bottom-bar {
            display: flex;
            align-items: center;
            width: 100%;
            max-width: 100%;
            min-height: 48px;
            padding: 4px 6px calc(4px + env(safe-area-inset-bottom, 0px));
            background: var(--bg-bar);
            border-top: 1px solid var(--border);
            gap: 6px;
            z-index: 35;
            overflow: hidden;
        }

        .tools-strip {
            flex: 1;
            min-width: 0;
            display: flex;
            align-items: center;
            gap: 3px;
            overflow-x: auto;
            overflow-y: hidden;
            scrollbar-width: none;
            -webkit-overflow-scrolling: touch;
        }

        .tools-strip::-webkit-scrollbar {
            display: none;
        }

        .m-pill {
            height: 34px;
            padding: 0 8px;
            border-radius: 5px;
            border: 1px solid var(--border-strong);
            background: var(--bg-elevated);
            color: var(--text);
            font-size: 10.5px;
            font-weight: 600;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            flex-shrink: 0;
            cursor: pointer;
        }

        .m-pill.is-accent {
            background: var(--bg-selected);
            border-color: rgba(76, 139, 245, 0.5);
            color: #ffffff;
        }

        .m-btn {
            width: 34px;
            height: 34px;
            border-radius: 5px;
            border: 1px solid transparent;
            background: transparent;
            color: var(--text-muted);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            cursor: pointer;
        }

        .m-btn.is-active {
            background: var(--bg-selected);
            border-color: rgba(76, 139, 245, 0.45);
            color: #ffffff;
        }

        .m-btn.is-danger:not(:disabled) {
            color: #e58383;
        }

        .m-btn:disabled {
            opacity: 0.3;
        }

        .m-sep {
            width: 1px;
            height: 20px;
            background: var(--border);
            flex-shrink: 0;
            margin: 0 2px;
        }

        .sheets-group {
            flex-shrink: 0;
            display: flex;
            align-items: center;
            gap: 3px;
            padding-left: 6px;
            border-left: 1px solid var(--border);
        }

        .sheet-tab {
            height: 36px;
            min-width: 38px;
            padding: 2px 5px;
            border-radius: 5px;
            border: 1px solid var(--border);
            background: var(--bg-input);
            color: var(--text-muted);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            font-size: 9px;
            font-weight: 600;
            cursor: pointer;
        }

        .sheet-tab.is-active {
            background: var(--bg-selected);
            border-color: rgba(76, 139, 245, 0.55);
            color: #ffffff;
        }

        .relay-ico-wrap {
            position: relative;
            display: inline-flex;
        }

        .mini-dot {
            position: absolute;
            top: -1px;
            right: -3px;
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--text-dim);
            border: 1px solid var(--bg-bar);
        }

        .sheet-tab.is-online .mini-dot {
            background: var(--ok);
        }
    }
</style>

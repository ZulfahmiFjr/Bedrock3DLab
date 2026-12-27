<script lang="ts">
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import ChevronUp from "@lucide/svelte/icons/chevron-up";
    import FolderPlus from "@lucide/svelte/icons/folder-plus";
    import PackagePlus from "@lucide/svelte/icons/package-plus";
    import Search from "@lucide/svelte/icons/search";
    import X from "@lucide/svelte/icons/x";
    import type { OutlinerDragPayload } from "../lib/types/workbench";
    import { workbench } from "../lib/state/workbench.svelte";
    import OutlinerNodeRow from "./OutlinerNodeRow.svelte";

    let normalizedQuery = $derived(workbench.outlinerQuery.trim().toLowerCase());
    let activeDrag = $state<OutlinerDragPayload | null>(null);
    let rootDropOver = $state(false);

    function handleDragStart(payload: OutlinerDragPayload) {
        activeDrag = payload;
    }

    function handleDragEnd() {
        activeDrag = null;
        rootDropOver = false;
    }

    function handleDropOnBone(targetBoneName: string, fallbackPayload?: OutlinerDragPayload | null) {
        const payload = activeDrag ?? fallbackPayload ?? null;
        activeDrag = null;
        rootDropOver = false;
        if (!payload) return;
        if (payload.kind === "cube") {
            if (payload.boneName !== targetBoneName) {
                void workbench.moveCube(payload.boneName, payload.cubeId, targetBoneName);
            }
        } else if (payload.boneName !== targetBoneName) {
            void workbench.reparentBone(payload.boneName, targetBoneName);
        }
    }

    function onRootDragOver(event: DragEvent) {
        if (activeDrag?.kind !== "bone") return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        rootDropOver = true;
    }

    function onRootDragLeave() {
        rootDropOver = false;
    }

    function onRootDrop(event: DragEvent) {
        event.preventDefault();
        rootDropOver = false;
        let payload = activeDrag;
        if (!payload && event.dataTransfer) {
            try {
                const raw = event.dataTransfer.getData("application/x-b3dlab-drag");
                if (raw) payload = JSON.parse(raw) as OutlinerDragPayload;
            } catch {
                // abaikan payload rusak
            }
        }
        activeDrag = null;
        if (payload?.kind === "bone") {
            void workbench.reparentBone(payload.boneName, null);
        }
    }
</script>

<aside class="outliner-panel" aria-label="Outliner">
    <div class="panel-head">
        <div class="head-left">
            <span class="panel-title">Outliner</span>
            <span class="panel-count mono">
                {workbench.modelStats ? `${workbench.modelStats.boneCount}B · ${workbench.modelStats.cubeCount}C` : "0"}
            </span>
        </div>

        <div class="head-actions">
            <button
                type="button"
                class="head-ico-btn"
                onclick={() => void workbench.addCube()}
                title="Tambah Cube (Shift+A)"
            >
                <PackagePlus size={13} />
            </button>
            <button
                type="button"
                class="head-ico-btn"
                onclick={() => void workbench.addBone()}
                title="Tambah Bone (Shift+B)"
            >
                <FolderPlus size={13} />
            </button>

            <!-- kontrol tinggi sama tutup khusus sheet hp -->
            <button
                type="button"
                class="head-ico-btn mobile-only"
                onclick={() => workbench.toggleMobileSheetExpand()}
                title={workbench.mobileSheetExpanded ? "Kecilkan panel" : "Perluas panel"}
            >
                {#if workbench.mobileSheetExpanded}
                    <ChevronDown size={14} />
                {:else}
                    <ChevronUp size={14} />
                {/if}
            </button>
            <button
                type="button"
                class="head-ico-btn mobile-only"
                onclick={() => workbench.closeMobileDrawers()}
                title="Tutup Outliner"
                aria-label="Tutup Outliner"
            >
                <X size={14} />
            </button>
        </div>
    </div>

    <div class="search-wrap">
        <Search size={12} class="search-ico" />
        <input
            class="search-field"
            type="text"
            placeholder="Filter bones & cubes..."
            bind:value={workbench.outlinerQuery}
            autocomplete="off"
        />
        {#if workbench.outlinerQuery}
            <button
                type="button"
                class="clear-btn"
                onclick={() => (workbench.outlinerQuery = "")}
                aria-label="Clear filter"
            >
                <X size={11} />
            </button>
        {/if}
    </div>

    {#if activeDrag?.kind === "bone"}
        <div
            class={["root-drop-zone", { "is-over": rootDropOver }]}
            ondragover={onRootDragOver}
            ondragleave={onRootDragLeave}
            ondrop={onRootDrop}
            role="region"
            aria-label="Drop bone to unparent to root"
        >
            Lepas di sini untuk jadikan Root Bone
        </div>
    {/if}

    <div class="tree-scroll">
        {#if workbench.boneTree.length === 0}
            <div class="empty-state">
                <p>Belum ada model dimuat</p>
                <span>Drop file .bbmodel, .json, atau .png ke viewport</span>
            </div>
        {:else}
            {#each workbench.boneTree as rootNode (rootNode.name)}
                <OutlinerNodeRow
                    node={rootNode}
                    query={normalizedQuery}
                    {activeDrag}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    onDropOnBone={handleDropOnBone}
                />
            {/each}
        {/if}
    </div>
</aside>

<style>
    .outliner-panel {
        width: 100%;
        height: 100%;
        background: var(--bg-panel);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .panel-head {
        height: 34px;
        padding: 0 8px 0 10px;
        border-bottom: 1px solid var(--border);
        background: var(--bg-bar);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        flex-shrink: 0;
    }

    .head-left {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
    }

    .panel-title {
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--text-muted);
    }

    .panel-count {
        font-size: 10px;
        color: var(--text-dim);
    }

    .head-actions {
        display: flex;
        align-items: center;
        gap: 2px;
    }

    .head-ico-btn {
        width: 24px;
        height: 24px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .head-ico-btn:hover {
        background: var(--bg-hover);
        color: var(--text);
    }

    .mobile-only {
        display: none;
    }

    .search-wrap {
        position: relative;
        padding: 6px 8px;
        border-bottom: 1px solid var(--border);
        display: flex;
        align-items: center;
        flex-shrink: 0;
    }

    .search-wrap :global(.search-ico) {
        position: absolute;
        left: 15px;
        color: var(--text-dim);
        pointer-events: none;
    }

    .search-field {
        width: 100%;
        height: 26px;
        padding: 0 22px 0 24px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text);
        font-size: 11px;
        outline: none;
    }

    .search-field:focus {
        border-color: var(--accent);
    }

    .clear-btn {
        position: absolute;
        right: 12px;
        width: 16px;
        height: 16px;
        border: none;
        background: transparent;
        color: var(--text-muted);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .root-drop-zone {
        margin: 6px 8px 2px;
        padding: 6px 8px;
        border-radius: 4px;
        border: 1px dashed var(--border-strong);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10.5px;
        text-align: center;
        flex-shrink: 0;
    }

    .root-drop-zone.is-over {
        border-color: var(--accent);
        background: var(--bg-selected);
        color: #ffffff;
    }

    .tree-scroll {
        flex: 1;
        overflow-y: auto;
        padding: 4px 0 14px;
    }

    .empty-state {
        padding: 24px 12px;
        text-align: center;
        color: var(--text-dim);
    }

    .empty-state p {
        margin: 0 0 4px;
        color: var(--text-muted);
        font-size: 11.5px;
    }

    .empty-state span {
        font-size: 10.5px;
    }

    @media (max-width: 860px) {
        .mobile-only {
            display: inline-flex;
        }

        .head-ico-btn {
            width: 28px;
            height: 28px;
        }
    }
</style>

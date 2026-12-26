<script lang="ts">
    import Search from "@lucide/svelte/icons/search";
    import X from "@lucide/svelte/icons/x";
    import { workbench } from "../lib/state/workbench.svelte";
    import OutlinerNodeRow from "./OutlinerNodeRow.svelte";

    let normalizedQuery = $derived(workbench.outlinerQuery.trim().toLowerCase());
</script>

<aside class="outliner-panel" aria-label="Outliner">
    <div class="panel-head">
        <span class="panel-title">Outliner</span>
        <span class="panel-count mono">{workbench.modelStats?.boneCount ?? 0}</span>
    </div>

    <div class="search-wrap">
        <Search size={12} class="search-ico" />
        <input
            class="search-field"
            type="text"
            placeholder="Filter bones..."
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

    <div class="tree-scroll">
        {#if workbench.boneTree.length === 0}
            <div class="empty-state">
                <p>Belum ada model dimuat</p>
                <span>Drop file .json &amp; .png ke viewport</span>
            </div>
        {:else}
            {#each workbench.boneTree as rootNode (rootNode.name)}
                <OutlinerNodeRow node={rootNode} query={normalizedQuery} />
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
        height: 32px;
        padding: 0 10px;
        border-bottom: 1px solid var(--border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-shrink: 0;
    }

    .panel-title {
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--text-muted);
    }

    .panel-count {
        font-size: 10.5px;
        color: var(--text-dim);
    }

    .search-wrap {
        position: relative;
        padding: 6px 8px;
        border-bottom: 1px solid var(--border);
        display: flex;
        align-items: center;
    }

    .search-wrap :global(.search-ico) {
        position: absolute;
        left: 15px;
        color: var(--text-dim);
        pointer-events: none;
    }

    .search-field {
        width: 100%;
        height: 25px;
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

    .tree-scroll {
        flex: 1;
        overflow-y: auto;
        padding: 4px 0 12px;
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
</style>

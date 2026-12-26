<script lang="ts">
    import Bone from "@lucide/svelte/icons/bone";
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import Eye from "@lucide/svelte/icons/eye";
    import EyeOff from "@lucide/svelte/icons/eye-off";
    import type { BoneTreeNode } from "../lib/types/bedrock";
    import { workbench } from "../lib/state/workbench.svelte";
    import OutlinerNodeRow from "./OutlinerNodeRow.svelte";

    interface Props {
        node: BoneTreeNode;
        query: string;
    }

    let { node, query }: Props = $props();
    let expanded = $state(true);

    function subtreeMatches(item: BoneTreeNode, q: string): boolean {
        if (!q) return true;
        if (item.name.toLowerCase().includes(q)) return true;
        return item.children.some((child) => subtreeMatches(child, q));
    }

    let visible = $derived(subtreeMatches(node, query));
    let isSelected = $derived(workbench.selectedBoneName === node.name);
    let isHidden = $derived(Boolean(workbench.hiddenBones[node.name]));
</script>

{#if visible}
    <div
        class={["tree-row", { "is-selected": isSelected, "is-hidden-bone": isHidden }]}
        style={`padding-left: ${8 + node.depth * 14}px`}
        role="button"
        tabindex="0"
        onclick={() => workbench.selectBone(node.name)}
        onkeydown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                workbench.selectBone(node.name);
            }
        }}
    >
        {#if node.hasChildren}
            <button
                type="button"
                class="caret-btn"
                onclick={(e) => {
                    e.stopPropagation();
                    expanded = !expanded;
                }}
                aria-label="Toggle children"
            >
                {#if expanded}
                    <ChevronDown size={12} />
                {:else}
                    <ChevronRight size={12} />
                {/if}
            </button>
        {:else}
            <span class="caret-spacer"></span>
        {/if}

        <Bone size={12} class="bone-ico" />
        <span class="bone-name">{node.name}</span>
        {#if node.cubeCount > 0}
            <span class="cube-count mono">{node.cubeCount}</span>
        {/if}
        <button
            type="button"
            class={["eye-btn", { "is-off": isHidden }]}
            onclick={(e) => {
                e.stopPropagation();
                workbench.toggleBoneVisibility(node.name);
            }}
            title={isHidden ? "Tampilkan bone" : "Sembunyikan bone"}
        >
            {#if isHidden}
                <EyeOff size={12} />
            {:else}
                <Eye size={12} />
            {/if}
        </button>
    </div>

    {#if (expanded || query) && node.children.length > 0}
        {#each node.children as child (child.name)}
            <OutlinerNodeRow node={child} {query} />
        {/each}
    {/if}
{/if}

<style>
    .tree-row {
        display: flex;
        align-items: center;
        gap: 5px;
        height: 26px;
        padding-right: 6px;
        color: var(--text);
        cursor: pointer;
        border-radius: 3px;
        margin: 0 4px;
    }

    .tree-row:hover {
        background: var(--bg-hover);
    }

    .tree-row.is-selected {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .tree-row.is-hidden-bone .bone-name {
        color: var(--text-dim);
        text-decoration: line-through;
    }

    .caret-btn,
    .eye-btn {
        width: 18px;
        height: 18px;
        padding: 0;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
    }

    .caret-btn:hover,
    .eye-btn:hover {
        color: var(--text);
        background: rgba(255, 255, 255, 0.06);
    }

    .eye-btn {
        opacity: 0;
    }

    .tree-row:hover .eye-btn,
    .tree-row.is-selected .eye-btn,
    .eye-btn.is-off {
        opacity: 1;
    }

    .eye-btn.is-off {
        color: var(--warn);
    }

    .caret-spacer {
        width: 18px;
        flex-shrink: 0;
    }

    .tree-row :global(.bone-ico) {
        color: var(--text-muted);
        flex-shrink: 0;
    }

    .tree-row.is-selected :global(.bone-ico) {
        color: var(--accent-hover);
    }

    .bone-name {
        flex: 1;
        min-width: 0;
        font-size: 11.5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .cube-count {
        font-size: 10px;
        color: var(--text-dim);
        padding: 0 4px;
    }
</style>

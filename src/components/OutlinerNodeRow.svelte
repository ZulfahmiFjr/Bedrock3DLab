<script lang="ts">
    import Bone from "@lucide/svelte/icons/bone";
    import Box from "@lucide/svelte/icons/box";
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import Eye from "@lucide/svelte/icons/eye";
    import EyeOff from "@lucide/svelte/icons/eye-off";
    import Plus from "@lucide/svelte/icons/plus";
    import type { BoneTreeNode, CubeTreeNode } from "../lib/types/bedrock";
    import type { OutlinerDragPayload } from "../lib/types/workbench";
    import { workbench } from "../lib/state/workbench.svelte";
    import OutlinerNodeRow from "./OutlinerNodeRow.svelte";

    interface Props {
        node: BoneTreeNode;
        query: string;
        activeDrag: OutlinerDragPayload | null;
        onDragStart: (payload: OutlinerDragPayload) => void;
        onDragEnd: () => void;
        onDropOnBone: (targetBoneName: string, fallbackPayload?: OutlinerDragPayload | null) => void;
    }

    let { node, query, activeDrag, onDragStart, onDragEnd, onDropOnBone }: Props = $props();
    let expanded = $state(true);
    let isDropTarget = $state(false);

    function cubeMatches(cube: CubeTreeNode, q: string): boolean {
        if (!q) return true;
        return cube.name.toLowerCase().includes(q);
    }

    function subtreeMatches(item: BoneTreeNode, q: string): boolean {
        if (!q) return true;
        if (item.name.toLowerCase().includes(q)) return true;
        if (item.cubes.some((c) => cubeMatches(c, q))) return true;
        return item.children.some((child) => subtreeMatches(child, q));
    }

    function formatCubeSize(cube: CubeTreeNode): string {
        const s = cube.size.map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)));
        return `${s[0]}×${s[1]}×${s[2]}`;
    }

    function canAcceptDrop(): boolean {
        if (!activeDrag) return false;
        if (activeDrag.kind === "bone") return activeDrag.boneName !== node.name;
        return activeDrag.boneName !== node.name;
    }

    function startBoneDrag(event: DragEvent) {
        const payload: OutlinerDragPayload = { kind: "bone", boneName: node.name };
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("application/x-b3dlab-drag", JSON.stringify(payload));
            event.dataTransfer.setData("text/plain", node.name);
        }
        onDragStart(payload);
    }

    function startCubeDrag(event: DragEvent, cube: CubeTreeNode) {
        event.stopPropagation();
        const payload: OutlinerDragPayload = { kind: "cube", boneName: node.name, cubeId: cube.uid };
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("application/x-b3dlab-drag", JSON.stringify(payload));
            event.dataTransfer.setData("text/plain", cube.name);
        }
        onDragStart(payload);
    }

    function onBoneDragOver(event: DragEvent) {
        if (!canAcceptDrop()) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        isDropTarget = true;
    }

    function onBoneDragLeave() {
        isDropTarget = false;
    }

    function onBoneDrop(event: DragEvent) {
        event.preventDefault();
        event.stopPropagation();
        isDropTarget = false;
        let fallback: OutlinerDragPayload | null = null;
        if (event.dataTransfer) {
            try {
                const raw = event.dataTransfer.getData("application/x-b3dlab-drag");
                if (raw) fallback = JSON.parse(raw) as OutlinerDragPayload;
            } catch {
                fallback = null;
            }
        }
        onDropOnBone(node.name, fallback);
    }

    let visible = $derived(subtreeMatches(node, query));
    let hasExpandable = $derived(node.hasChildren || node.cubes.length > 0);
    let isBoneSelected = $derived(
        workbench.selection?.kind === "bone" && workbench.selection.boneName === node.name
    );
    let isBoneAncestorOfCube = $derived(
        workbench.selection?.kind === "cube" && workbench.selection.boneName === node.name
    );
    let isHidden = $derived(Boolean(workbench.hiddenBones[node.name]));
    let visibleCubes = $derived(
        query && !node.name.toLowerCase().includes(query)
            ? node.cubes.filter((c) => cubeMatches(c, query))
            : node.cubes
    );
</script>

{#if visible}
    <div
        class={[
            "tree-row",
            {
                "is-selected": isBoneSelected,
                "is-parent-active": isBoneAncestorOfCube,
                "is-hidden-bone": isHidden,
                "is-drop-target": isDropTarget,
            },
        ]}
        style={`padding-left: ${8 + node.depth * 14}px`}
        draggable="true"
        ondragstart={startBoneDrag}
        ondragend={onDragEnd}
        ondragover={onBoneDragOver}
        ondragleave={onBoneDragLeave}
        ondrop={onBoneDrop}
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
        {#if hasExpandable}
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

        <button
            type="button"
            class="row-action-btn"
            onclick={(e) => {
                e.stopPropagation();
                void workbench.addCube(node.name);
                expanded = true;
            }}
            title={`Tambah cube ke bone '${node.name}'`}
        >
            <Plus size={12} />
        </button>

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

    {#if expanded || query}
        {#each visibleCubes as cube (cube.uid)}
            <div
                class={[
                    "tree-row cube-row",
                    {
                        "is-selected": workbench.selectedCubeId === cube.uid,
                        "is-hidden-bone": isHidden,
                    },
                ]}
                style={`padding-left: ${26 + (node.depth + 1) * 14}px`}
                draggable="true"
                ondragstart={(e) => startCubeDrag(e, cube)}
                ondragend={onDragEnd}
                role="button"
                tabindex="0"
                onclick={() => workbench.selectCube(node.name, cube.uid)}
                onkeydown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        workbench.selectCube(node.name, cube.uid);
                    }
                }}
            >
                <Box size={11} class="cube-ico" />
                <span class="cube-name">{cube.name}</span>
                <span class="cube-size mono">{formatCubeSize(cube)}</span>
            </div>
        {/each}

        {#if node.children.length > 0}
            {#each node.children as child (child.name)}
                <OutlinerNodeRow
                    node={child}
                    {query}
                    {activeDrag}
                    {onDragStart}
                    {onDragEnd}
                    {onDropOnBone}
                />
            {/each}
        {/if}
    {/if}
{/if}

<style>
    .tree-row {
        display: flex;
        align-items: center;
        gap: 5px;
        height: 27px;
        padding-right: 6px;
        color: var(--text);
        cursor: pointer;
        border-radius: 3px;
        margin: 0 4px;
        border: 1px solid transparent;
    }

    .tree-row:hover {
        background: var(--bg-hover);
    }

    .tree-row.is-parent-active {
        background: rgba(76, 139, 245, 0.1);
    }

    .tree-row.is-selected {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .tree-row.is-drop-target {
        border-color: var(--accent);
        background: rgba(76, 139, 245, 0.22);
    }

    .tree-row.is-hidden-bone .bone-name,
    .tree-row.is-hidden-bone .cube-name {
        color: var(--text-dim);
        text-decoration: line-through;
    }

    .cube-row {
        height: 24px;
        color: var(--text-muted);
    }

    .cube-row.is-selected {
        color: #ffffff;
    }

    .caret-btn,
    .eye-btn,
    .row-action-btn {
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
    .eye-btn:hover,
    .row-action-btn:hover {
        color: var(--text);
        background: rgba(255, 255, 255, 0.08);
    }

    .eye-btn,
    .row-action-btn {
        opacity: 0;
    }

    .tree-row:hover .eye-btn,
    .tree-row.is-selected .eye-btn,
    .tree-row:hover .row-action-btn,
    .tree-row.is-selected .row-action-btn,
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

    .cube-row :global(.cube-ico) {
        color: #79b896;
        flex-shrink: 0;
    }

    .cube-row.is-selected :global(.cube-ico) {
        color: #a9e6c4;
    }

    .bone-name,
    .cube-name {
        flex: 1;
        min-width: 0;
        font-size: 11.5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .cube-name {
        font-size: 11px;
    }

    .cube-count,
    .cube-size {
        font-size: 9.5px;
        color: var(--text-dim);
        padding: 0 3px;
        flex-shrink: 0;
    }

    @media (max-width: 860px) {
        .tree-row {
            height: 32px;
        }

        .cube-row {
            height: 29px;
        }

        .eye-btn,
        .row-action-btn {
            opacity: 0.7;
            width: 24px;
            height: 24px;
        }
    }
</style>

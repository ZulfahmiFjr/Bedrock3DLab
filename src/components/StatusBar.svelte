<script lang="ts">
    import { workbench } from "../lib/state/workbench.svelte";

    const TOOL_LABELS = {
        select: "Select",
        translate: "Move",
        rotate: "Rotate",
        scale: "Scale",
        paint: "3D Paint",
    } as const;
</script>

<footer class="statusbar mono">
    <div class="sb-left">
        <span>Pick: <strong>{workbench.pickMode === "cube" ? "Cube" : "Bone"}</strong></span>
        <span class="sep">|</span>
        <span>Tool: <strong>{TOOL_LABELS[workbench.tool]}</strong></span>
        <span class="sep">|</span>
        <span>Space: <strong>{workbench.space === "local" ? "Local" : "World"}</strong></span>
        <span class="sep">|</span>
        <span>Snap: <strong>{workbench.snapEnabled ? "On" : "Off"}</strong></span>
        {#if workbench.modelStats}
            <span class="sep hide-sm">|</span>
            <span class="hide-sm">
                {workbench.modelStats.boneCount}B / {workbench.modelStats.cubeCount}C · {workbench.modelStats.textureWidth}×{workbench.modelStats.textureHeight}
            </span>
        {/if}
    </div>

    <div class="sb-right">
        <span class="hide-sm">Undo {workbench.undoCount} · Redo {workbench.redoCount}</span>
        <span class="sep hide-sm">|</span>
        <span class={["relay-sb", { "is-online": workbench.canRelayControl }]}>
            Relay: {workbench.relayStatus}
        </span>
    </div>
</footer>

<style>
    .statusbar {
        height: 24px;
        background: var(--bg-bar);
        border-top: 1px solid var(--border);
        padding: 0 10px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 10.5px;
        color: var(--text-dim);
        gap: 10px;
        overflow: hidden;
    }

    .sb-left,
    .sb-right {
        display: flex;
        align-items: center;
        gap: 7px;
        white-space: nowrap;
        min-width: 0;
    }

    .statusbar strong {
        color: var(--text-muted);
        font-weight: 500;
    }

    .sep {
        color: #2b303b;
    }

    .relay-sb.is-online {
        color: var(--ok);
    }

    @media (max-width: 860px) {
        .hide-sm {
            display: none;
        }
    }
</style>

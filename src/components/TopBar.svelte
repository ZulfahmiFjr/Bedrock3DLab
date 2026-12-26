<script lang="ts">
    import Box from "@lucide/svelte/icons/box";
    import Camera from "@lucide/svelte/icons/camera";
    import Download from "@lucide/svelte/icons/download";
    import FolderOpen from "@lucide/svelte/icons/folder-open";
    import PanelLeft from "@lucide/svelte/icons/panel-left";
    import PanelRight from "@lucide/svelte/icons/panel-right";
    import Radio from "@lucide/svelte/icons/radio";
    import Search from "@lucide/svelte/icons/search";
    import type { ShadingMode } from "../lib/types/workbench";
    import { workbench } from "../lib/state/workbench.svelte";

    let jsonInputEl = $state<HTMLInputElement | null>(null);
    let pngInputEl = $state<HTMLInputElement | null>(null);

    const SHADING_ITEMS: { mode: ShadingMode; label: string }[] = [
        { mode: "minecraft", label: "Shaded" },
        { mode: "flat", label: "Flat" },
        { mode: "solid", label: "Clay" },
        { mode: "uv", label: "UV" },
        { mode: "wireframe", label: "Wire" },
    ];

    function onJsonSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.loadLocalJsonFile(file);
        input.value = "";
    }

    function onPngSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.loadLocalTextureFile(file);
        input.value = "";
    }

    function openRelayTab() {
        workbench.rightTab = "relay";
        workbench.rightPanelOpen = true;
    }
</script>

<header class="topbar">
    <div class="topbar-left">
        <button
            type="button"
            class={["wb-btn wb-btn-ghost icon-only", { "is-active": workbench.leftPanelOpen }]}
            onclick={() => (workbench.leftPanelOpen = !workbench.leftPanelOpen)}
            title="Toggle Outliner"
        >
            <PanelLeft size={14} />
        </button>

        <div class="brand">
            <Box size={14} class="brand-icon" />
            <span class="brand-name">Bedrock3DLab</span>
            <span class="brand-sep">/</span>
            <span class="doc-name mono" title={workbench.loadedJsonName}>{workbench.loadedJsonName}</span>
        </div>

        <div class="divider"></div>

        <button type="button" class="wb-btn wb-btn-ghost" onclick={() => jsonInputEl?.click()} title="Buka file geometry .json">
            <FolderOpen size={13} />
            <span>Open JSON</span>
        </button>
        <button type="button" class="wb-btn wb-btn-ghost" onclick={() => pngInputEl?.click()} title="Ganti tekstur .png">
            <span>Texture</span>
        </button>

        <div class="samples-group">
            <button type="button" class="sample-link" onclick={() => workbench.loadSample("player")}>Player</button>
            <button type="button" class="sample-link" onclick={() => workbench.loadSample("boat")}>Boat</button>
            <button type="button" class="sample-link" onclick={() => workbench.loadSample("sniffer")}>Sniffer</button>
        </div>

        <input bind:this={jsonInputEl} type="file" accept=".json" class="sr-file" onchange={onJsonSelected} />
        <input bind:this={pngInputEl} type="file" accept=".png" class="sr-file" onchange={onPngSelected} />
    </div>

    <div class="topbar-center">
        <div class="seg-group" role="group" aria-label="Shading mode">
            {#each SHADING_ITEMS as item}
                <button
                    type="button"
                    class={["seg-item", { "is-active": workbench.shadingMode === item.mode }]}
                    onclick={() => workbench.setShadingMode(item.mode)}
                >
                    {item.label}
                </button>
            {/each}
        </div>
    </div>

    <div class="topbar-right">
        <button
            type="button"
            class="wb-btn wb-btn-ghost cmd-trigger"
            onclick={() => (workbench.commandPaletteOpen = true)}
            title="Command Palette (Ctrl+K)"
        >
            <Search size={12} />
            <kbd class="mono">Ctrl K</kbd>
        </button>

        <button type="button" class="wb-btn" onclick={() => workbench.takeScreenshot()} title="Screenshot transparan PNG">
            <Camera size={13} />
            <span class="hide-sm">Render</span>
        </button>

        <button type="button" class="wb-btn wb-btn-primary" onclick={() => workbench.exportJson()} title="Export Bedrock geometry JSON">
            <Download size={13} />
            <span class="hide-sm">Export</span>
        </button>

        <button
            type="button"
            class={[
                "relay-indicator",
                {
                    "is-online": workbench.canRelayControl,
                    "is-connecting": workbench.relayState === "connecting",
                },
            ]}
            onclick={openRelayTab}
            title="Live Skin Relay"
        >
            <Radio size={12} />
            <span class="relay-dot"></span>
            <span class="hide-sm">Relay</span>
        </button>

        <button
            type="button"
            class={["wb-btn wb-btn-ghost icon-only", { "is-active": workbench.rightPanelOpen }]}
            onclick={() => (workbench.rightPanelOpen = !workbench.rightPanelOpen)}
            title="Toggle Inspector / Relay"
        >
            <PanelRight size={14} />
        </button>
    </div>
</header>

<style>
    .topbar {
        height: 38px;
        background: var(--bg-bar);
        border-bottom: 1px solid var(--border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 8px;
        gap: 8px;
        z-index: 20;
    }

    .topbar-left,
    .topbar-center,
    .topbar-right {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
    }

    .brand {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 0 6px;
        min-width: 0;
    }

    .brand :global(.brand-icon) {
        color: var(--accent);
        flex-shrink: 0;
    }

    .brand-name {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: -0.01em;
        color: var(--text);
        white-space: nowrap;
    }

    .brand-sep {
        color: var(--text-dim);
    }

    .doc-name {
        font-size: 11px;
        color: var(--text-muted);
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .divider {
        width: 1px;
        height: 16px;
        background: var(--border);
        margin: 0 4px;
    }

    .samples-group {
        display: flex;
        align-items: center;
        gap: 2px;
        margin-left: 2px;
        padding-left: 6px;
        border-left: 1px solid var(--border);
    }

    .sample-link {
        height: 22px;
        padding: 0 6px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-dim);
        font-size: 11px;
        cursor: pointer;
    }

    .sample-link:hover {
        color: var(--text);
        background: var(--bg-hover);
    }

    .seg-group {
        display: inline-flex;
        align-items: center;
        padding: 2px;
        border-radius: 5px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        gap: 1px;
    }

    .seg-item {
        height: 22px;
        padding: 0 8px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 500;
        cursor: pointer;
    }

    .seg-item:hover {
        color: var(--text);
    }

    .seg-item.is-active {
        background: var(--bg-hover);
        color: #ffffff;
    }

    .icon-only {
        width: 26px;
        padding: 0;
    }

    .cmd-trigger kbd {
        font-size: 10px;
        color: var(--text-dim);
        background: var(--bg-input);
        border: 1px solid var(--border);
        border-radius: 3px;
        padding: 1px 4px;
    }

    .relay-indicator {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 26px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 500;
        cursor: pointer;
    }

    .relay-indicator:hover {
        border-color: var(--border-strong);
        color: var(--text);
    }

    .relay-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--text-dim);
    }

    .relay-indicator.is-online .relay-dot {
        background: var(--ok);
    }

    .relay-indicator.is-online {
        color: var(--text);
        border-color: rgba(63, 185, 104, 0.35);
    }

    .relay-indicator.is-connecting .relay-dot {
        background: var(--warn);
    }

    .sr-file {
        display: none;
    }

    @media (max-width: 1080px) {
        .samples-group,
        .doc-name,
        .brand-sep {
            display: none;
        }
    }

    @media (max-width: 780px) {
        .topbar-center,
        .cmd-trigger,
        .hide-sm {
            display: none;
        }
    }
</style>

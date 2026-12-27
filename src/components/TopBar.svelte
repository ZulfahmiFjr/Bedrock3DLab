<script lang="ts">
    import Box from "@lucide/svelte/icons/box";
    import Camera from "@lucide/svelte/icons/camera";
    import Clapperboard from "@lucide/svelte/icons/clapperboard";
    import Download from "@lucide/svelte/icons/download";
    import FilePlus from "@lucide/svelte/icons/file-plus";
    import FolderOpen from "@lucide/svelte/icons/folder-open";
    import Image from "@lucide/svelte/icons/image";
    import PanelLeft from "@lucide/svelte/icons/panel-left";
    import PanelRight from "@lucide/svelte/icons/panel-right";
    import Radio from "@lucide/svelte/icons/radio";
    import Search from "@lucide/svelte/icons/search";
    import type { ShadingMode } from "../lib/types/workbench";
    import { workbench } from "../lib/state/workbench.svelte";

    let modelInputEl = $state<HTMLInputElement | null>(null);
    let pngInputEl = $state<HTMLInputElement | null>(null);

    const SHADING_ITEMS: { mode: ShadingMode; label: string }[] = [
        { mode: "minecraft", label: "Shaded" },
        { mode: "flat", label: "Flat" },
        { mode: "solid", label: "Clay" },
        { mode: "uv", label: "UV" },
        { mode: "wireframe", label: "Wire" },
    ];

    function onModelSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.loadLocalModelFile(file);
        input.value = "";
    }

    function onPngSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.loadLocalTextureFile(file);
        input.value = "";
    }
</script>

<header class="topbar">
    <div class="topbar-left">
        <button
            type="button"
            class={["wb-btn wb-btn-ghost icon-only desktop-only", { "is-active": workbench.leftPanelOpen }]}
            onclick={() => workbench.toggleLeftPanel()}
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

        <div class="divider desktop-only"></div>

        <button
            type="button"
            class="wb-btn wb-btn-ghost compact-btn"
            onclick={() => void workbench.newBlankModel()}
            title="Buat proyek model baru kosong"
        >
            <FilePlus size={13} />
            <span class="hide-sm">New</span>
        </button>

        <button
            type="button"
            class="wb-btn wb-btn-ghost compact-btn"
            onclick={() => modelInputEl?.click()}
            title="Buka file .json Bedrock atau .bbmodel Blockbench"
        >
            <FolderOpen size={13} />
            <span class="hide-sm">Open</span>
        </button>

        <button
            type="button"
            class="wb-btn wb-btn-ghost compact-btn"
            onclick={() => pngInputEl?.click()}
            title="Ganti tekstur .png"
        >
            <Image size={13} />
            <span class="hide-sm">Texture</span>
        </button>

        <div class="samples-group">
            <button type="button" class="sample-link" onclick={() => void workbench.loadSample("player")}>Player</button>
            <button type="button" class="sample-link" onclick={() => void workbench.loadSample("boat")}>Boat</button>
            <button type="button" class="sample-link" onclick={() => void workbench.loadSample("sniffer")}>Sniffer</button>
        </div>

        <input
            bind:this={modelInputEl}
            type="file"
            accept=".json,.bbmodel"
            class="sr-file"
            onchange={onModelSelected}
        />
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
            class={["wb-btn wb-btn-ghost compact-btn", { "is-active": workbench.timelineOpen }]}
            onclick={() => workbench.toggleTimeline()}
            title="Buka / Tutup Timeline Animasi (T)"
        >
            <Clapperboard size={13} />
            <span class="hide-sm">Animate</span>
        </button>

        <button
            type="button"
            class="wb-btn wb-btn-ghost cmd-trigger"
            onclick={() => (workbench.commandPaletteOpen = true)}
            title="Command Palette (Ctrl+K)"
        >
            <Search size={13} />
            <kbd class="mono hide-sm">Ctrl K</kbd>
        </button>

        <button
            type="button"
            class="wb-btn compact-btn"
            onclick={() => workbench.takeScreenshot()}
            title="Screenshot transparan PNG"
        >
            <Camera size={13} />
            <span class="hide-sm">Render</span>
        </button>

        <button
            type="button"
            class="wb-btn wb-btn-primary compact-btn"
            onclick={() => workbench.exportJson()}
            title="Export Bedrock geometry JSON"
        >
            <Download size={13} />
            <span class="hide-sm">Export</span>
        </button>

        <button
            type="button"
            class={[
                "relay-indicator desktop-only",
                {
                    "is-online": workbench.canRelayControl,
                    "is-connecting": workbench.relayState === "connecting",
                },
            ]}
            onclick={() => workbench.toggleRightPanel("relay")}
            title="Live Skin Relay"
        >
            <Radio size={12} />
            <span class="relay-dot"></span>
            <span class="hide-sm">Relay</span>
        </button>

        <button
            type="button"
            class={["wb-btn wb-btn-ghost icon-only desktop-only", { "is-active": workbench.rightPanelOpen }]}
            onclick={() => workbench.toggleRightPanel()}
            title="Toggle Inspector / Relay"
        >
            <PanelRight size={14} />
        </button>
    </div>
</header>

<style>
    .topbar {
        width: 100%;
        max-width: 100%;
        height: 38px;
        background: var(--bg-bar);
        border-bottom: 1px solid var(--border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 8px;
        gap: 6px;
        z-index: 20;
        overflow: hidden;
    }

    .topbar-left,
    .topbar-center,
    .topbar-right {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
    }

    .topbar-right {
        flex-shrink: 0;
    }

    .brand {
        display: flex;
        align-items: center;
        gap: 5px;
        padding: 0 4px;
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
        overflow: hidden;
        text-overflow: ellipsis;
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
        flex-shrink: 0;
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
        flex-shrink: 0;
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

    @media (max-width: 1140px) {
        .samples-group,
        .doc-name,
        .brand-sep {
            display: none;
        }
    }

    @media (max-width: 860px) {
        .topbar {
            padding: 0 6px;
            gap: 4px;
        }

        .topbar-center,
        .desktop-only,
        .hide-sm {
            display: none;
        }

        .compact-btn,
        .cmd-trigger {
            width: 28px;
            padding: 0;
        }

        .brand {
            padding: 0 2px;
        }
    }

    @media (max-width: 390px) {
        .brand-name {
            display: none;
        }
    }
</style>

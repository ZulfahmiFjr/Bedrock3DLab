<script lang="ts">
    import FolderOpen from "@lucide/svelte/icons/folder-open";
    import Image from "@lucide/svelte/icons/image";
    import Plug from "@lucide/svelte/icons/plug";
    import PlugZap from "@lucide/svelte/icons/plug-zap";
    import RefreshCw from "@lucide/svelte/icons/refresh-cw";
    import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
    import Send from "@lucide/svelte/icons/send";
    import Undo2 from "@lucide/svelte/icons/undo-2";
    import type { TransformSnapshot } from "../lib/engine/undo";
    import { getGeometryIdentifier } from "../lib/bedrock/parser";
    import { getRelayPlayerKey } from "../lib/relay/client";
    import { workbench } from "../lib/state/workbench.svelte";
    import ScrubNumber from "./ScrubNumber.svelte";

    let scrubBefore: TransformSnapshot | null = null;
    let jsonInputEl = $state<HTMLInputElement | null>(null);
    let pngInputEl = $state<HTMLInputElement | null>(null);

    function startScrub() {
        scrubBefore = workbench.beginNumericEdit();
    }

    function endScrub() {
        workbench.commitNumericEdit(scrubBefore);
        scrubBefore = null;
    }

    function onGeometryChange(event: Event) {
        const select = event.currentTarget as HTMLSelectElement;
        const idx = Number(select.value);
        if (Number.isInteger(idx)) {
            void workbench.selectGeometry(idx);
        }
    }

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
</script>

<aside class="inspector-panel" aria-label="Inspector and Live Relay">
    <div class="tab-bar">
        <button
            type="button"
            class={["tab-btn", { "is-active": workbench.rightTab === "inspector" }]}
            onclick={() => (workbench.rightTab = "inspector")}
        >
            Inspector
        </button>
        <button
            type="button"
            class={["tab-btn", { "is-active": workbench.rightTab === "relay" }]}
            onclick={() => (workbench.rightTab = "relay")}
        >
            <span
                class={[
                    "tab-dot",
                    {
                        "is-online": workbench.canRelayControl,
                        "is-warn": workbench.relayState === "connecting",
                    },
                ]}
            ></span>
            <span>Live Relay</span>
        </button>
    </div>

    <div class="panel-body">
        {#if workbench.rightTab === "inspector"}
            <!-- bagian transform bone terpilih -->
            <section class="wb-section">
                <div class="wb-section-head">
                    <span class="wb-section-title">
                        {workbench.selectedBoneName ? `Bone · ${workbench.selectedBoneName}` : "Transform"}
                    </span>
                    {#if workbench.selectedBoneName}
                        <button
                            type="button"
                            class="link-btn"
                            onclick={() => workbench.resetSelectedBone()}
                            title="Kembalikan transform bone ke posisi awal"
                        >
                            <RotateCcw size={11} />
                            <span>Reset</span>
                        </button>
                    {/if}
                </div>

                {#if workbench.selectedBoneName && workbench.selectedBoneTransform}
                    <div class="vec-group">
                        <span class="vec-label">Position</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.position[0]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("position", 0, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.position[1]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("position", 1, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.position[2]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("position", 2, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Rotation</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.rotationDeg[0]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("rotationDeg", 0, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.rotationDeg[1]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("rotationDeg", 1, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.rotationDeg[2]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("rotationDeg", 2, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Scale</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.scale[0]}
                                step={0.05}
                                fineStep={0.01}
                                min={0.05}
                                max={20}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("scale", 0, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.scale[1]}
                                step={0.05}
                                fineStep={0.01}
                                min={0.05}
                                max={20}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("scale", 1, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.scale[2]}
                                step={0.05}
                                fineStep={0.01}
                                min={0.05}
                                max={20}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("scale", 2, v, scrubBefore)}
                                onScrubEnd={endScrub}
                            />
                        </div>
                    </div>

                    <div class="kv-grid">
                        <span>Parent</span>
                        <strong class="mono">{workbench.selectedBoneTransform.parent || "root"}</strong>
                        <span>Bedrock Pivot</span>
                        <strong class="mono">
                            {workbench.selectedBoneTransform.bedrockPivot[0]}, {workbench.selectedBoneTransform.bedrockPivot[1]}, {workbench.selectedBoneTransform.bedrockPivot[2]}
                        </strong>
                        <span>Cubes</span>
                        <strong class="mono">{workbench.selectedBoneTransform.cubeCount}</strong>
                    </div>
                {:else}
                    <p class="muted-note">Klik bone di viewport atau Outliner untuk mengedit posisi, rotasi, dan skala.</p>
                {/if}
            </section>

            <!-- bagian file sama geometry -->
            <section class="wb-section">
                <div class="wb-section-head">
                    <span class="wb-section-title">Model &amp; Geometry</span>
                </div>

                <div class="btn-row-2">
                    <button type="button" class="wb-btn" onclick={() => jsonInputEl?.click()}>
                        <FolderOpen size={12} />
                        <span>Muat JSON</span>
                    </button>
                    <button type="button" class="wb-btn" onclick={() => pngInputEl?.click()}>
                        <Image size={12} />
                        <span>Muat PNG</span>
                    </button>
                    <input bind:this={jsonInputEl} type="file" accept=".json" class="sr-file" onchange={onJsonSelected} />
                    <input bind:this={pngInputEl} type="file" accept=".png" class="sr-file" onchange={onPngSelected} />
                </div>

                {#if workbench.geometries.length > 1}
                    <label class="wb-field">
                        <span class="wb-field-label">Geometry Aktif ({workbench.geometries.length})</span>
                        <select
                            class="wb-select mono"
                            value={workbench.activeGeometryIndex ?? 0}
                            onchange={onGeometryChange}
                        >
                            {#each workbench.geometries as geo, idx}
                                <option value={idx}>{idx + 1}. {getGeometryIdentifier(geo, idx)}</option>
                            {/each}
                        </select>
                    </label>
                {/if}

                {#if workbench.modelStats}
                    <div class="kv-grid">
                        <span>Identifier</span>
                        <strong class="mono scroll-val" title={workbench.activeGeometryIdentifier}>
                            {workbench.activeGeometryIdentifier}
                        </strong>
                        <span>Format</span>
                        <strong class="mono">{workbench.modelStats.formatVersion}</strong>
                        <span>Texture</span>
                        <strong class="mono">
                            {workbench.modelStats.textureWidth}×{workbench.modelStats.textureHeight}
                        </strong>
                        <span>UV Mode</span>
                        <strong class="mono">{workbench.modelStats.uvMode}</strong>
                        <span>Topology</span>
                        <strong class="mono">
                            {workbench.modelStats.boneCount} bones · {workbench.modelStats.cubeCount} cubes
                        </strong>
                    </div>
                {/if}

                <label class="check-row">
                    <input type="checkbox" bind:checked={workbench.bakeScaleOnExport} />
                    <span>Bake bone scale ke cube saat Export JSON</span>
                </label>
            </section>
        {:else}
            <!-- tab live skin relay -->
            <section class="wb-section">
                <div class="wb-section-head">
                    <span class="wb-section-title">Koneksi Server Relay</span>
                    <span class="peer-tag mono">
                        {workbench.relayPeersCount} {workbench.relayPeersCount === 1 ? "device" : "devices"}
                    </span>
                </div>

                <label class="wb-field">
                    <span class="wb-field-label">Relay WS URL</span>
                    <input
                        class="wb-input mono"
                        type="text"
                        bind:value={workbench.relayUrl}
                        placeholder="wss://bedrock3dlab-relay.zulfahmifjr.workers.dev/ws"
                        autocomplete="off"
                    />
                </label>

                <div class="btn-row-2">
                    <label class="wb-field">
                        <span class="wb-field-label">Server ID</span>
                        <input
                            class="wb-input mono"
                            type="text"
                            bind:value={workbench.relayServerId}
                            placeholder="srv_..."
                            autocomplete="off"
                        />
                    </label>
                    <label class="wb-field">
                        <span class="wb-field-label">Pair Code</span>
                        <input
                            class="wb-input mono"
                            type="text"
                            bind:value={workbench.relayPairCode}
                            placeholder="XXXX-XXXX"
                            autocomplete="off"
                        />
                    </label>
                </div>

                <div class="btn-row-2">
                    <button
                        type="button"
                        class="wb-btn wb-btn-primary"
                        disabled={workbench.relayState === "connected" || workbench.relayState === "connecting"}
                        onclick={() => workbench.connectRelay()}
                    >
                        <PlugZap size={12} />
                        <span>Connect</span>
                    </button>
                    <button
                        type="button"
                        class="wb-btn"
                        disabled={workbench.relayState === "disconnected"}
                        onclick={() => workbench.disconnectRelay()}
                    >
                        <Plug size={12} />
                        <span>Disconnect</span>
                    </button>
                </div>

                <div class="relay-status-line">
                    <span
                        class={[
                            "tab-dot",
                            {
                                "is-online": workbench.canRelayControl,
                                "is-warn": workbench.relayState === "connecting",
                                "is-err": workbench.relayState === "error",
                            },
                        ]}
                    ></span>
                    <span class="mono">{workbench.relayStatus}</span>
                </div>
            </section>

            {#if workbench.activeRelaySkin}
                <section class="wb-section">
                    <div class="wb-section-head">
                        <span class="wb-section-title">Skin Player Aktif</span>
                    </div>

                    <div class="kv-grid">
                        <span>Player</span>
                        <strong class="mono scroll-val" title={workbench.activeRelaySkin.playerName}>
                            {workbench.activeRelaySkin.playerName || "-"}
                        </strong>
                        <span>Skin ID</span>
                        <strong class="mono scroll-val" title={workbench.activeRelaySkin.skinId}>
                            {workbench.activeRelaySkin.skinId || "-"}
                        </strong>
                        <span>Texture</span>
                        <strong class="mono">
                            {workbench.activeRelaySkin.textureWidth}×{workbench.activeRelaySkin.textureHeight}
                        </strong>
                        <span>Geometry</span>
                        <strong class="mono scroll-val" title={workbench.activeRelaySkin.geometryLabel}>
                            {workbench.activeRelaySkin.geometryLabel}
                        </strong>
                    </div>

                    <label class="check-row">
                        <input
                            type="checkbox"
                            checked={workbench.relayLiveSyncEnabled}
                            onchange={(e) => workbench.toggleRelayLiveSync((e.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>Live Sync 2-Arah antar device &amp; server</span>
                    </label>

                    <div class="btn-row-2">
                        <button
                            type="button"
                            class="wb-btn wb-btn-primary"
                            disabled={!workbench.canRelayApply}
                            onclick={() => workbench.applyRelaySkin({ live: false, includeSkinData: true, fullSync: true })}
                        >
                            <Send size={12} />
                            <span>Apply</span>
                        </button>
                        <button
                            type="button"
                            class="wb-btn"
                            disabled={!workbench.canRelayRevert}
                            onclick={() => workbench.revertRelaySkin()}
                        >
                            <Undo2 size={12} />
                            <span>Revert</span>
                        </button>
                    </div>
                </section>
            {/if}

            <section class="wb-section flex-grow">
                <div class="wb-section-head">
                    <span class="wb-section-title">Player Online ({workbench.relayPlayers.length})</span>
                    <button
                        type="button"
                        class="link-btn"
                        disabled={!workbench.canRelayControl}
                        onclick={() => workbench.refreshRelayPlayers()}
                    >
                        <RefreshCw size={11} />
                        <span>Refresh</span>
                    </button>
                </div>

                {#if workbench.relayPlayers.length === 0}
                    <p class="muted-note">
                        {workbench.canRelayControl
                            ? "Belum ada player online di server."
                            : "Hubungkan server via /b3dlab link untuk memuat daftar player."}
                    </p>
                {:else}
                    <div class="player-list">
                        {#each workbench.relayPlayers as player (getRelayPlayerKey(player))}
                            <button
                                type="button"
                                class={[
                                    "player-row",
                                    {
                                        "is-active": workbench.selectedRelayPlayerKey === getRelayPlayerKey(player),
                                        "is-offline": !player.online,
                                    },
                                ]}
                                disabled={!player.online}
                                onclick={() => workbench.requestRelayPlayerSkin(player)}
                            >
                                <div class="player-main">
                                    <strong class="player-name">{player.name}</strong>
                                    <span class="player-uuid mono">{player.uuid || "UUID tidak tersedia"}</span>
                                </div>
                                <span class={["player-state mono", { "is-online": player.online }]}>
                                    {player.online ? "online" : "offline"}
                                </span>
                            </button>
                        {/each}
                    </div>
                {/if}
            </section>
        {/if}
    </div>
</aside>

<style>
    .inspector-panel {
        width: 100%;
        height: 100%;
        background: var(--bg-panel);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .tab-bar {
        height: 32px;
        display: grid;
        grid-template-columns: 1fr 1fr;
        border-bottom: 1px solid var(--border);
        background: var(--bg-bar);
        flex-shrink: 0;
    }

    .tab-btn {
        border: none;
        border-bottom: 2px solid transparent;
        background: transparent;
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
    }

    .tab-btn:hover {
        color: var(--text);
    }

    .tab-btn.is-active {
        color: #ffffff;
        background: var(--bg-panel);
        border-bottom-color: var(--accent);
    }

    .tab-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--text-dim);
        flex-shrink: 0;
    }

    .tab-dot.is-online {
        background: var(--ok);
    }

    .tab-dot.is-warn {
        background: var(--warn);
    }

    .tab-dot.is-err {
        background: var(--err);
    }

    .panel-body {
        flex: 1;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
    }

    .vec-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .vec-label {
        font-size: 10.5px;
        color: var(--text-muted);
    }

    .vec-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 5px;
    }

    .kv-grid {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 4px 10px;
        align-items: center;
        padding: 8px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        font-size: 11px;
    }

    .kv-grid span {
        color: var(--text-muted);
    }

    .kv-grid strong {
        color: var(--text);
        font-weight: 500;
        text-align: right;
        min-width: 0;
    }

    .scroll-val {
        display: block;
        overflow-x: auto;
        overflow-y: hidden;
        white-space: nowrap;
        scrollbar-width: none;
    }

    .scroll-val::-webkit-scrollbar {
        display: none;
    }

    .btn-row-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
    }

    .link-btn {
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-size: 11px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        padding: 2px 4px;
        border-radius: 3px;
    }

    .link-btn:hover:not(:disabled) {
        color: var(--text);
        background: var(--bg-hover);
    }

    .link-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
    }

    .check-row {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 11px;
        color: var(--text-muted);
        cursor: pointer;
        accent-color: var(--accent);
    }

    .muted-note {
        margin: 0;
        font-size: 11px;
        color: var(--text-dim);
        line-height: 1.45;
    }

    .peer-tag {
        font-size: 10px;
        color: var(--text-dim);
    }

    .relay-status-line {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 8px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        font-size: 11px;
        color: var(--text-muted);
    }

    .player-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .player-row {
        width: 100%;
        text-align: left;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        padding: 7px 8px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        cursor: pointer;
        transition: border-color 0.12s ease, background 0.12s ease;
    }

    .player-row:hover:not(:disabled) {
        background: var(--bg-elevated);
        border-color: var(--border-strong);
    }

    .player-row.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.55);
    }

    .player-row.is-offline {
        opacity: 0.5;
        cursor: default;
    }

    .player-main {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .player-name {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .player-uuid {
        font-size: 10px;
        color: var(--text-dim);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .player-state {
        font-size: 10px;
        color: var(--text-dim);
    }

    .player-state.is-online {
        color: var(--ok);
    }

    .flex-grow {
        flex: 1;
        border-bottom: none;
    }

    .sr-file {
        display: none;
    }
</style>

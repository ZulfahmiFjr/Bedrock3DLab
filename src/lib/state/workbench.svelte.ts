import type {
    BedrockGeometry,
    BedrockGeometryDocument,
    BoneTransformValues,
    BoneTreeNode,
} from "../types/bedrock";
import type {
    ActiveRelaySkinContext,
    RelayConnectionState,
    RelayPlayer,
    RelaySkinPayloadData,
} from "../types/relay";
import type {
    AxisProjection,
    AxisSnapTarget,
    CameraProjection,
    ModelStats,
    RightTab,
    ShadingMode,
    ToastItem,
    TransformSpace,
    TransformTool,
} from "../types/workbench";
import {
    buildEditedGeometryData,
    downloadJsonFile,
    makeSafeFileName,
} from "../bedrock/exporter";
import {
    buildBoneTree,
    computeModelStats,
    findGeometryIndexForSkinResponse,
    getGeometryIdentifier,
    normalizeBedrockGeometryJson,
} from "../bedrock/parser";
import {
    DEFAULT_PLAYER_GEOMETRY_URL,
    getRequestedSampleModel,
    SAMPLE_MODELS,
    type SampleModelDefinition,
} from "../bedrock/samples";
import {
    skinDataBase64ToPngDataUrl,
    textureDataUrlToRawSkinBase64,
} from "../bedrock/skin";
import type { TransformSnapshot } from "../engine/undo";
import type { ViewportEngine } from "../engine/viewport";
import {
    getDefaultRelayUrl,
    getRelayPlayerKey,
    isSameRelayPlayer,
    RelayClient,
} from "../relay/client";

class WorkbenchStore {
    // state dokumen & model aktif
    public modelData = $state<BedrockGeometryDocument | null>(null);
    public textureDataUrl = $state<string | null>(null);
    public loadedJsonName = $state("model.json");
    public loadedTextureName = $state("texture.png");
    public activeGeometryIndex = $state<number | null>(null);
    public activeGeometryIdentifier = $state("geometry");
    public boneTree = $state<BoneTreeNode[]>([]);
    public hiddenBones = $state<Record<string, boolean>>({});
    public selectedBoneName = $state<string | null>(null);
    public selectedBoneTransform = $state<BoneTransformValues | null>(null);
    public modelStats = $state<ModelStats | null>(null);
    public bakeScaleOnExport = $state(true);
    public isLoadingModel = $state(false);

    // state viewport & alat transformasi
    public tool = $state<TransformTool>("translate");
    public space = $state<TransformSpace>("local");
    public shadingMode = $state<ShadingMode>("minecraft");
    public projection = $state<CameraProjection>("perspective");
    public snapEnabled = $state(true);
    public gridVisible = $state(true);
    public undoCount = $state(0);
    public redoCount = $state(0);
    public axisProjections = $state<AxisProjection[]>([]);

    // state layout docked workbench
    public leftPanelOpen = $state(true);
    public rightPanelOpen = $state(true);
    public leftWidth = $state(244);
    public rightWidth = $state(284);
    public rightTab = $state<RightTab>("inspector");
    public commandPaletteOpen = $state(false);
    public outlinerQuery = $state("");
    public toasts = $state<ToastItem[]>([]);

    // state Live Skin Relay
    public relayUrl = $state(getDefaultRelayUrl());
    public relayServerId = $state("");
    public relayPairCode = $state("");
    public relayState = $state<RelayConnectionState>("disconnected");
    public relayStatus = $state("terputus");
    public relayPluginOnline = $state(false);
    public relayPeersCount = $state(1);
    public relayPlayers = $state<RelayPlayer[]>([]);
    public selectedRelayPlayerKey = $state("");
    public activeRelaySkin = $state<ActiveRelaySkinContext | null>(null);
    public relayLiveSyncEnabled = $state(true);

    // state turunan (fine-grained Svelte 5 derived)
    public geometries = $derived<BedrockGeometry[]>(
        this.modelData?.["minecraft:geometry"] ?? []
    );
    public canRelayControl = $derived(
        this.relayState === "connected" && this.relayPluginOnline
    );
    public canRelayApply = $derived(
        this.canRelayControl &&
            Boolean(this.activeRelaySkin) &&
            Boolean(this.modelData) &&
            Boolean(this.textureDataUrl)
    );
    public canRelayRevert = $derived(
        this.canRelayControl && Boolean(this.activeRelaySkin)
    );

    private engine: ViewportEngine | null = null;
    private relayClient: RelayClient;
    private toastSeq = 0;
    private isApplyingRemoteSync = false;
    private relayTextureDirty = false;
    private pendingFullSkinSync = false;
    private pendingBoneSyncNames = new Set<string>();
    private liveBoneTimer: ReturnType<typeof setTimeout> | null = null;
    private liveSkinTimer: ReturnType<typeof setTimeout> | null = null;
    private lastBoneSyncSentAt = 0;
    private lastSkinApplySentAt = 0;
    private liveSyncSeq = 0;
    private initializedFromUrl = false;

    constructor() {
        this.relayClient = new RelayClient({
            onConnectionState: (state, status) => {
                this.relayState = state;
                this.relayStatus = status;
                if (state === "disconnected") {
                    this.clearLiveTimers();
                }
            },
            onPluginOnline: (online) => {
                this.relayPluginOnline = online;
            },
            onPeersCount: (count) => {
                this.relayPeersCount = Math.max(1, Math.round(count));
            },
            onPlayersList: (players) => {
                this.relayPlayers = players;
            },
            onPlayerJoin: (player) => {
                this.upsertRelayPlayer(player);
                this.relayStatus = `player masuk: ${player.name}`;
            },
            onPlayerQuit: (player) => {
                this.markRelayPlayerOffline(player);
                this.relayStatus = `player keluar: ${player.name}`;
            },
            onSkinResponse: (data) => {
                void this.handleSkinResponse(data);
            },
            onRemoteLiveBones: (data) => {
                this.handleRemoteLiveBones(data);
            },
            onRemoteSkinApply: (data) => {
                void this.handleRemoteSkinApply(data);
            },
            onSkinApplyResult: (data) => {
                const name = data.playerName || "player";
                if (data.success) {
                    this.relayStatus = data.live ? `live synced: ${name}` : `skin diterapkan ke ${name}`;
                    if (!data.live) this.pushToast("success", `Skin berhasil diterapkan ke ${name}`);
                } else {
                    const err = data.error || "gagal";
                    this.relayStatus = data.live ? `live sync gagal: ${err}` : `apply gagal: ${err}`;
                    if (!data.live) this.pushToast("error", `Apply skin gagal: ${err}`);
                }
            },
            onSkinRevertResult: (data) => {
                const name = data.playerName || "player";
                if (data.success) {
                    this.relayStatus = `skin ${name} dikembalikan`;
                    this.pushToast("success", `Skin ${name} berhasil di-revert`);
                } else {
                    const err = data.error || "gagal";
                    this.relayStatus = `revert gagal: ${err}`;
                    this.pushToast("error", `Revert gagal: ${err}`);
                }
            },
            onSkinChangedEvent: (data) => {
                const changedName = data.playerName || "";
                this.relayStatus = changedName ? `skin berubah: ${changedName}` : "skin berubah";
                if (
                    this.activeRelaySkin &&
                    isSameRelayPlayer(this.activeRelaySkin, {
                        name: changedName,
                        uuid: data.playerUuid || "",
                    })
                ) {
                    this.requestRelayPlayerSkin({
                        name: changedName,
                        uuid: data.playerUuid || "",
                        online: true,
                    });
                }
            },
            onStatusMessage: (status) => {
                this.relayStatus = status;
            },
        });
    }

    public pushToast(kind: ToastItem["kind"], message: string): void {
        this.toastSeq += 1;
        const id = this.toastSeq;
        this.toasts = [...this.toasts.slice(-3), { id, kind, message }];
        setTimeout(() => {
            this.dismissToast(id);
        }, 3800);
    }

    public dismissToast(id: number): void {
        this.toasts = this.toasts.filter((t) => t.id !== id);
    }

    public attachViewport(engine: ViewportEngine): void {
        this.engine = engine;
        this.engine.setTool(this.tool);
        this.engine.setSpace(this.space);
        this.engine.setShadingMode(this.shadingMode);
        this.engine.setProjection(this.projection);
        this.engine.setSnapEnabled(this.snapEnabled);
        this.engine.setGridVisible(this.gridVisible);
        if (!this.initializedFromUrl) {
            this.initializedFromUrl = true;
            void this.bootstrapFromUrl();
        }
    }

    public detachViewport(): void {
        this.clearLiveTimers();
        this.engine = null;
    }

    private async bootstrapFromUrl(): Promise<void> {
        const params = new URLSearchParams(window.location.search);
        const serverParam = (params.get("server") || params.get("serverId") || "").trim();
        const codeParam = (params.get("code") || params.get("pairCode") || "").trim();
        const relayParam = (params.get("relay") || params.get("relayUrl") || "").trim();
        if (relayParam) this.relayUrl = relayParam;
        if (serverParam) this.relayServerId = serverParam;
        if (codeParam) this.relayPairCode = codeParam;

        const requestedSample = getRequestedSampleModel();
        if (serverParam || codeParam) {
            this.rightTab = "relay";
            this.rightPanelOpen = true;
            if (serverParam && codeParam) {
                this.connectRelay();
            }
            if (requestedSample) {
                await this.loadSample(requestedSample);
            }
            return;
        }
        // muat sample player default biar viewport langsung hidup pas pertama dibuka
        await this.loadSample(requestedSample || "player", true);
    }

    public handleViewportSelectBone(boneName: string | null): void {
        this.selectedBoneName = boneName;
        this.refreshSelectedBoneValues();
    }

    public handleViewportTransformChange(boneName: string, immediate: boolean): void {
        if (boneName === this.selectedBoneName) {
            this.refreshSelectedBoneValues();
        }
        this.scheduleLiveSync({ changedBoneName: boneName, immediate });
    }

    public handleViewportHistoryChange(undoCount: number, redoCount: number): void {
        this.undoCount = undoCount;
        this.redoCount = redoCount;
    }

    public handleCameraProjections(axes: AxisProjection[]): void {
        this.axisProjections = axes;
    }

    public refreshSelectedBoneValues(): void {
        if (!this.engine || !this.selectedBoneName) {
            this.selectedBoneTransform = null;
            return;
        }
        this.selectedBoneTransform = this.engine.getBoneTransformValues(this.selectedBoneName);
    }

    public async loadSample(key: SampleModelDefinition["key"], silent = false): Promise<void> {
        const sample = SAMPLE_MODELS[key];
        if (!sample) return;
        this.isLoadingModel = true;
        try {
            const res = await fetch(sample.json);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const parsed = await res.json();
            const normalized = normalizeBedrockGeometryJson(parsed);
            if (!normalized) throw new Error("Format geometry sample tidak valid");
            this.activeRelaySkin = null;
            this.selectedRelayPlayerKey = "";
            this.modelData = normalized;
            this.textureDataUrl = sample.texture;
            this.loadedJsonName = `${key}.json`;
            this.loadedTextureName = `${key}.png`;
            await this.renderGeometryIndex(0, { preserveCamera: false });
            if (!silent) {
                this.pushToast("info", `Model ${sample.displayName} dimuat`);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "gagal memuat sample";
            this.pushToast("error", `Gagal memuat ${sample.displayName}: ${msg}`);
        } finally {
            this.isLoadingModel = false;
        }
    }

    public async loadLocalJsonFile(file: File): Promise<void> {
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const normalized = normalizeBedrockGeometryJson(parsed);
            if (!normalized) {
                this.pushToast("error", "File JSON tidak memiliki data geometry Bedrock yang valid");
                return;
            }
            this.modelData = normalized;
            this.loadedJsonName = file.name;
            if (this.textureDataUrl) {
                await this.renderGeometryIndex(0, {
                    preserveCamera: Boolean(this.activeRelaySkin),
                });
                this.relayTextureDirty = true;
                if (this.canLiveSyncToRelay()) {
                    this.scheduleLiveSync({ immediate: true, fullSync: true });
                }
                this.pushToast("success", `Geometry ${file.name} dimuat`);
            } else {
                this.activeGeometryIndex = 0;
                this.activeGeometryIdentifier = getGeometryIdentifier(
                    normalized["minecraft:geometry"][0],
                    0
                );
                this.pushToast("info", `JSON siap (${file.name}), pilih tekstur PNG untuk render`);
            }
        } catch {
            this.pushToast("error", `File ${file.name} bukan JSON yang valid`);
        }
    }

    public async loadLocalTextureFile(file: File): Promise<void> {
        try {
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result || ""));
                reader.onerror = () => reject(new Error("gagal membaca file PNG"));
                reader.readAsDataURL(file);
            });
            this.textureDataUrl = dataUrl;
            this.loadedTextureName = file.name;
            this.relayTextureDirty = true;
            const idx = this.activeGeometryIndex ?? 0;
            if (this.modelData && this.modelData["minecraft:geometry"][idx]) {
                const savedBones = this.engine?.serializeAllBoneTransforms() ?? [];
                await this.renderGeometryIndex(idx, {
                    preserveCamera: true,
                    preserveSelection: true,
                    preserveUndo: true,
                });
                if (savedBones.length > 0 && this.engine) {
                    this.engine.applyBoneTransforms(savedBones, false);
                    this.refreshSelectedBoneValues();
                }
                if (this.canLiveSyncToRelay()) {
                    this.scheduleLiveSync({ immediate: true, fullSync: true });
                }
                this.pushToast("success", `Tekstur ${file.name} diperbarui`);
            } else {
                this.pushToast("info", `Tekstur ${file.name} siap, pilih file JSON geometry`);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "gagal memuat tekstur";
            this.pushToast("error", msg);
        }
    }

    public async handleDroppedFiles(fileList: FileList | File[]): Promise<void> {
        const files = Array.from(fileList);
        const jsonFile = files.find((f) => f.name.toLowerCase().endsWith(".json"));
        const pngFile = files.find((f) => f.name.toLowerCase().endsWith(".png"));
        if (!jsonFile && !pngFile) {
            this.pushToast("warning", "Drop file .json geometry atau .png tekstur");
            return;
        }
        if (pngFile) await this.loadLocalTextureFile(pngFile);
        if (jsonFile) await this.loadLocalJsonFile(jsonFile);
    }

    public async selectGeometry(index: number): Promise<void> {
        if (!this.modelData || !this.textureDataUrl) return;
        if (!this.modelData["minecraft:geometry"][index]) return;
        await this.renderGeometryIndex(index, {
            preserveCamera: Boolean(this.activeRelaySkin),
        });
        this.relayTextureDirty = true;
        if (this.canLiveSyncToRelay()) {
            this.scheduleLiveSync({ immediate: true, fullSync: true });
        }
    }

    private async renderGeometryIndex(
        index: number,
        options: {
            preserveCamera?: boolean;
            preserveSelection?: boolean;
            preserveUndo?: boolean;
        } = {}
    ): Promise<void> {
        if (!this.engine || !this.modelData || !this.textureDataUrl) return;
        const geo = this.modelData["minecraft:geometry"][index];
        if (!geo) return;
        this.activeGeometryIndex = index;
        this.activeGeometryIdentifier = getGeometryIdentifier(geo, index);
        this.boneTree = buildBoneTree(geo.bones || []);
        this.hiddenBones = {};
        this.modelStats = computeModelStats(geo, this.modelData.format_version || "1.12.0");
        await this.engine.loadModel(geo, this.textureDataUrl, options);
        this.refreshSelectedBoneValues();
    }

    public selectBone(boneName: string | null): void {
        this.engine?.selectBone(boneName);
    }

    public toggleBoneVisibility(boneName: string): void {
        const nextHidden = !this.hiddenBones[boneName];
        this.hiddenBones = { ...this.hiddenBones, [boneName]: nextHidden };
        this.engine?.setBoneVisible(boneName, !nextHidden);
    }

    public beginNumericEdit(): TransformSnapshot | null {
        if (!this.engine || !this.selectedBoneName) return null;
        return this.engine.beginNumericEdit(this.selectedBoneName);
    }

    public updateBoneNumeric(
        prop: "position" | "rotationDeg" | "scale",
        axis: 0 | 1 | 2,
        value: number,
        before?: TransformSnapshot | null
    ): void {
        if (!this.engine || !this.selectedBoneName) return;
        this.engine.setBoneNumericProperty(this.selectedBoneName, prop, axis, value, before);
        this.refreshSelectedBoneValues();
    }

    public commitNumericEdit(before: TransformSnapshot | null): void {
        if (!this.engine || !this.selectedBoneName) return;
        this.engine.commitNumericEdit(this.selectedBoneName, before);
        this.refreshSelectedBoneValues();
    }

    public resetSelectedBone(): void {
        if (!this.engine || !this.selectedBoneName) return;
        this.engine.resetBoneTransform(this.selectedBoneName);
        this.refreshSelectedBoneValues();
        this.pushToast("info", `Transform bone ${this.selectedBoneName} di-reset`);
    }

    public setTool(next: TransformTool): void {
        this.tool = next;
        this.engine?.setTool(next);
    }

    public toggleSpace(): void {
        this.space = this.space === "local" ? "world" : "local";
        this.engine?.setSpace(this.space);
    }

    public setShadingMode(mode: ShadingMode): void {
        this.shadingMode = mode;
        this.engine?.setShadingMode(mode);
    }

    public toggleProjection(): void {
        this.projection = this.projection === "perspective" ? "orthographic" : "perspective";
        this.engine?.setProjection(this.projection);
    }

    public toggleSnap(): void {
        this.snapEnabled = !this.snapEnabled;
        this.engine?.setSnapEnabled(this.snapEnabled);
    }

    public toggleGrid(): void {
        this.gridVisible = !this.gridVisible;
        this.engine?.setGridVisible(this.gridVisible);
    }

    public snapCamera(target: AxisSnapTarget): void {
        this.engine?.snapCamera(target);
    }

    public orbitGizmo(dx: number, dy: number): void {
        this.engine?.orbitByDelta(dx, dy);
    }

    public frameModel(): void {
        this.engine?.frameModel();
    }

    public undo(): void {
        const bone = this.engine?.undo();
        if (bone) {
            this.refreshSelectedBoneValues();
        }
    }

    public redo(): void {
        const bone = this.engine?.redo();
        if (bone) {
            this.refreshSelectedBoneValues();
        }
    }

    public exportJson(): void {
        if (!this.engine) return;
        const built = buildEditedGeometryData(
            this.modelData,
            this.activeGeometryIndex,
            this.activeGeometryIdentifier,
            this.engine.getBoneMap(),
            { bakeScale: this.bakeScaleOnExport }
        );
        if (built.error || !built.exportedData) {
            this.pushToast("error", built.error || "Gagal export JSON");
            return;
        }
        const baseName = makeSafeFileName(this.loadedJsonName);
        const geoName = makeSafeFileName(built.activeGeometryIdentifier || "geometry");
        downloadJsonFile(built.exportedData, `${baseName}_${geoName}_edited.json`);
        if (built.hasUnsupportedScale) {
            this.pushToast("warning", "JSON diexport, aktifkan Bake Scale untuk menyimpan perubahan skala");
        } else {
            this.pushToast("success", `Export selesai (${baseName}_${geoName}_edited.json)`);
        }
    }

    public takeScreenshot(): void {
        if (!this.engine) return;
        const safeName = makeSafeFileName(this.activeGeometryIdentifier || "model");
        const ok = this.engine.takeScreenshot(`${safeName}_render.png`);
        if (ok) {
            this.pushToast("success", "Screenshot transparan tersimpan");
        } else {
            this.pushToast("warning", "Model tidak terlihat di viewport untuk discreenshot");
        }
    }

    // bagian live skin relay 2 arah

    public connectRelay(): void {
        this.activeRelaySkin = null;
        this.relayPlayers = [];
        this.selectedRelayPlayerKey = "";
        this.relayClient.connect(this.relayUrl, this.relayServerId, this.relayPairCode);
    }

    public disconnectRelay(): void {
        this.clearLiveTimers();
        this.relayClient.disconnect();
    }

    public refreshRelayPlayers(): void {
        if (!this.canRelayControl) return;
        if (this.relayClient.send("server.players.request", {})) {
            this.relayStatus = "memuat daftar player...";
        }
    }

    public requestRelayPlayerSkin(player: RelayPlayer): void {
        if (!player.online || !this.canRelayControl) return;
        this.selectedRelayPlayerKey = getRelayPlayerKey(player);
        if (
            this.relayClient.send("player.skin.request", {
                playerName: player.name,
                playerUuid: player.uuid,
            })
        ) {
            this.relayStatus = `memuat skin ${player.name}...`;
        }
    }

    public toggleRelayLiveSync(enabled: boolean): void {
        this.relayLiveSyncEnabled = enabled;
        if (!enabled) {
            this.clearLiveTimers();
            this.relayStatus = "live sync dijeda";
        } else {
            this.relayStatus = "live sync aktif";
        }
    }

    public revertRelaySkin(): void {
        if (!this.activeRelaySkin) return;
        if (
            this.relayClient.send("player.skin.revert", {
                playerName: this.activeRelaySkin.playerName,
                playerUuid: this.activeRelaySkin.playerUuid,
            })
        ) {
            this.relayStatus = `mengembalikan skin ${this.activeRelaySkin.playerName}...`;
        }
    }

    public async applyRelaySkin(options: {
        live?: boolean;
        includeSkinData?: boolean;
        fullSync?: boolean;
    } = {}): Promise<void> {
        const live = Boolean(options.live);
        const includeSkinData = options.includeSkinData !== false;
        const fullSync = options.fullSync !== false;
        if (!this.activeRelaySkin || !this.engine) return;
        const built = buildEditedGeometryData(
            this.modelData,
            this.activeGeometryIndex,
            this.activeGeometryIdentifier,
            this.engine.getBoneMap(),
            { bakeScale: this.bakeScaleOnExport }
        );
        if (built.error || !built.exportedData) {
            if (!live) this.pushToast("error", built.error || "Gagal menyiapkan geometry");
            return;
        }
        try {
            const targetName = this.activeRelaySkin.playerName || "player";
            this.relayStatus = live ? `live sync ${targetName}...` : `mengirim skin ke ${targetName}...`;
            let rawSkinBase64 = "";
            if (includeSkinData && this.textureDataUrl) {
                if (
                    this.textureDataUrl === this.activeRelaySkin.decodedDataUrl &&
                    this.activeRelaySkin.skinData
                ) {
                    rawSkinBase64 = this.activeRelaySkin.skinData;
                } else {
                    rawSkinBase64 = await textureDataUrlToRawSkinBase64(this.textureDataUrl);
                }
            }
            const cleanBaseId = (this.activeRelaySkin.skinId || "bedrock3dlab")
                .replace(/_b3d_[0-9a-z]+_[0-9a-z]+$/i, "")
                .replace(/_b3d_[0-9a-z]+$/i, "")
                .replace(/_b3d$/i, "");
            this.liveSyncSeq += 1;
            const editedSkinId = `${cleanBaseId}_b3d_${Date.now().toString(36)}_${this.liveSyncSeq}`;
            const activeGeo =
                this.activeGeometryIndex !== null
                    ? built.exportedData["minecraft:geometry"][this.activeGeometryIndex]
                    : null;
            const payloadGeo = activeGeo
                ? {
                      format_version: built.exportedData.format_version || "1.12.0",
                      "minecraft:geometry": [activeGeo],
                  }
                : built.exportedData;
            const geometryJsonStr = JSON.stringify(payloadGeo);
            const targetGeometryName =
                built.activeGeometryIdentifier ||
                this.activeRelaySkin.geometryName ||
                "geometry.humanoid.custom";

            const ok = this.relayClient.send("player.skin.apply", {
                playerName: this.activeRelaySkin.playerName,
                playerUuid: this.activeRelaySkin.playerUuid,
                skinId: editedSkinId,
                skinData: rawSkinBase64,
                capeData: this.activeRelaySkin.capeData,
                geometryName: targetGeometryName,
                geometryData: geometryJsonStr,
                bones: this.engine.serializeAllBoneTransforms(),
                live,
                reuseCurrentSkinData: !includeSkinData,
                fullSync,
            });
            if (!ok) return;
            this.activeRelaySkin = {
                ...this.activeRelaySkin,
                skinId: editedSkinId,
                geometryName: targetGeometryName,
                geometryData: geometryJsonStr,
                skinData: includeSkinData && rawSkinBase64 ? rawSkinBase64 : this.activeRelaySkin.skinData,
                decodedDataUrl:
                    includeSkinData && this.textureDataUrl
                        ? this.textureDataUrl
                        : this.activeRelaySkin.decodedDataUrl,
            };
            if (includeSkinData && rawSkinBase64) {
                this.relayTextureDirty = false;
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "apply gagal";
            this.relayStatus = `error: ${msg}`;
            if (!live) this.pushToast("error", msg);
        }
    }

    private canLiveSyncToRelay(): boolean {
        return Boolean(
            this.relayLiveSyncEnabled &&
                !this.isApplyingRemoteSync &&
                this.relayClient.isOpen &&
                this.relayClient.isPluginOnline &&
                this.activeRelaySkin &&
                this.modelData &&
                this.textureDataUrl &&
                this.activeGeometryIndex !== null
        );
    }

    private clearLiveTimers(): void {
        if (this.liveBoneTimer) {
            clearTimeout(this.liveBoneTimer);
            this.liveBoneTimer = null;
        }
        if (this.liveSkinTimer) {
            clearTimeout(this.liveSkinTimer);
            this.liveSkinTimer = null;
        }
        this.pendingBoneSyncNames.clear();
        this.pendingFullSkinSync = false;
    }

    private scheduleLiveSync(options: {
        changedBoneName?: string | null;
        immediate?: boolean;
        fullSync?: boolean;
    }): void {
        if (!this.canLiveSyncToRelay() || !this.engine) return;
        if (options.changedBoneName) {
            this.pendingBoneSyncNames.add(options.changedBoneName);
        } else {
            for (const name of this.engine.getBoneMap().keys()) {
                this.pendingBoneSyncNames.add(name);
            }
        }
        if (options.fullSync) this.pendingFullSkinSync = true;
        if (options.immediate) {
            this.flushLiveBoneSync();
        } else if (!this.liveBoneTimer) {
            const waitMs = Math.max(0, 50 - (Date.now() - this.lastBoneSyncSentAt));
            this.liveBoneTimer = setTimeout(() => this.flushLiveBoneSync(), waitMs);
        }
        if (options.immediate || options.fullSync) {
            this.flushLiveSkinApply();
        } else if (!this.liveSkinTimer) {
            const waitMs = Math.max(0, 180 - (Date.now() - this.lastSkinApplySentAt));
            this.liveSkinTimer = setTimeout(() => this.flushLiveSkinApply(), waitMs);
        }
    }

    private flushLiveBoneSync(): void {
        if (this.liveBoneTimer) {
            clearTimeout(this.liveBoneTimer);
            this.liveBoneTimer = null;
        }
        if (!this.canLiveSyncToRelay() || !this.engine || !this.activeRelaySkin) {
            this.pendingBoneSyncNames.clear();
            return;
        }
        const names =
            this.pendingBoneSyncNames.size > 0
                ? [...this.pendingBoneSyncNames]
                : [...this.engine.getBoneMap().keys()];
        this.pendingBoneSyncNames.clear();
        const bones = names
            .map((name) => this.engine!.serializeBoneTransform(name))
            .filter((b): b is NonNullable<typeof b> => b !== null);
        if (bones.length === 0) return;
        this.lastBoneSyncSentAt = Date.now();
        this.relayClient.sendLiveBones(
            this.activeRelaySkin.playerName,
            this.activeRelaySkin.playerUuid,
            this.activeGeometryIdentifier || this.activeRelaySkin.geometryName,
            bones
        );
    }

    private flushLiveSkinApply(): void {
        if (this.liveSkinTimer) {
            clearTimeout(this.liveSkinTimer);
            this.liveSkinTimer = null;
        }
        if (!this.canLiveSyncToRelay()) {
            this.pendingFullSkinSync = false;
            return;
        }
        this.lastSkinApplySentAt = Date.now();
        const wantFull = Boolean(this.relayTextureDirty || this.pendingFullSkinSync);
        this.pendingFullSkinSync = false;
        void this.applyRelaySkin({
            live: true,
            includeSkinData: wantFull,
            fullSync: wantFull,
        });
    }

    private async loadGeometryForSkinPayload(
        data: RelaySkinPayloadData
    ): Promise<{ doc: BedrockGeometryDocument; usedFallback: boolean }> {
        const rawGeo = data.geometryData;
        if (typeof rawGeo === "string" && rawGeo.trim() !== "") {
            try {
                const parsed = JSON.parse(rawGeo);
                const normalized = normalizeBedrockGeometryJson(parsed);
                if (normalized) {
                    return { doc: normalized, usedFallback: false };
                }
            } catch {
                // fallback ke player default kalo geometryData rusak
            }
        }
        const res = await fetch(DEFAULT_PLAYER_GEOMETRY_URL);
        if (!res.ok) throw new Error(`Gagal memuat player geometry default: HTTP ${res.status}`);
        const json = await res.json();
        const normalized = normalizeBedrockGeometryJson(json);
        if (!normalized) throw new Error("Default player geometry tidak valid");
        return { doc: normalized, usedFallback: true };
    }

    private async handleSkinResponse(
        data: RelaySkinPayloadData,
        remoteSync = false
    ): Promise<void> {
        if (data.syncMode === "revert") {
            if (!this.activeRelaySkin || !isSameRelayPlayer(this.activeRelaySkin, data)) return;
            remoteSync = true;
        }
        this.isApplyingRemoteSync = true;
        try {
            if (!data.skinData) throw new Error("player skin response tidak memiliki skinData");
            if (!remoteSync) this.relayStatus = "mendekode skin PMMP...";
            const decoded = skinDataBase64ToPngDataUrl(data.skinData);
            const { doc, usedFallback } = await this.loadGeometryForSkinPayload(data);
            const geometries = doc["minecraft:geometry"];
            const geoIndex = findGeometryIndexForSkinResponse(
                geometries,
                data.geometryName,
                data.skinId
            );
            const geoId = getGeometryIdentifier(geometries[geoIndex], geoIndex);
            const geoLabel = usedFallback ? `${geoId} (default)` : geoId;

            this.modelData = doc;
            this.textureDataUrl = decoded.dataUrl;
            this.loadedJsonName = data.geometryName ? `${data.geometryName}.json` : "pmmp_player.json";
            this.loadedTextureName = data.playerName ? `${data.playerName}_skin.png` : "pmmp_skin.png";
            await this.renderGeometryIndex(geoIndex, {
                preserveCamera: remoteSync,
                preserveSelection: remoteSync,
            });
            if (Array.isArray(data.bones) && data.bones.length > 0 && this.engine) {
                this.engine.applyBoneTransforms(data.bones, true);
                this.refreshSelectedBoneValues();
            }
            this.relayTextureDirty = false;
            this.pendingFullSkinSync = false;
            this.activeRelaySkin = {
                playerName: data.playerName || "",
                playerUuid: data.playerUuid || "",
                skinId: data.skinId || "",
                skinData: data.skinData || "",
                capeData: data.capeData || "",
                geometryName: geoId,
                geometryData: data.geometryData || "",
                decodedDataUrl: decoded.dataUrl,
                textureWidth: decoded.width,
                textureHeight: decoded.height,
                geometryLabel: geoLabel,
            };
            this.selectedRelayPlayerKey = getRelayPlayerKey({
                name: data.playerName,
                uuid: data.playerUuid,
            });
            this.relayStatus = remoteSync
                ? `live synced: ${data.playerName || "player"}`
                : `skin dimuat: ${data.playerName || "player"}`;
        } catch (err) {
            const msg = err instanceof Error ? err.message : "gagal render skin PMMP";
            this.relayStatus = `error: ${msg}`;
            this.pushToast("error", msg);
        } finally {
            this.isApplyingRemoteSync = false;
        }
    }

    private handleRemoteLiveBones(data: RelaySkinPayloadData): void {
        if (!this.activeRelaySkin || !isSameRelayPlayer(this.activeRelaySkin, data)) return;
        if (!Array.isArray(data.bones) || !this.engine) return;
        this.isApplyingRemoteSync = true;
        try {
            this.engine.applyBoneTransforms(data.bones, true);
            this.refreshSelectedBoneValues();
            this.relayStatus = `live synced (${data.playerName || this.activeRelaySkin.playerName})`;
        } finally {
            this.isApplyingRemoteSync = false;
        }
    }

    private async handleRemoteSkinApply(data: RelaySkinPayloadData): Promise<void> {
        if (!this.activeRelaySkin || !isSameRelayPlayer(this.activeRelaySkin, data)) return;
        const incomingSkin = typeof data.skinData === "string" ? data.skinData.trim() : "";
        const incomingGeo = String(data.geometryName || "").trim();
        const needsReload = Boolean(
            data.fullSync ||
                incomingSkin !== "" ||
                (incomingGeo !== "" && incomingGeo !== this.activeGeometryIdentifier)
        );
        if (needsReload) {
            await this.handleSkinResponse(
                {
                    playerName: data.playerName || this.activeRelaySkin.playerName,
                    playerUuid: data.playerUuid || this.activeRelaySkin.playerUuid,
                    skinId: data.skinId || this.activeRelaySkin.skinId,
                    skinData: incomingSkin !== "" ? data.skinData : this.activeRelaySkin.skinData,
                    capeData: data.capeData !== undefined ? data.capeData : this.activeRelaySkin.capeData,
                    geometryName: incomingGeo || this.activeRelaySkin.geometryName,
                    geometryData:
                        typeof data.geometryData === "string"
                            ? data.geometryData
                            : this.activeRelaySkin.geometryData,
                    bones: Array.isArray(data.bones) ? data.bones : [],
                },
                true
            );
            return;
        }
        if (Array.isArray(data.bones) && this.engine) {
            this.isApplyingRemoteSync = true;
            try {
                this.engine.applyBoneTransforms(data.bones, true);
                this.refreshSelectedBoneValues();
            } finally {
                this.isApplyingRemoteSync = false;
            }
        }
        if (data.skinId) {
            this.activeRelaySkin = {
                ...this.activeRelaySkin,
                skinId: data.skinId,
                geometryData:
                    typeof data.geometryData === "string"
                        ? data.geometryData
                        : this.activeRelaySkin.geometryData,
            };
        }
        this.relayStatus = `live synced (${data.playerName || this.activeRelaySkin.playerName})`;
    }

    private upsertRelayPlayer(player: RelayPlayer): void {
        const idx = this.relayPlayers.findIndex((p) => isSameRelayPlayer(p, player));
        if (idx >= 0) {
            const copy = [...this.relayPlayers];
            copy[idx] = { ...copy[idx], ...player, online: true };
            this.relayPlayers = copy;
        } else {
            this.relayPlayers = [...this.relayPlayers, { ...player, online: true }];
        }
    }

    private markRelayPlayerOffline(player: RelayPlayer): void {
        const idx = this.relayPlayers.findIndex((p) => isSameRelayPlayer(p, player));
        if (idx >= 0) {
            const copy = [...this.relayPlayers];
            copy[idx] = { ...copy[idx], ...player, online: false };
            this.relayPlayers = copy;
        } else {
            this.relayPlayers = [...this.relayPlayers, { ...player, online: false }];
        }
    }
}

export const workbench = new WorkbenchStore();

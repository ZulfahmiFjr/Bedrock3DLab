import type {
    AnimChannel,
    AnimInterpolation,
    AnimKeyframe,
    AnimLoopMode,
    BedrockAnimationClip,
    SelectedKeyframeRef,
} from "../types/animation";
import type {
    BedrockBone,
    BedrockGeometry,
    BedrockGeometryDocument,
    BoneTransformValues,
    BoneTreeNode,
    CubeTransformValues,
    FaceDirection,
    SelectionTarget,
    Vec3,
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
    PaintTool,
    PickMode,
    RightTab,
    ShadingMode,
    ToastItem,
    TransformSpace,
    TransformTool,
    UvCanvasMode,
} from "../types/workbench";
import {
    MINECRAFT_PALETTE,
    type PaintDabOptions,
    TexturePainter,
} from "../paint/canvas";
import {
    type BoxUvBounds,
    computeAllGeometryUvRects,
    computeBoxUvBounds,
    computeCubeUvRects,
    type UvFaceRect,
} from "../paint/uvLayout";
import {
    createBlankAnimationClip,
    createEmptyBoneTrack,
    createPresetAnimation,
    exportBedrockAnimationJson,
    generateAnimUid,
    isBedrockAnimationDocument,
    parseBedrockAnimationJson,
} from "../animation/codec";
import {
    evaluateAnimationAtTime,
    getDefaultChannelValue,
    sortKeyframes,
} from "../animation/evaluator";
import {
    convertBbmodelToBedrockDocument,
    isBbmodelDocument,
} from "../bedrock/bbmodel";
import {
    buildEditedGeometryData,
    cleanNumber,
    deepClone,
    downloadJsonFile,
    makeSafeFileName,
} from "../bedrock/exporter";
import {
    addBoneToGeometry,
    addCubeToGeometry,
    centerCubePivot,
    convertCubeUvMode,
    deleteBoneSubtree,
    deleteCubeFromGeometry,
    duplicateBoneSubtree,
    duplicateCubeInGeometry,
    ensurePerFaceEntry,
    findBone,
    findCube,
    flipBoneAcrossX,
    flipCubeAcrossX,
    moveCubeToBone,
    renameBoneInGeometry,
    reparentBoneInGeometry,
} from "../bedrock/modeling";
import {
    buildBoneTree,
    computeModelStats,
    createBlankBedrockProject,
    ensureCubeIds,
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
import { getCubeAnchorPivotBedrock } from "../engine/builder";
import { type DocumentSnapshot, UndoHistory } from "../engine/undo";
import type { CubeGizmoDelta, ViewportEngine } from "../engine/viewport";
import {
    getDefaultRelayUrl,
    getRelayPlayerKey,
    isSameRelayPlayer,
    RelayClient,
} from "../relay/client";

class WorkbenchStore {
    // state dokumen sama model aktif
    public modelData = $state<BedrockGeometryDocument | null>(null);
    public textureDataUrl = $state<string | null>(null);
    public loadedJsonName = $state("model.json");
    public loadedTextureName = $state("texture.png");
    public activeGeometryIndex = $state<number | null>(null);
    public activeGeometryIdentifier = $state("geometry");
    public boneTree = $state<BoneTreeNode[]>([]);
    public allBoneNames = $state<string[]>([]);
    public hiddenBones = $state<Record<string, boolean>>({});
    public selection = $state<SelectionTarget | null>(null);
    public selectedBoneTransform = $state<BoneTransformValues | null>(null);
    public selectedCubeTransform = $state<CubeTransformValues | null>(null);
    public modelStats = $state<ModelStats | null>(null);
    public bakeScaleOnExport = $state(true);
    public isLoadingModel = $state(false);

    // state viewport sama alat transformasi
    public pickMode = $state<PickMode>("cube");
    public tool = $state<TransformTool>("translate");
    public space = $state<TransformSpace>("local");
    public shadingMode = $state<ShadingMode>("minecraft");
    public projection = $state<CameraProjection>("perspective");
    public snapEnabled = $state(true);
    public gridVisible = $state(true);
    public undoCount = $state(0);
    public redoCount = $state(0);
    public paintUndoCount = $state(0);
    public paintRedoCount = $state(0);
    public axisProjections = $state<AxisProjection[]>([]);

    // state UV editor 2D sama pixel texture painter
    public uvCanvasMode = $state<UvCanvasMode>("paint");
    public paintTool = $state<PaintTool>("brush");
    public paintColor = $state("#e05555");
    public paintSize = $state(1);
    public paintOpacity = $state(1);
    public paintMirrorX = $state(false);
    public paintFillTolerance = $state(12);
    public paintRectFilled = $state(true);
    public paintShowGrid = $state(true);
    public paintShowUvOverlay = $state(true);
    public paintShowAllUvs = $state(false);
    public uvSnapPixel = $state(true);
    public activeUvFace = $state<FaceDirection>("north");
    public recentColors = $state<string[]>(MINECRAFT_PALETTE.slice(0, 8));
    public textureVersion = $state(0);
    public paintTexWidth = $state(64);
    public paintTexHeight = $state(64);

    // state layout docked workbench
    public leftPanelOpen = $state(true);
    public rightPanelOpen = $state(true);
    public timelineOpen = $state(false);
    public mobileSheetExpanded = $state(false);
    public leftWidth = $state(252);
    public rightWidth = $state(292);
    public rightTab = $state<RightTab>("inspector");
    public commandPaletteOpen = $state(false);
    public outlinerQuery = $state("");
    public toasts = $state<ToastItem[]>([]);

    // state timeline animasi keyframe & playback
    public animations = $state<BedrockAnimationClip[]>([]);
    public activeAnimationId = $state<string | null>(null);
    public animTime = $state(0);
    public isPlaying = $state(false);
    public animSpeed = $state(1);
    public autoKeyEnabled = $state(true);
    public selectedKeyframe = $state<SelectedKeyframeRef | null>(null);

    // state live skin relay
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

    // state turunan (Svelte 5 derived)
    public activeAnimation = $derived<BedrockAnimationClip | null>(
        this.animations.find((a) => a.id === this.activeAnimationId) ?? null
    );
    public geometries = $derived<BedrockGeometry[]>(
        this.modelData?.["minecraft:geometry"] ?? []
    );
    public selectedBoneName = $derived<string | null>(
        this.selection ? this.selection.boneName : null
    );
    public selectedCubeId = $derived<string | null>(
        this.selection?.kind === "cube" ? this.selection.cubeId : null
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
    private painter: TexturePainter | null = null;
    private loadedPainterUrl = "";
    private undoHistory = new UndoHistory();
    private undoLedger: ("model" | "paint")[] = [];
    private redoLedger: ("model" | "paint")[] = [];
    private activeGizmoBeforeSnapshot: DocumentSnapshot | null = null;
    private prevToolBeforePaint: TransformTool = "translate";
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
    private playbackRafId: number | null = null;
    private playbackLastTs = 0;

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

    // === NAVIGASI PANEL RESPONSIF (DESKTOP & MOBILE) ===

    public isCompactViewport(): boolean {
        return typeof window !== "undefined" && window.innerWidth <= 860;
    }

    public toggleLeftPanel(): void {
        const next = !this.leftPanelOpen;
        this.leftPanelOpen = next;
        // di layar hp cuma boleh satu drawer kebuka biar ga nutupin tombol tutup
        if (next && this.isCompactViewport()) {
            this.rightPanelOpen = false;
            if (this.timelineOpen) this.setTimelineOpen(false);
        }
    }

    public toggleRightPanel(tab?: RightTab): void {
        if (tab && this.rightPanelOpen && this.rightTab !== tab) {
            this.rightTab = tab;
            return;
        }
        if (tab) this.rightTab = tab;
        const next = !this.rightPanelOpen;
        this.rightPanelOpen = next;
        if (next && this.isCompactViewport()) {
            this.leftPanelOpen = false;
            if (this.timelineOpen) this.setTimelineOpen(false);
        }
    }

    public setTimelineOpen(open: boolean): void {
        if (open === this.timelineOpen) return;
        this.timelineOpen = open;
        if (open) {
            if (this.isCompactViewport()) {
                this.leftPanelOpen = false;
                this.rightPanelOpen = false;
            }
            if (this.animations.length === 0) {
                const starter = createPresetAnimation("idle", this.allBoneNames);
                this.animations = [starter];
                this.activeAnimationId = starter.id;
                this.animTime = 0;
            }
            this.setPickMode("bone");
            this.applyCurrentAnimationPose();
        } else {
            this.pauseAnimation();
            this.selectedKeyframe = null;
            this.engine?.resetAllBonesToBindPose();
            this.refreshSelectedValues();
        }
    }

    public toggleTimeline(): void {
        this.setTimelineOpen(!this.timelineOpen);
    }

    public closeMobileDrawers(): void {
        if (this.isCompactViewport()) {
            this.leftPanelOpen = false;
            this.rightPanelOpen = false;
            if (this.timelineOpen) this.setTimelineOpen(false);
            this.mobileSheetExpanded = false;
        }
    }

    public toggleMobileSheetExpand(): void {
        this.mobileSheetExpanded = !this.mobileSheetExpanded;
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
        this.engine.setPickMode(this.pickMode);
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
        this.pauseAnimation();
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
            if (this.isCompactViewport()) this.leftPanelOpen = false;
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

    // === HELPER DOKUMEN & UNDO ===

    private getActiveGeometry(): BedrockGeometry | null {
        if (!this.modelData || this.activeGeometryIndex === null) return null;
        return this.modelData["minecraft:geometry"][this.activeGeometryIndex] ?? null;
    }

    private ensurePainter(): TexturePainter | null {
        if (typeof document === "undefined") return null;
        if (!this.painter) {
            this.painter = new TexturePainter(64, 64);
        }
        return this.painter;
    }

    public getPaintCanvas(): HTMLCanvasElement | null {
        return this.painter?.canvas ?? null;
    }

    private clearAllHistories(): void {
        this.undoHistory.clear();
        this.painter?.clearHistory();
        this.undoLedger = [];
        this.redoLedger = [];
        this.syncHistoryCounts();
    }

    private syncHistoryCounts(): void {
        this.paintUndoCount = this.painter?.undoCount ?? 0;
        this.paintRedoCount = this.painter?.redoCount ?? 0;
        this.undoCount = this.undoLedger.length;
        this.redoCount = this.redoLedger.length;
    }

    private syncBoneTransformsIntoDocument(): void {
        // sinkronkan posisi sama rotasi bone ThreeJS ke dokumen aktif biar perubahan struktural ga ngereset edit bone
        if (!this.engine || !this.modelData || this.activeGeometryIndex === null) return;
        const built = buildEditedGeometryData(
            this.modelData,
            this.activeGeometryIndex,
            this.activeGeometryIdentifier,
            this.engine.getBoneMap(),
            { bakeScale: false }
        );
        if (!built.exportedData) return;
        const prevGeo = this.getActiveGeometry();
        const nextGeo = built.exportedData["minecraft:geometry"][this.activeGeometryIndex];
        if (!prevGeo || !nextGeo) return;
        // pertahanin _uid sama _name cube pas nyalin pivot sama origin terbaru
        const prevBoneMap = new Map<string, BedrockBone>(prevGeo.bones.map((b) => [b.name, b]));
        for (const nb of nextGeo.bones) {
            const pb = prevBoneMap.get(nb.name);
            if (!pb || !Array.isArray(nb.cubes) || !Array.isArray(pb.cubes)) continue;
            nb.cubes.forEach((nc, idx) => {
                const pc = pb.cubes?.[idx];
                if (pc) {
                    nc._uid = pc._uid;
                    nc._name = pc._name;
                }
            });
        }
        this.modelData = ensureCubeIds(built.exportedData);
    }

    public captureSnapshot(): DocumentSnapshot | null {
        if (!this.modelData || this.activeGeometryIndex === null) return null;
        return {
            doc: deepClone(this.modelData),
            activeGeometryIndex: this.activeGeometryIndex,
            selection: this.selection ? deepClone(this.selection) : null,
            boneScales: this.engine ? this.engine.getBoneScales() : {},
        };
    }

    public commitSnapshot(label: string, before: DocumentSnapshot | null): void {
        if (!before) return;
        const after = this.captureSnapshot();
        if (!after) return;
        this.undoHistory.push(label, before, after);
        this.undoLedger.push("model");
        this.redoLedger = [];
        this.syncHistoryCounts();
    }

    private refreshTreeAndInspector(): void {
        const geo = this.getActiveGeometry();
        if (!geo) {
            this.boneTree = [];
            this.allBoneNames = [];
            this.modelStats = null;
            this.selectedBoneTransform = null;
            this.selectedCubeTransform = null;
            return;
        }
        this.boneTree = buildBoneTree(geo.bones || []);
        this.allBoneNames = (geo.bones || []).map((b) => b.name);
        this.modelStats = computeModelStats(geo, this.modelData?.format_version || "1.12.0");
        this.refreshSelectedValues();
    }

    public refreshSelectedValues(): void {
        const geo = this.getActiveGeometry();
        if (!this.selection || !geo) {
            this.selectedBoneTransform = null;
            this.selectedCubeTransform = null;
            return;
        }
        if (this.selection.kind === "bone") {
            this.selectedCubeTransform = null;
            this.selectedBoneTransform = this.engine
                ? this.engine.getBoneTransformValues(this.selection.boneName)
                : null;
            return;
        }
        this.selectedBoneTransform = null;
        const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
        if (!found) {
            this.selectedCubeTransform = null;
            return;
        }
        const c = found.cube;
        const isBox = Array.isArray(c.uv) || !c.uv;
        this.selectedCubeTransform = {
            uid: c._uid || this.selection.cubeId,
            name: c._name || `cube_${found.index + 1}`,
            boneName: found.bone.name,
            origin: [...c.origin],
            size: [...c.size],
            pivot: getCubeAnchorPivotBedrock(c),
            rotation: Array.isArray(c.rotation) ? [...c.rotation] : [0, 0, 0],
            inflate: c.inflate ?? 0,
            mirror: Boolean(c.mirror),
            uvMode: isBox ? "box" : "per-face",
            boxUv: Array.isArray(c.uv) ? [c.uv[0], c.uv[1]] : [0, 0],
            perFaceUv: !isBox && c.uv && !Array.isArray(c.uv) ? deepClone(c.uv) : {},
        };
    }

    private async rebuildViewportFromDocument(options: {
        preserveCamera?: boolean;
        selection?: SelectionTarget | null;
        boneScales?: Record<string, Vec3>;
    } = {}): Promise<void> {
        if (!this.engine || !this.modelData || !this.textureDataUrl || this.activeGeometryIndex === null) return;
        const geo = this.modelData["minecraft:geometry"][this.activeGeometryIndex];
        if (!geo) return;

        // sinkronkan tekstur terbaru ke kanvas painter biar cat 2D sama 3D langsung live ke GPU
        const painter = this.ensurePainter();
        let canvasSource: HTMLCanvasElement | null = null;
        if (painter) {
            if (this.textureDataUrl !== this.loadedPainterUrl) {
                await painter.loadFromUrl(this.textureDataUrl, true);
                this.loadedPainterUrl = this.textureDataUrl;
                this.paintTexWidth = painter.width;
                this.paintTexHeight = painter.height;
                this.undoLedger = this.undoLedger.filter((k) => k !== "paint");
                this.redoLedger = this.redoLedger.filter((k) => k !== "paint");
                this.syncHistoryCounts();
                this.textureVersion += 1;
            }
            canvasSource = painter.canvas;
        }

        const boneScales = options.boneScales ?? this.engine.getBoneScales();
        const nextSelection = options.selection !== undefined ? options.selection : this.selection;
        this.activeGeometryIdentifier = getGeometryIdentifier(geo, this.activeGeometryIndex);
        await this.engine.loadModel(geo, this.textureDataUrl, {
            preserveCamera: options.preserveCamera !== false,
            selection: nextSelection,
            hiddenBones: this.hiddenBones,
            boneScales,
            canvasSource,
        });
        this.selection = nextSelection;
        this.refreshTreeAndInspector();
    }

    // === CALLBACK DARI VIEWPORT 3D ===

    public handleViewportSelectTarget(target: SelectionTarget | null): void {
        this.selection = target;
        this.refreshSelectedValues();
    }

    public handleViewportBoneTransformStart(): void {
        if (this.timelineOpen) {
            this.pauseAnimation();
            return;
        }
        this.activeGizmoBeforeSnapshot = this.captureSnapshot();
    }

    public handleViewportBoneTransformChange(boneName: string, immediate: boolean): void {
        if (this.timelineOpen && this.activeAnimation) {
            if (immediate && this.autoKeyEnabled) {
                this.recordBoneDeltaToActiveClip(boneName);
            }
            this.refreshSelectedValues();
            return;
        }
        if (immediate) {
            this.syncBoneTransformsIntoDocument();
            this.commitSnapshot(`Transform bone ${boneName}`, this.activeGizmoBeforeSnapshot);
            this.activeGizmoBeforeSnapshot = null;
        }
        this.refreshSelectedValues();
        this.scheduleLiveSync({ changedBoneName: boneName, immediate });
    }

    public handleViewportCubeTransformStart(): void {
        this.syncBoneTransformsIntoDocument();
        this.activeGizmoBeforeSnapshot = this.captureSnapshot();
    }

    public handleViewportCubeTransformChange(delta: CubeGizmoDelta): void {
        const geo = this.getActiveGeometry();
        if (!geo) return;
        const found = findCube(geo, delta.boneName, delta.cubeId);
        if (!found) return;
        found.cube.origin = [...delta.origin];
        found.cube.size = [...delta.size];
        if (delta.pivot) {
            found.cube.pivot = [...delta.pivot];
        } else {
            delete found.cube.pivot;
        }
        if (delta.rotation) {
            found.cube.rotation = [...delta.rotation];
        } else {
            delete found.cube.rotation;
        }
        if (delta.finalize && this.engine) {
            // bake ulang mesh cube tunggal biar skala gizmo balik ke 1 sama UV tetep akurat
            this.engine.updateSingleCubeInPlace(found.bone, found.cube, found.index);
            this.commitSnapshot(`Edit cube ${found.cube._name || "cube"}`, this.activeGizmoBeforeSnapshot);
            this.activeGizmoBeforeSnapshot = null;
            this.refreshTreeAndInspector();
            this.scheduleLiveSync({ changedBoneName: delta.boneName, immediate: true });
        } else {
            this.refreshSelectedValues();
        }
    }

    public handleCameraProjections(axes: AxisProjection[]): void {
        this.axisProjections = axes;
    }

    // === UV LAYOUT & PIXEL TEXTURE PAINTER ===

    public getUvDimensions(): { width: number; height: number } {
        const geo = this.getActiveGeometry();
        const w = Number(geo?.description?.texture_width || geo?.texturewidth || this.paintTexWidth || 64) || 64;
        const h = Number(geo?.description?.texture_height || geo?.textureheight || this.paintTexHeight || 64) || 64;
        return { width: w, height: h };
    }

    public getSelectedCubeUvRects(): UvFaceRect[] {
        if (this.selection?.kind !== "cube") return [];
        const geo = this.getActiveGeometry();
        if (!geo) return [];
        const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
        if (!found) return [];
        return computeCubeUvRects(found.cube, found.bone.name, Boolean(found.bone.mirror));
    }

    public getSelectedBoxUvBounds(): BoxUvBounds | null {
        if (this.selection?.kind !== "cube") return null;
        const geo = this.getActiveGeometry();
        if (!geo) return null;
        const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
        if (!found) return null;
        return computeBoxUvBounds(found.cube);
    }

    public getAllGeometryUvRects(): UvFaceRect[] {
        const geo = this.getActiveGeometry();
        if (!geo) return [];
        return computeAllGeometryUvRects(geo);
    }

    public setPaintColor(hex: string): void {
        const clean = hex.startsWith("#") ? hex.toLowerCase() : `#${hex.toLowerCase()}`;
        this.paintColor = clean;
        const next = [clean, ...this.recentColors.filter((c) => c.toLowerCase() !== clean)].slice(0, 12);
        this.recentColors = next;
    }

    public toggle3DPaintMode(): void {
        if (this.tool === "paint") {
            this.setTool(this.prevToolBeforePaint === "paint" ? "translate" : this.prevToolBeforePaint);
        } else {
            this.prevToolBeforePaint = this.tool;
            this.setTool("paint");
        }
    }

    private getActiveDabOptions(): PaintDabOptions {
        return {
            colorHex: this.paintColor,
            size: this.paintSize,
            opacity: this.paintOpacity,
            erase: this.paintTool === "eraser",
            mirrorX: this.paintMirrorX,
        };
    }

    private finalizeCanvasTextureMutation(didResize = false, syncRelay = true): void {
        if (!this.painter) return;
        const nextUrl = this.painter.toDataUrl();
        this.textureDataUrl = nextUrl;
        this.loadedPainterUrl = nextUrl;
        this.paintTexWidth = this.painter.width;
        this.paintTexHeight = this.painter.height;
        this.textureVersion += 1;
        this.relayTextureDirty = true;
        if (this.engine) {
            if (didResize) {
                this.engine.rebindPaintCanvas(this.painter.canvas);
            } else {
                this.engine.notifyTexturePainted();
            }
        }
        if (syncRelay && this.canLiveSyncToRelay()) {
            this.scheduleLiveSync({ immediate: true, fullSync: true });
        }
    }

    private recordPaintLedgerEntry(): void {
        this.undoLedger.push("paint");
        this.redoLedger = [];
        this.syncHistoryCounts();
    }

    public startPaintStroke(): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        painter.beginStroke();
    }

    public paintPixel(px: number, py: number): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        if (painter.paintPoint(px, py, this.getActiveDabOptions())) {
            this.textureVersion += 1;
            this.engine?.notifyTexturePainted();
        }
    }

    public paintLineSegment(x0: number, y0: number, x1: number, y1: number): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        painter.beginStroke();
        if (painter.paintLineSegment(x0, y0, x1, y1, this.getActiveDabOptions())) {
            if (painter.commitStroke("Paint line")) {
                this.recordPaintLedgerEntry();
            }
            this.finalizeCanvasTextureMutation(false, true);
        }
    }

    public paintRectangleShape(x0: number, y0: number, x1: number, y1: number): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        painter.beginStroke();
        if (
            painter.paintRectangle(x0, y0, x1, y1, {
                ...this.getActiveDabOptions(),
                filled: this.paintRectFilled,
            })
        ) {
            if (painter.commitStroke("Paint rectangle")) {
                this.recordPaintLedgerEntry();
            }
            this.finalizeCanvasTextureMutation(false, true);
        }
    }

    public paintFloodFill(px: number, py: number): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        if (
            painter.floodFill(
                px,
                py,
                this.paintColor,
                this.paintOpacity,
                this.paintFillTolerance,
                this.paintMirrorX
            )
        ) {
            this.recordPaintLedgerEntry();
            this.finalizeCanvasTextureMutation(false, true);
        }
    }

    public pickColorAt(px: number, py: number): string | null {
        const painter = this.ensurePainter();
        if (!painter) return null;
        const sampled = painter.sampleColor(px, py);
        if (!sampled) return null;
        this.setPaintColor(sampled.hex);
        return sampled.hex;
    }

    public endPaintStroke(label = "Paint stroke"): void {
        if (!this.painter) return;
        if (this.painter.commitStroke(label)) {
            this.recordPaintLedgerEntry();
            this.finalizeCanvasTextureMutation(false, true);
        }
    }

    public handleViewportPaint3DStart(u: number, v: number): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        const px = Math.max(0, Math.min(painter.width - 1, Math.floor(u * painter.width)));
        const py = Math.max(0, Math.min(painter.height - 1, Math.floor(v * painter.height)));
        if (this.paintTool === "eyedropper") {
            const hex = this.pickColorAt(px, py);
            if (hex) this.pushToast("info", `Warna dipilih: ${hex}`);
            return;
        }
        if (this.paintTool === "fill") {
            this.paintFloodFill(px, py);
            return;
        }
        this.startPaintStroke();
        this.paintPixel(px, py);
    }

    public handleViewportPaint3DMove(u: number, v: number): void {
        if (this.paintTool === "eyedropper" || this.paintTool === "fill") return;
        const painter = this.ensurePainter();
        if (!painter) return;
        const px = Math.max(0, Math.min(painter.width - 1, Math.floor(u * painter.width)));
        const py = Math.max(0, Math.min(painter.height - 1, Math.floor(v * painter.height)));
        this.paintPixel(px, py);
    }

    public handleViewportPaint3DEnd(): void {
        if (this.paintTool === "eyedropper" || this.paintTool === "fill") return;
        this.endPaintStroke(this.paintTool === "eraser" ? "3D Erase" : "3D Paint");
    }

    public generateUvTemplateOnCanvas(allCubes = false): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        const rects = allCubes ? this.getAllGeometryUvRects() : this.getSelectedCubeUvRects();
        if (rects.length === 0) {
            this.pushToast("warning", "Pilih cube dulu atau pakai opsi semua cube untuk membuat template UV");
            return;
        }
        const uvDim = this.getUvDimensions();
        if (painter.stampUvTemplate(rects, uvDim.width, uvDim.height)) {
            this.recordPaintLedgerEntry();
            this.finalizeCanvasTextureMutation(false, true);
            this.pushToast("success", "Template UV diterapkan ke tekstur kanvas");
        }
    }

    public resizeTextureCanvas(nextSize: number, mode: "scale" | "clear" | "checker" = "scale"): void {
        const painter = this.ensurePainter();
        if (!painter) return;
        const prevW = painter.width;
        const prevH = painter.height;
        if (painter.resize(nextSize, nextSize, mode)) {
            this.recordPaintLedgerEntry();
            const resized = prevW !== painter.width || prevH !== painter.height;
            this.finalizeCanvasTextureMutation(resized, true);
            this.pushToast("info", `Kanvas tekstur diubah ke ${painter.width}×${painter.height}`);
        }
    }

    public exportPaintedTexturePng(): void {
        const painter = this.ensurePainter();
        if (!painter) {
            this.pushToast("warning", "Belum ada tekstur untuk diexport");
            return;
        }
        const base = makeSafeFileName(this.loadedTextureName.replace(/\.png$/i, "") || "texture");
        painter.downloadPng(`${base}_painted.png`);
        this.pushToast("success", `Tekstur tersimpan (${base}_painted.png)`);
    }

    private undoPaintInternal(): boolean {
        if (!this.painter) return false;
        const prevW = this.painter.width;
        const prevH = this.painter.height;
        if (!this.painter.undo()) return false;
        const resized = prevW !== this.painter.width || prevH !== this.painter.height;
        this.finalizeCanvasTextureMutation(resized, true);
        return true;
    }

    private redoPaintInternal(): boolean {
        if (!this.painter) return false;
        const prevW = this.painter.width;
        const prevH = this.painter.height;
        if (!this.painter.redo()) return false;
        const resized = prevW !== this.painter.width || prevH !== this.painter.height;
        this.finalizeCanvasTextureMutation(resized, true);
        return true;
    }

    public undoPaint(): void {
        if (!this.undoPaintInternal()) return;
        // buang entri paint paling akhir dari ledger biar Ctrl+Z tetap sinkron
        for (let i = this.undoLedger.length - 1; i >= 0; i -= 1) {
            if (this.undoLedger[i] === "paint") {
                this.undoLedger.splice(i, 1);
                this.redoLedger.push("paint");
                break;
            }
        }
        this.syncHistoryCounts();
    }

    public redoPaint(): void {
        if (!this.redoPaintInternal()) return;
        for (let i = this.redoLedger.length - 1; i >= 0; i -= 1) {
            if (this.redoLedger[i] === "paint") {
                this.redoLedger.splice(i, 1);
                this.undoLedger.push("paint");
                break;
            }
        }
        this.syncHistoryCounts();
    }

    // === FILE, SAMPLE, & BBMODEL IMPORT ===

    public async newBlankModel(): Promise<void> {
        const { doc, textureDataUrl } = createBlankBedrockProject();
        this.activeRelaySkin = null;
        this.selectedRelayPlayerKey = "";
        this.modelData = doc;
        this.textureDataUrl = textureDataUrl;
        this.loadedJsonName = "custom_model.geo.json";
        this.loadedTextureName = "checker_64x64.png";
        this.hiddenBones = {};
        this.clearAllHistories();
        this.activeGeometryIndex = 0;
        const firstCubeId = doc["minecraft:geometry"][0].bones[0]?.cubes?.[0]?._uid;
        await this.rebuildViewportFromDocument({
            preserveCamera: false,
            selection: firstCubeId ? { kind: "cube", boneName: "bb_main", cubeId: firstCubeId } : { kind: "bone", boneName: "bb_main" },
            boneScales: {},
        });
        this.pushToast("info", "Proyek kosong baru siap diedit");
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
            this.hiddenBones = {};
            this.clearAllHistories();
            this.activeGeometryIndex = 0;
            await this.rebuildViewportFromDocument({
                preserveCamera: false,
                selection: null,
                boneScales: {},
            });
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

    public async loadLocalModelFile(file: File): Promise<void> {
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            if (isBbmodelDocument(parsed) || file.name.toLowerCase().endsWith(".bbmodel")) {
                const imported = convertBbmodelToBedrockDocument(parsed);
                const doc = ensureCubeIds(imported.document);
                this.modelData = doc;
                this.loadedJsonName = file.name;
                this.hiddenBones = {};
                this.clearAllHistories();
                if (imported.embeddedTextureUrl) {
                    this.textureDataUrl = imported.embeddedTextureUrl;
                    this.loadedTextureName = imported.embeddedTextureName || "embedded.png";
                } else if (!this.textureDataUrl) {
                    this.textureDataUrl = createBlankBedrockProject().textureDataUrl;
                    this.loadedTextureName = "checker_64x64.png";
                }
                this.activeGeometryIndex = 0;
                await this.rebuildViewportFromDocument({
                    preserveCamera: Boolean(this.activeRelaySkin),
                    selection: null,
                    boneScales: {},
                });
                this.relayTextureDirty = true;
                if (this.canLiveSyncToRelay()) {
                    this.scheduleLiveSync({ immediate: true, fullSync: true });
                }
                if (imported.embeddedAnimations.length > 0) {
                    this.animations = imported.embeddedAnimations;
                    this.activeAnimationId = imported.embeddedAnimations[0].id;
                    this.animTime = 0;
                    this.selectedKeyframe = null;
                    this.pushToast(
                        "success",
                        `Import Blockbench ${file.name} berhasil (+${imported.embeddedAnimations.length} animasi)`
                    );
                    return;
                }
                this.pushToast("success", `Import Blockbench ${file.name} berhasil`);
                return;
            }
            if (isBedrockAnimationDocument(parsed)) {
                const importedClips = parseBedrockAnimationJson(parsed);
                if (importedClips.length === 0) {
                    this.pushToast("warning", "File animasi tidak memiliki clip yang valid");
                    return;
                }
                this.animations = [...this.animations, ...importedClips];
                this.activeAnimationId = importedClips[0].id;
                this.animTime = 0;
                this.selectedKeyframe = null;
                this.setTimelineOpen(true);
                this.applyCurrentAnimationPose();
                this.pushToast("success", `Import ${importedClips.length} animasi dari ${file.name}`);
                return;
            }
            const normalized = normalizeBedrockGeometryJson(parsed);
            if (!normalized) {
                this.pushToast("error", "File tidak memiliki data geometry Bedrock atau .bbmodel yang valid");
                return;
            }
            this.modelData = normalized;
            this.loadedJsonName = file.name;
            this.hiddenBones = {};
            this.clearAllHistories();
            if (!this.textureDataUrl) {
                this.textureDataUrl = createBlankBedrockProject().textureDataUrl;
                this.loadedTextureName = "checker_64x64.png";
            }
            this.activeGeometryIndex = 0;
            await this.rebuildViewportFromDocument({
                preserveCamera: Boolean(this.activeRelaySkin),
                selection: null,
                boneScales: {},
            });
            this.relayTextureDirty = true;
            if (this.canLiveSyncToRelay()) {
                this.scheduleLiveSync({ immediate: true, fullSync: true });
            }
            this.pushToast("success", `Geometry ${file.name} dimuat`);
        } catch {
            this.pushToast("error", `File ${file.name} gagal diparsing`);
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
            if (this.modelData && this.activeGeometryIndex !== null) {
                this.syncBoneTransformsIntoDocument();
                await this.rebuildViewportFromDocument({
                    preserveCamera: true,
                    selection: this.selection,
                });
                if (this.canLiveSyncToRelay()) {
                    this.scheduleLiveSync({ immediate: true, fullSync: true });
                }
                this.pushToast("success", `Tekstur ${file.name} diperbarui`);
            } else {
                this.pushToast("info", `Tekstur ${file.name} siap`);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "gagal memuat tekstur";
            this.pushToast("error", msg);
        }
    }

    public async handleDroppedFiles(fileList: FileList | File[]): Promise<void> {
        const files = Array.from(fileList);
        const modelFile = files.find(
            (f) => f.name.toLowerCase().endsWith(".bbmodel") || f.name.toLowerCase().endsWith(".json")
        );
        const pngFile = files.find((f) => f.name.toLowerCase().endsWith(".png"));
        if (!modelFile && !pngFile) {
            this.pushToast("warning", "Drop file .bbmodel, .json geometry, atau .png tekstur");
            return;
        }
        if (modelFile) await this.loadLocalModelFile(modelFile);
        if (pngFile) await this.loadLocalTextureFile(pngFile);
    }

    public async selectGeometry(index: number): Promise<void> {
        if (!this.modelData || !this.textureDataUrl) return;
        if (!this.modelData["minecraft:geometry"][index]) return;
        this.activeGeometryIndex = index;
        this.hiddenBones = {};
        await this.rebuildViewportFromDocument({
            preserveCamera: Boolean(this.activeRelaySkin),
            selection: null,
            boneScales: {},
        });
        this.relayTextureDirty = true;
        if (this.canLiveSyncToRelay()) {
            this.scheduleLiveSync({ immediate: true, fullSync: true });
        }
    }

    // === MODELING CRUD: BONE & CUBE ===

    public selectTarget(target: SelectionTarget | null): void {
        this.engine?.selectTarget(target);
    }

    public selectBone(boneName: string | null): void {
        this.engine?.selectTarget(boneName ? { kind: "bone", boneName } : null);
    }

    public selectCube(boneName: string, cubeId: string): void {
        this.engine?.selectTarget({ kind: "cube", boneName, cubeId });
    }

    public toggleBoneVisibility(boneName: string): void {
        const nextHidden = !this.hiddenBones[boneName];
        this.hiddenBones = { ...this.hiddenBones, [boneName]: nextHidden };
        this.engine?.setBoneVisible(boneName, !nextHidden);
    }

    public async addBone(parentOverride?: string | null): Promise<void> {
        if (!this.modelData) {
            await this.newBlankModel();
        }
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        const parentName =
            parentOverride !== undefined
                ? parentOverride
                : this.selection
                ? this.selection.boneName
                : null;
        const created = addBoneToGeometry(geo, parentName, "bone");
        const nextSel: SelectionTarget = { kind: "bone", boneName: created.name };
        await this.rebuildViewportFromDocument({ preserveCamera: true, selection: nextSel });
        this.commitSnapshot(`Add bone ${created.name}`, before);
        this.scheduleLiveSync({ changedBoneName: created.name, immediate: true });
        this.pushToast("success", `Bone '${created.name}' ditambahkan`);
    }

    public async addCube(boneOverride?: string | null): Promise<void> {
        if (!this.modelData) {
            await this.newBlankModel();
            return;
        }
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        const targetBone =
            boneOverride !== undefined
                ? boneOverride
                : this.selection
                ? this.selection.boneName
                : geo.bones[0]?.name ?? null;
        const { boneName, cube } = addCubeToGeometry(geo, targetBone);
        const nextSel: SelectionTarget = { kind: "cube", boneName, cubeId: cube._uid! };
        await this.rebuildViewportFromDocument({ preserveCamera: true, selection: nextSel });
        this.commitSnapshot(`Add cube ${cube._name}`, before);
        this.scheduleLiveSync({ changedBoneName: boneName, immediate: true });
        this.pushToast("success", `Cube baru ditambahkan ke '${boneName}'`);
    }

    public async duplicateSelected(): Promise<void> {
        if (!this.selection) {
            this.pushToast("warning", "Pilih bone atau cube terlebih dahulu untuk diduplikasi");
            return;
        }
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        if (this.selection.kind === "cube") {
            const res = duplicateCubeInGeometry(geo, this.selection.boneName, this.selection.cubeId);
            if (!res) return;
            const nextSel: SelectionTarget = {
                kind: "cube",
                boneName: res.boneName,
                cubeId: res.cube._uid!,
            };
            await this.rebuildViewportFromDocument({ preserveCamera: true, selection: nextSel });
            this.commitSnapshot(`Duplicate cube ${res.cube._name}`, before);
            this.scheduleLiveSync({ changedBoneName: res.boneName, immediate: true });
            this.pushToast("success", `Cube diduplikasi`);
        } else {
            const res = duplicateBoneSubtree(geo, this.selection.boneName);
            if (!res) return;
            const nextSel: SelectionTarget = { kind: "bone", boneName: res.name };
            await this.rebuildViewportFromDocument({ preserveCamera: true, selection: nextSel });
            this.commitSnapshot(`Duplicate bone ${res.name}`, before);
            this.scheduleLiveSync({ changedBoneName: res.name, immediate: true });
            this.pushToast("success", `Bone '${res.name}' diduplikasi`);
        }
    }

    public async deleteSelected(): Promise<void> {
        if (!this.selection) return;
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        if (this.selection.kind === "cube") {
            const bName = this.selection.boneName;
            const ok = deleteCubeFromGeometry(geo, bName, this.selection.cubeId);
            if (!ok) return;
            await this.rebuildViewportFromDocument({
                preserveCamera: true,
                selection: { kind: "bone", boneName: bName },
            });
            this.commitSnapshot("Delete cube", before);
            this.scheduleLiveSync({ changedBoneName: bName, immediate: true });
            this.pushToast("info", "Cube dihapus");
        } else {
            const bName = this.selection.boneName;
            const removed = deleteBoneSubtree(geo, bName);
            if (removed <= 0) return;
            await this.rebuildViewportFromDocument({ preserveCamera: true, selection: null });
            this.commitSnapshot(`Delete bone ${bName}`, before);
            this.scheduleLiveSync({ immediate: true });
            this.pushToast("info", `Bone '${bName}' dihapus (${removed} node)`);
        }
    }

    public async flipSelectedX(): Promise<void> {
        if (!this.selection) return;
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        if (this.selection.kind === "cube") {
            if (!flipCubeAcrossX(geo, this.selection.boneName, this.selection.cubeId)) return;
            const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
            if (found && this.engine) {
                this.engine.updateSingleCubeInPlace(found.bone, found.cube, found.index);
            }
            this.commitSnapshot("Flip cube X", before);
            this.refreshTreeAndInspector();
            this.scheduleLiveSync({ changedBoneName: this.selection.boneName, immediate: true });
            this.pushToast("info", "Cube dicerminkan di sumbu X");
        } else {
            const bName = this.selection.boneName;
            if (!flipBoneAcrossX(geo, bName)) return;
            await this.rebuildViewportFromDocument({ preserveCamera: true, selection: this.selection });
            this.commitSnapshot(`Flip bone ${bName} X`, before);
            this.scheduleLiveSync({ changedBoneName: bName, immediate: true });
            this.pushToast("info", `Bone '${bName}' dicerminkan di sumbu X`);
        }
    }

    public async renameBone(oldName: string, nextName: string): Promise<boolean> {
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return false;
        const res = renameBoneInGeometry(geo, oldName, nextName);
        if (!res.ok || !res.newName) {
            this.pushToast("error", res.error || "Gagal rename bone");
            return false;
        }
        if (res.newName === oldName) return true;
        if (this.hiddenBones[oldName]) {
            const nextHidden = { ...this.hiddenBones };
            nextHidden[res.newName] = true;
            delete nextHidden[oldName];
            this.hiddenBones = nextHidden;
        }
        const nextSel: SelectionTarget | null =
            this.selection?.boneName === oldName
                ? this.selection.kind === "cube"
                    ? { kind: "cube", boneName: res.newName, cubeId: this.selection.cubeId }
                    : { kind: "bone", boneName: res.newName }
                : this.selection;
        await this.rebuildViewportFromDocument({ preserveCamera: true, selection: nextSel });
        this.commitSnapshot(`Rename bone ${oldName} -> ${res.newName}`, before);
        this.scheduleLiveSync({ immediate: true });
        this.pushToast("success", `Bone diubah jadi '${res.newName}'`);
        return true;
    }

    public async reparentBone(boneName: string, newParentName: string | null): Promise<void> {
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        const res = reparentBoneInGeometry(geo, boneName, newParentName);
        if (!res.ok) {
            this.pushToast("warning", res.error || "Gagal memindahkan bone");
            return;
        }
        await this.rebuildViewportFromDocument({
            preserveCamera: true,
            selection: { kind: "bone", boneName },
        });
        this.commitSnapshot(`Reparent bone ${boneName}`, before);
        this.scheduleLiveSync({ immediate: true });
        this.pushToast(
            "info",
            newParentName
                ? `'${boneName}' dipindahkan ke bawah '${newParentName}'`
                : `'${boneName}' dijadikan root bone`
        );
    }

    public async moveCube(fromBoneName: string, cubeId: string, toBoneName: string): Promise<void> {
        if (fromBoneName === toBoneName) return;
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        const res = moveCubeToBone(geo, fromBoneName, cubeId, toBoneName);
        if (!res.ok) {
            this.pushToast("warning", res.error || "Gagal memindahkan cube");
            return;
        }
        await this.rebuildViewportFromDocument({
            preserveCamera: true,
            selection: { kind: "cube", boneName: toBoneName, cubeId },
        });
        this.commitSnapshot(`Move cube to ${toBoneName}`, before);
        this.scheduleLiveSync({ immediate: true });
        this.pushToast("info", `Cube dipindahkan ke bone '${toBoneName}'`);
    }

    // === EDIT NUMERIK BONE & CUBE ===

    public beginNumericEdit(): DocumentSnapshot | null {
        this.syncBoneTransformsIntoDocument();
        return this.captureSnapshot();
    }

    public updateBoneNumeric(
        prop: "position" | "rotationDeg" | "scale",
        axis: 0 | 1 | 2,
        value: number
    ): void {
        if (!this.engine || !this.selectedBoneName) return;
        this.engine.setBoneNumericProperty(this.selectedBoneName, prop, axis, value);
        this.refreshSelectedValues();
        this.scheduleLiveSync({ changedBoneName: this.selectedBoneName, immediate: false });
    }

    public commitBoneNumeric(before: DocumentSnapshot | null): void {
        if (!this.selectedBoneName) return;
        if (this.timelineOpen && this.activeAnimation) {
            if (this.autoKeyEnabled) {
                this.recordBoneDeltaToActiveClip(this.selectedBoneName);
            }
            this.refreshSelectedValues();
            return;
        }
        this.syncBoneTransformsIntoDocument();
        this.commitSnapshot(`Edit bone ${this.selectedBoneName}`, before);
        this.refreshSelectedValues();
        this.scheduleLiveSync({ changedBoneName: this.selectedBoneName, immediate: true });
    }

    public async updateBonePivot(axis: 0 | 1 | 2, value: number, finalize = false, before?: DocumentSnapshot | null): Promise<void> {
        const geo = this.getActiveGeometry();
        if (!geo || !this.selectedBoneName) return;
        const bone = findBone(geo, this.selectedBoneName);
        if (!bone) return;
        if (!Array.isArray(bone.pivot)) bone.pivot = [0, 0, 0];
        bone.pivot[axis] = cleanNumber(value);
        await this.rebuildViewportFromDocument({ preserveCamera: true, selection: this.selection });
        if (finalize && before) {
            this.commitSnapshot(`Edit pivot ${bone.name}`, before);
            this.scheduleLiveSync({ changedBoneName: bone.name, immediate: true });
        }
    }

    public commitBonePivot(before: DocumentSnapshot | null): void {
        if (!this.selectedBoneName || !before) return;
        this.commitSnapshot(`Edit pivot ${this.selectedBoneName}`, before);
        this.scheduleLiveSync({ changedBoneName: this.selectedBoneName, immediate: true });
    }

    public resetSelectedBone(): void {
        if (!this.engine || !this.selectedBoneName) return;
        const before = this.beginNumericEdit();
        if (!this.engine.resetBoneTransform(this.selectedBoneName)) return;
        this.syncBoneTransformsIntoDocument();
        this.commitSnapshot(`Reset bone ${this.selectedBoneName}`, before);
        this.refreshSelectedValues();
        this.scheduleLiveSync({ changedBoneName: this.selectedBoneName, immediate: true });
        this.pushToast("info", `Transform bone '${this.selectedBoneName}' direset`);
    }

    public renameSelectedCube(nextName: string): void {
        if (this.selection?.kind !== "cube") return;
        const clean = nextName.trim();
        if (!clean) return;
        const before = this.beginNumericEdit();
        this.updateCubeField(
            (cube) => {
                cube._name = clean;
            },
            true,
            before,
            `Rename cube ${clean}`
        );
    }

    public commitCubeNumeric(before: DocumentSnapshot | null, label = "Edit cube"): void {
        if (this.selection?.kind !== "cube" || !before) return;
        this.commitSnapshot(label, before);
        this.scheduleLiveSync({ changedBoneName: this.selection.boneName, immediate: true });
    }

    public async setBoneMirror(mirror: boolean): Promise<void> {
        if (!this.selectedBoneName) return;
        this.syncBoneTransformsIntoDocument();
        const before = this.captureSnapshot();
        const geo = this.getActiveGeometry();
        const bone = geo ? findBone(geo, this.selectedBoneName) : null;
        if (!bone) return;
        if (mirror) bone.mirror = true;
        else delete bone.mirror;
        await this.rebuildViewportFromDocument({ preserveCamera: true, selection: this.selection });
        this.commitSnapshot(`Toggle mirror ${bone.name}`, before);
        this.scheduleLiveSync({ changedBoneName: bone.name, immediate: true });
    }

    public async bakeSelectedBoneScale(): Promise<void> {
        if (!this.engine || !this.modelData || this.activeGeometryIndex === null || !this.selectedBoneName) return;
        const before = this.captureSnapshot();
        const built = buildEditedGeometryData(
            this.modelData,
            this.activeGeometryIndex,
            this.activeGeometryIdentifier,
            this.engine.getBoneMap(),
            { bakeScale: true }
        );
        if (!built.exportedData) return;
        this.modelData = ensureCubeIds(built.exportedData);
        await this.rebuildViewportFromDocument({
            preserveCamera: true,
            selection: { kind: "bone", boneName: this.selectedBoneName },
            boneScales: {},
        });
        this.commitSnapshot(`Bake scale ${this.selectedBoneName}`, before);
        this.scheduleLiveSync({ immediate: true });
        this.pushToast("success", "Scale bone berhasil di-bake ke ukuran cube");
    }

    public updateCubeField(
        mutate: (cube: NonNullable<ReturnType<typeof findCube>>["cube"]) => void,
        finalize = false,
        before?: DocumentSnapshot | null,
        label = "Edit cube"
    ): void {
        if (this.selection?.kind !== "cube") return;
        const geo = this.getActiveGeometry();
        if (!geo) return;
        const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
        if (!found) return;
        mutate(found.cube);
        if (this.engine) {
            this.engine.updateSingleCubeInPlace(found.bone, found.cube, found.index);
        }
        this.refreshTreeAndInspector();
        if (finalize && before) {
            this.commitSnapshot(label, before);
            this.scheduleLiveSync({ changedBoneName: found.bone.name, immediate: true });
        }
    }

    public centerSelectedCubePivot(): void {
        if (this.selection?.kind !== "cube") return;
        const before = this.beginNumericEdit();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        if (!centerCubePivot(geo, this.selection.boneName, this.selection.cubeId)) return;
        const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
        if (found && this.engine) {
            this.engine.updateSingleCubeInPlace(found.bone, found.cube, found.index);
        }
        this.commitSnapshot("Center cube pivot", before);
        this.refreshTreeAndInspector();
        this.pushToast("info", "Pivot cube dipusatkan");
    }

    public setSelectedCubeUvMode(nextMode: "box" | "per-face"): void {
        if (this.selection?.kind !== "cube") return;
        const before = this.beginNumericEdit();
        const geo = this.getActiveGeometry();
        if (!geo) return;
        if (!convertCubeUvMode(geo, this.selection.boneName, this.selection.cubeId, nextMode)) return;
        const found = findCube(geo, this.selection.boneName, this.selection.cubeId);
        if (found && this.engine) {
            this.engine.updateSingleCubeInPlace(found.bone, found.cube, found.index);
        }
        this.commitSnapshot(`Convert UV to ${nextMode}`, before);
        this.refreshTreeAndInspector();
        this.scheduleLiveSync({ changedBoneName: this.selection.boneName, immediate: true });
    }

    public updateCubeFaceUv(
        face: FaceDirection,
        field: "u" | "v" | "w" | "h" | "rot",
        value: number,
        finalize = false,
        before?: DocumentSnapshot | null
    ): void {
        this.updateCubeField(
            (cube) => {
                const entry = ensurePerFaceEntry(cube, face);
                if (field === "u") entry.uv[0] = cleanNumber(value);
                else if (field === "v") entry.uv[1] = cleanNumber(value);
                else if (field === "w") entry.uv_size[0] = cleanNumber(value);
                else if (field === "h") entry.uv_size[1] = cleanNumber(value);
                else if (cube.uv && !Array.isArray(cube.uv) && cube.uv[face]) {
                    const snapped = ((((Math.round(value / 90) * 90) % 360) + 360) % 360);
                    cube.uv[face]!.uv_rotation = snapped;
                }
            },
            finalize,
            before,
            `Edit UV ${face}`
        );
    }

    // === TIMELINE KEYFRAME ANIMATION & LIVE PLAYBACK ===

    private snapAnimTime(rawTime: number, clip: BedrockAnimationClip): number {
        const clamped = Math.max(0, Math.min(clip.length, rawTime));
        const fps = Math.max(1, clip.snappingFps || 20);
        return cleanNumber(Math.round(clamped * fps) / fps, 4);
    }

    public applyCurrentAnimationPose(): void {
        const clip = this.activeAnimation;
        if (!this.engine || !clip) return;
        const pose = evaluateAnimationAtTime(clip, this.animTime);
        this.engine.applyAnimationPose(pose);
        this.refreshSelectedValues();
    }

    public setAnimTime(nextTime: number): void {
        const clip = this.activeAnimation;
        if (!clip) return;
        this.animTime = cleanNumber(Math.max(0, Math.min(clip.length, nextTime)), 4);
        this.applyCurrentAnimationPose();
    }

    public stepAnimFrame(deltaFrames: number): void {
        const clip = this.activeAnimation;
        if (!clip) return;
        this.pauseAnimation();
        const step = 1 / Math.max(1, clip.snappingFps || 20);
        this.setAnimTime(this.snapAnimTime(this.animTime + deltaFrames * step, clip));
    }

    public playAnimation(): void {
        const clip = this.activeAnimation;
        if (!clip) return;
        if (!this.timelineOpen) this.setTimelineOpen(true);
        if (this.animTime >= clip.length && clip.loop !== "hold") {
            this.animTime = 0;
        }
        this.isPlaying = true;
        this.playbackLastTs = performance.now();
        if (this.playbackRafId === null) {
            this.playbackRafId = requestAnimationFrame(this.tickPlayback);
        }
    }

    public pauseAnimation(): void {
        this.isPlaying = false;
        if (this.playbackRafId !== null) {
            cancelAnimationFrame(this.playbackRafId);
            this.playbackRafId = null;
        }
    }

    public togglePlayAnimation(): void {
        if (this.isPlaying) this.pauseAnimation();
        else this.playAnimation();
    }

    public stopAnimation(): void {
        this.pauseAnimation();
        this.setAnimTime(0);
    }

    private tickPlayback = (now: number): void => {
        this.playbackRafId = null;
        if (!this.isPlaying || !this.activeAnimation) return;
        const clip = this.activeAnimation;
        const dt = Math.min(0.1, Math.max(0, (now - this.playbackLastTs) / 1000));
        this.playbackLastTs = now;

        let next = this.animTime + dt * this.animSpeed;
        if (next >= clip.length) {
            if (clip.loop === "loop") {
                next = clip.length > 0 ? next % clip.length : 0;
            } else if (clip.loop === "hold") {
                this.animTime = clip.length;
                this.applyCurrentAnimationPose();
                this.pauseAnimation();
                return;
            } else {
                this.animTime = 0;
                this.applyCurrentAnimationPose();
                this.pauseAnimation();
                return;
            }
        }
        this.animTime = cleanNumber(next, 4);
        this.applyCurrentAnimationPose();
        this.playbackRafId = requestAnimationFrame(this.tickPlayback);
    };

    public selectAnimation(clipId: string): void {
        this.pauseAnimation();
        this.activeAnimationId = clipId;
        this.animTime = 0;
        this.selectedKeyframe = null;
        if (this.timelineOpen) {
            this.applyCurrentAnimationPose();
        }
    }

    public createNewAnimation(name?: string): void {
        this.pauseAnimation();
        const clipName = name?.trim() || `animation.model.clip_${this.animations.length + 1}`;
        const clip = createBlankAnimationClip(clipName, 2);
        this.animations = [...this.animations, clip];
        this.activeAnimationId = clip.id;
        this.animTime = 0;
        this.selectedKeyframe = null;
        if (this.timelineOpen) {
            this.applyCurrentAnimationPose();
        }
        this.pushToast("info", `Animasi '${clip.name}' dibuat`);
    }

    public loadPresetAnimation(preset: "idle" | "walk" | "wave"): void {
        this.pauseAnimation();
        const clip = createPresetAnimation(preset, this.allBoneNames);
        this.animations = [...this.animations, clip];
        this.activeAnimationId = clip.id;
        this.animTime = 0;
        this.selectedKeyframe = null;
        if (!this.timelineOpen) {
            this.setTimelineOpen(true);
        } else {
            this.applyCurrentAnimationPose();
        }
        this.playAnimation();
        this.pushToast("success", `Preset '${clip.name}' dimuat & diputar`);
    }

    public renameActiveAnimation(nextName: string): void {
        const clip = this.activeAnimation;
        const clean = nextName.trim();
        if (!clip || !clean) return;
        clip.name = clean;
        this.animations = [...this.animations];
    }

    public setActiveAnimationLoop(loop: AnimLoopMode): void {
        const clip = this.activeAnimation;
        if (!clip) return;
        clip.loop = loop;
        this.animations = [...this.animations];
    }

    public setActiveAnimationLength(lengthSec: number): void {
        const clip = this.activeAnimation;
        if (!clip || !Number.isFinite(lengthSec)) return;
        clip.length = Math.max(0.1, Math.min(60, cleanNumber(lengthSec, 2)));
        if (this.animTime > clip.length) {
            this.animTime = clip.length;
        }
        this.animations = [...this.animations];
        this.applyCurrentAnimationPose();
    }

    public deleteActiveAnimation(): void {
        const clip = this.activeAnimation;
        if (!clip) return;
        this.pauseAnimation();
        const remaining = this.animations.filter((a) => a.id !== clip.id);
        this.animations = remaining;
        this.activeAnimationId = remaining[0]?.id ?? null;
        this.animTime = 0;
        this.selectedKeyframe = null;
        if (this.activeAnimation) {
            this.applyCurrentAnimationPose();
        } else {
            this.engine?.resetAllBonesToBindPose();
        }
        this.pushToast("info", `Animasi '${clip.name}' dihapus`);
    }

    public upsertKeyframe(
        boneName: string,
        channel: AnimChannel,
        time: number,
        value: Vec3,
        interpolation: AnimInterpolation = "linear"
    ): AnimKeyframe | null {
        const clip = this.activeAnimation;
        if (!clip) return null;
        if (!clip.bones[boneName]) {
            clip.bones[boneName] = createEmptyBoneTrack();
        }
        const snappedTime = this.snapAnimTime(time, clip);
        const list = clip.bones[boneName][channel];
        const existing = list.find((k) => Math.abs(k.time - snappedTime) < 0.005);
        let result: AnimKeyframe;
        if (existing) {
            existing.value = [cleanNumber(value[0], 3), cleanNumber(value[1], 3), cleanNumber(value[2], 3)];
            result = existing;
        } else {
            result = {
                id: generateAnimUid("kf"),
                time: snappedTime,
                value: [cleanNumber(value[0], 3), cleanNumber(value[1], 3), cleanNumber(value[2], 3)],
                interpolation,
            };
            clip.bones[boneName][channel] = sortKeyframes([...list, result]);
        }
        this.animations = [...this.animations];
        this.selectedKeyframe = { boneName, channel, keyframeId: result.id };
        return result;
    }

    private recordBoneDeltaToActiveClip(boneName: string): void {
        if (!this.engine || !this.activeAnimation) return;
        const delta = this.engine.getBoneAnimationDelta(boneName);
        if (!delta) return;
        const track = this.activeAnimation.bones[boneName];
        const hasPos = delta.position.some((v) => Math.abs(v) > 0.005) || (track?.position.length ?? 0) > 0;
        const hasRot = delta.rotation.some((v) => Math.abs(v) > 0.05) || (track?.rotation.length ?? 0) > 0;
        const hasScale = delta.scale.some((v) => Math.abs(v - 1) > 0.005) || (track?.scale.length ?? 0) > 0;

        if (hasRot) this.upsertKeyframe(boneName, "rotation", this.animTime, delta.rotation, "catmullrom");
        if (hasPos) this.upsertKeyframe(boneName, "position", this.animTime, delta.position, "catmullrom");
        if (hasScale) this.upsertKeyframe(boneName, "scale", this.animTime, delta.scale, "linear");
    }

    public addKeyframeForSelectedBone(channel: AnimChannel | "all" = "rotation"): void {
        if (!this.activeAnimation) {
            this.createNewAnimation();
        }
        const boneName = this.selectedBoneName ?? this.allBoneNames[0];
        if (!boneName) {
            this.pushToast("warning", "Pilih bone terlebih dahulu untuk menambah keyframe");
            return;
        }
        const delta = this.engine?.getBoneAnimationDelta(boneName) ?? {
            position: [0, 0, 0] as Vec3,
            rotation: [0, 0, 0] as Vec3,
            scale: [1, 1, 1] as Vec3,
        };
        if (channel === "all") {
            this.upsertKeyframe(boneName, "rotation", this.animTime, delta.rotation, "catmullrom");
            this.upsertKeyframe(boneName, "position", this.animTime, delta.position, "catmullrom");
            this.upsertKeyframe(boneName, "scale", this.animTime, delta.scale, "linear");
        } else {
            this.upsertKeyframe(
                boneName,
                channel,
                this.animTime,
                delta[channel] ?? getDefaultChannelValue(channel),
                channel === "scale" ? "linear" : "catmullrom"
            );
        }
        this.applyCurrentAnimationPose();
        this.pushToast("info", `Keyframe ${boneName} (${channel}) di ${this.animTime.toFixed(2)}s`);
    }

    public getSelectedKeyframeObject(): AnimKeyframe | null {
        const clip = this.activeAnimation;
        const ref = this.selectedKeyframe;
        if (!clip || !ref) return null;
        return clip.bones[ref.boneName]?.[ref.channel]?.find((k) => k.id === ref.keyframeId) ?? null;
    }

    public selectKeyframe(ref: SelectedKeyframeRef | null): void {
        this.selectedKeyframe = ref;
        if (!ref || !this.activeAnimation) return;
        const kf = this.activeAnimation.bones[ref.boneName]?.[ref.channel]?.find(
            (k) => k.id === ref.keyframeId
        );
        if (kf) {
            this.pauseAnimation();
            this.selectBone(ref.boneName);
            this.setAnimTime(kf.time);
        }
    }

    public moveKeyframeTime(
        boneName: string,
        channel: AnimChannel,
        keyframeId: string,
        rawTime: number
    ): void {
        const clip = this.activeAnimation;
        if (!clip) return;
        const list = clip.bones[boneName]?.[channel];
        if (!list) return;
        const kf = list.find((k) => k.id === keyframeId);
        if (!kf) return;
        kf.time = this.snapAnimTime(rawTime, clip);
        clip.bones[boneName][channel] = sortKeyframes(list);
        this.animations = [...this.animations];
        this.animTime = kf.time;
        this.applyCurrentAnimationPose();
    }

    public updateSelectedKeyframeValue(axis: 0 | 1 | 2, value: number): void {
        const kf = this.getSelectedKeyframeObject();
        if (!kf || !Number.isFinite(value)) return;
        kf.value[axis] = cleanNumber(value, 3);
        this.animations = [...this.animations];
        this.applyCurrentAnimationPose();
    }

    public setSelectedKeyframeInterpolation(interp: AnimInterpolation): void {
        const kf = this.getSelectedKeyframeObject();
        if (!kf) return;
        kf.interpolation = interp;
        this.animations = [...this.animations];
        this.applyCurrentAnimationPose();
    }

    public deleteSelectedKeyframe(): void {
        const clip = this.activeAnimation;
        const ref = this.selectedKeyframe;
        if (!clip || !ref) return;
        const track = clip.bones[ref.boneName];
        if (!track) return;
        track[ref.channel] = track[ref.channel].filter((k) => k.id !== ref.keyframeId);
        if (
            track.rotation.length === 0 &&
            track.position.length === 0 &&
            track.scale.length === 0
        ) {
            delete clip.bones[ref.boneName];
        }
        this.selectedKeyframe = null;
        this.animations = [...this.animations];
        this.applyCurrentAnimationPose();
    }

    public async importAnimationFile(file: File): Promise<void> {
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const clips = parseBedrockAnimationJson(parsed);
            if (clips.length === 0) {
                this.pushToast("error", "File tidak berisi data Bedrock .animation.json yang valid");
                return;
            }
            this.animations = [...this.animations, ...clips];
            this.activeAnimationId = clips[0].id;
            this.animTime = 0;
            this.selectedKeyframe = null;
            if (!this.timelineOpen) this.setTimelineOpen(true);
            else this.applyCurrentAnimationPose();
            this.pushToast("success", `Import ${clips.length} animasi dari ${file.name}`);
        } catch {
            this.pushToast("error", `Gagal membaca file animasi ${file.name}`);
        }
    }

    public exportAnimationsJson(): void {
        if (this.animations.length === 0) {
            this.pushToast("warning", "Belum ada animasi untuk diexport");
            return;
        }
        const payload = exportBedrockAnimationJson(this.animations);
        const base = makeSafeFileName(
            this.activeGeometryIdentifier.replace(/^geometry\./i, "") || "model"
        );
        downloadJsonFile(payload, `${base}.animation.json`);
        this.pushToast("success", `Export selesai (${base}.animation.json)`);
    }

    // === UNDO / REDO ===

    public async undo(): Promise<void> {
        const kind = this.undoLedger[this.undoLedger.length - 1];
        if (!kind) return;
        if (kind === "paint") {
            if (this.undoPaintInternal()) {
                this.undoLedger.pop();
                this.redoLedger.push("paint");
                this.syncHistoryCounts();
            }
            return;
        }
        const entry = this.undoHistory.undo();
        if (!entry) return;
        this.undoLedger.pop();
        this.redoLedger.push("model");
        this.syncHistoryCounts();
        this.modelData = deepClone(entry.before.doc);
        this.activeGeometryIndex = entry.before.activeGeometryIndex;
        await this.rebuildViewportFromDocument({
            preserveCamera: true,
            selection: entry.before.selection ? deepClone(entry.before.selection) : null,
            boneScales: entry.before.boneScales,
        });
        this.scheduleLiveSync({ immediate: true });
    }

    public async redo(): Promise<void> {
        const kind = this.redoLedger[this.redoLedger.length - 1];
        if (!kind) return;
        if (kind === "paint") {
            if (this.redoPaintInternal()) {
                this.redoLedger.pop();
                this.undoLedger.push("paint");
                this.syncHistoryCounts();
            }
            return;
        }
        const entry = this.undoHistory.redo();
        if (!entry) return;
        this.redoLedger.pop();
        this.undoLedger.push("model");
        this.syncHistoryCounts();
        this.modelData = deepClone(entry.after.doc);
        this.activeGeometryIndex = entry.after.activeGeometryIndex;
        await this.rebuildViewportFromDocument({
            preserveCamera: true,
            selection: entry.after.selection ? deepClone(entry.after.selection) : null,
            boneScales: entry.after.boneScales,
        });
        this.scheduleLiveSync({ immediate: true });
    }

    // === VIEWPORT TOOLS ===

    public setPickMode(mode: PickMode): void {
        this.pickMode = mode;
        this.engine?.setPickMode(mode);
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
        const baseName = makeSafeFileName(this.loadedJsonName.replace(/\.bbmodel$/i, ""));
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
            this.activeGeometryIndex = geoIndex;
            this.hiddenBones = {};
            if (!remoteSync) {
                this.clearAllHistories();
                this.setPickMode("bone");
            }
            await this.rebuildViewportFromDocument({
                preserveCamera: remoteSync,
                selection: remoteSync ? this.selection : null,
                boneScales: {},
            });
            if (Array.isArray(data.bones) && data.bones.length > 0 && this.engine) {
                this.engine.applyBoneTransforms(data.bones, true);
                this.refreshSelectedValues();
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
            this.refreshSelectedValues();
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
                this.refreshSelectedValues();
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

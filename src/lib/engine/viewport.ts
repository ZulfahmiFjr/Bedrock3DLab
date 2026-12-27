import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { BonePoseDelta } from "../types/animation";
import type {
    BedrockBone,
    BedrockCube,
    BedrockGeometry,
    BoneTransformValues,
    SelectionTarget,
    SerializedBoneTransform,
    Vec3,
} from "../types/bedrock";
import type {
    AxisProjection,
    AxisSnapTarget,
    CameraProjection,
    PickMode,
    ShadingMode,
    TransformSpace,
    TransformTool,
} from "../types/workbench";
import { cleanNumber, normalizeDegrees } from "../bedrock/exporter";
import {
    buildBedrockModel,
    buildCubeRecord,
    type CubeNodeRecord,
    disposeObjectTree,
    getCubeAnchorPivotBedrock,
} from "./builder";
import { setBedrockMaterialHighlight, updateBedrockMaterialMode } from "./shaders";

export interface CubeGizmoDelta {
    boneName: string;
    cubeId: string;
    origin: Vec3;
    size: Vec3;
    pivot?: Vec3;
    rotation?: Vec3;
    finalize: boolean;
}

export interface ViewportCallbacks {
    onSelectTarget: (target: SelectionTarget | null) => void;
    onBoneTransformStart: (boneName: string) => void;
    onBoneTransformChange: (boneName: string, immediate: boolean) => void;
    onCubeTransformStart: (boneName: string, cubeId: string) => void;
    onCubeTransformChange: (delta: CubeGizmoDelta) => void;
    onCameraProjections: (axes: AxisProjection[]) => void;
    onPaint3DStart?: (u: number, v: number) => void;
    onPaint3DMove?: (u: number, v: number) => void;
    onPaint3DEnd?: () => void;
}

const AXIS_DEFS: { id: AxisSnapTarget; label: string; vec: THREE.Vector3; color: string; positive: boolean }[] = [
    { id: "+x", label: "X", vec: new THREE.Vector3(1, 0, 0), color: "#e05555", positive: true },
    { id: "-x", label: "-X", vec: new THREE.Vector3(-1, 0, 0), color: "#e05555", positive: false },
    { id: "+y", label: "Y", vec: new THREE.Vector3(0, 1, 0), color: "#55b864", positive: true },
    { id: "-y", label: "-Y", vec: new THREE.Vector3(0, -1, 0), color: "#55b864", positive: false },
    { id: "+z", label: "Z", vec: new THREE.Vector3(0, 0, 1), color: "#4c8bf5", positive: true },
    { id: "-z", label: "-Z", vec: new THREE.Vector3(0, 0, -1), color: "#4c8bf5", positive: false },
];

export class ViewportEngine {
    private canvas: HTMLCanvasElement;
    private renderer: THREE.WebGLRenderer;
    private scene: THREE.Scene;
    private perspCamera: THREE.PerspectiveCamera;
    private orthoCamera: THREE.OrthographicCamera;
    private activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    private projection: CameraProjection = "perspective";
    private controls: OrbitControls;
    private transformControls: TransformControls;
    private transformHelper: THREE.Object3D;
    private modelContainer: THREE.Group;
    private gridMinor: THREE.GridHelper;
    private gridMajor: THREE.GridHelper;
    private selectionBoxHelper: THREE.BoxHelper | null = null;
    private raycaster = new THREE.Raycaster();
    private pointerNdc = new THREE.Vector2();
    private resizeObserver: ResizeObserver;

    private boneMap = new Map<string, THREE.Group>();
    private cubeMap = new Map<string, CubeNodeRecord>();
    private boneDataMap = new Map<string, BedrockBone>();
    private activeTexture: THREE.Texture | null = null;
    private activeTextureUrl = "";
    private activeCanvasSource: HTMLCanvasElement | null = null;
    private activeCanvasWidth = 0;
    private activeCanvasHeight = 0;
    private texWidth = 64;
    private texHeight = 64;
    private isPainting3D = false;
    private paintPointerId: number | null = null;

    private selection: SelectionTarget | null = null;
    private hoveredBoneName: string | null = null;
    private hoveredCubeId: string | null = null;
    private pickMode: PickMode = "cube";
    private tool: TransformTool = "translate";
    private shadingMode: ShadingMode = "minecraft";
    private snapEnabled = true;
    private gridVisible = true;

    private dragKind: "bone" | "cube" | null = null;
    private cubeDragInit: {
        boneName: string;
        cubeId: string;
        startPos: THREE.Vector3;
        origOrigin: Vec3;
        origSize: Vec3;
        origAnchorPivot: Vec3;
        hadExplicitPivot: boolean;
    } | null = null;
    private lastTransformFingerprint = "";
    private pointerDownPos = { x: 0, y: 0 };

    private rafId: number | null = null;
    private needsRender = false;
    private isDampingActive = false;
    private cameraTween: {
        startTime: number;
        duration: number;
        fromPos: THREE.Vector3;
        toPos: THREE.Vector3;
        fromTarget: THREE.Vector3;
        toTarget: THREE.Vector3;
    } | null = null;
    private defaultCenter = new THREE.Vector3(0, 16, 0);
    private defaultDistance = 52;
    private disposed = false;
    private callbacks: ViewportCallbacks;

    constructor(canvas: HTMLCanvasElement, callbacks: ViewportCallbacks) {
        this.canvas = canvas;
        this.callbacks = callbacks;

        // matiin preserveDrawingBuffer biar hemat GPU, screenshot render frame sinkron sebelum readPixels
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            preserveDrawingBuffer: false,
            powerPreference: "high-performance",
        });
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0f1013);

        const aspect = Math.max(canvas.clientWidth, 1) / Math.max(canvas.clientHeight, 1);
        this.perspCamera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1500);
        this.perspCamera.position.set(28, 30, -40);
        this.orthoCamera = new THREE.OrthographicCamera(-24 * aspect, 24 * aspect, 24, -24, -500, 1500);
        this.orthoCamera.position.copy(this.perspCamera.position);
        this.activeCamera = this.perspCamera;

        this.controls = new OrbitControls(this.activeCamera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.12;
        this.controls.target.set(0, 14, 0);
        this.controls.update();

        this.gridMinor = new THREE.GridHelper(32, 32, 0x323742, 0x1e2128);
        this.gridMajor = new THREE.GridHelper(160, 10, 0x262a33, 0x17191f);
        this.gridMajor.position.y = -0.01;
        this.scene.add(this.gridMinor);
        this.scene.add(this.gridMajor);

        this.modelContainer = new THREE.Group();
        this.scene.add(this.modelContainer);

        this.transformControls = new TransformControls(this.activeCamera, this.renderer.domElement);
        this.transformControls.setMode("translate");
        this.transformControls.setSpace("local");
        this.applySnapSettings();
        this.transformHelper = this.transformControls.getHelper();
        this.scene.add(this.transformHelper);

        this.bindEvents();
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(this.canvas);
        this.handleResize();
        this.emitAxisProjections();
        this.requestRender();
    }

    private bindEvents(): void {
        this.controls.addEventListener("change", () => {
            this.emitAxisProjections();
            this.requestRender();
        });
        this.controls.addEventListener("start", () => {
            this.cameraTween = null;
            this.isDampingActive = true;
            this.requestRender();
        });
        this.controls.addEventListener("end", () => {
            this.isDampingActive = true;
            this.requestRender();
        });

        this.transformControls.addEventListener("dragging-changed", (event) => {
            this.controls.enabled = !event.value;
            this.requestRender();
        });

        this.transformControls.addEventListener("mouseDown", () => {
            if (!this.selection) return;
            if (this.selection.kind === "bone") {
                this.dragKind = "bone";
                this.callbacks.onBoneTransformStart(this.selection.boneName);
            } else {
                const { boneName, cubeId } = this.selection;
                const rec = this.cubeMap.get(cubeId);
                const boneData = this.boneDataMap.get(boneName);
                const cubeData = boneData?.cubes?.find((c) => c._uid === cubeId);
                if (!rec || !cubeData) return;
                this.dragKind = "cube";
                this.cubeDragInit = {
                    boneName,
                    cubeId,
                    startPos: rec.group.position.clone(),
                    origOrigin: [...cubeData.origin],
                    origSize: [...cubeData.size],
                    origAnchorPivot: getCubeAnchorPivotBedrock(cubeData),
                    hadExplicitPivot: Array.isArray(cubeData.pivot),
                };
                this.callbacks.onCubeTransformStart(boneName, cubeId);
            }
        });

        this.transformControls.addEventListener("objectChange", () => {
            const obj = this.transformControls.object;
            if (!obj) return;
            if (this.tool === "translate" && this.snapEnabled) {
                obj.position.x = Math.round(obj.position.x);
                obj.position.y = Math.round(obj.position.y);
                obj.position.z = Math.round(obj.position.z);
            }
            if (this.selectionBoxHelper) {
                this.selectionBoxHelper.update();
            }
            if (this.dragKind === "cube" && this.cubeDragInit) {
                this.emitCubeGizmoUpdate(obj, false);
                this.requestRender();
                return;
            }
            if (this.dragKind === "bone" || this.selection?.kind === "bone") {
                const fp = `${obj.name}|${cleanNumber(obj.position.x)},${cleanNumber(obj.position.y)},${cleanNumber(obj.position.z)}|${cleanNumber(obj.quaternion.x)},${cleanNumber(obj.quaternion.y)},${cleanNumber(obj.quaternion.z)},${cleanNumber(obj.quaternion.w)}|${cleanNumber(obj.scale.x)},${cleanNumber(obj.scale.y)},${cleanNumber(obj.scale.z)}`;
                if (fp !== this.lastTransformFingerprint) {
                    this.lastTransformFingerprint = fp;
                    this.callbacks.onBoneTransformChange(obj.name, false);
                }
            }
            this.requestRender();
        });

        this.transformControls.addEventListener("mouseUp", () => {
            const obj = this.transformControls.object;
            if (this.dragKind === "cube" && this.cubeDragInit && obj) {
                this.emitCubeGizmoUpdate(obj, true);
                this.cubeDragInit = null;
                this.dragKind = null;
                this.requestRender();
                return;
            }
            if (this.dragKind === "bone" && obj) {
                this.lastTransformFingerprint = "";
                this.callbacks.onBoneTransformChange(obj.name, true);
            }
            this.dragKind = null;
            this.requestRender();
        });

        this.canvas.addEventListener("pointerdown", this.onPointerDown, { capture: true });
        this.canvas.addEventListener("pointerup", this.onPointerUp);
        this.canvas.addEventListener("pointercancel", this.onPointerUp);
        this.canvas.addEventListener("pointermove", this.onPointerMove);
        this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    }

    private emitCubeGizmoUpdate(obj: THREE.Object3D, finalize: boolean): void {
        if (!this.cubeDragInit) return;
        const init = this.cubeDragInit;
        const dxThree = obj.position.x - init.startPos.x;
        const dyThree = obj.position.y - init.startPos.y;
        const dzThree = obj.position.z - init.startPos.z;
        const deltaBedrock: Vec3 = [cleanNumber(-dxThree), cleanNumber(dyThree), cleanNumber(dzThree)];

        let nextOrigin: Vec3 = [
            cleanNumber(init.origOrigin[0] + deltaBedrock[0]),
            cleanNumber(init.origOrigin[1] + deltaBedrock[1]),
            cleanNumber(init.origOrigin[2] + deltaBedrock[2]),
        ];
        let nextSize: Vec3 = [...init.origSize];
        let nextPivot: Vec3 | undefined = init.hadExplicitPivot
            ? [
                  cleanNumber(init.origAnchorPivot[0] + deltaBedrock[0]),
                  cleanNumber(init.origAnchorPivot[1] + deltaBedrock[1]),
                  cleanNumber(init.origAnchorPivot[2] + deltaBedrock[2]),
              ]
            : undefined;

        const sx = obj.scale.x;
        const sy = obj.scale.y;
        const sz = obj.scale.z;
        const hasScale =
            Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4 || Math.abs(sz - 1) > 1e-4;
        if (hasScale) {
            const [px, py, pz] = init.origAnchorPivot;
            const x0 = px + (init.origOrigin[0] - px) * sx;
            const x1 = px + (init.origOrigin[0] + init.origSize[0] - px) * sx;
            const y0 = py + (init.origOrigin[1] - py) * sy;
            const y1 = py + (init.origOrigin[1] + init.origSize[1] - py) * sy;
            const z0 = pz + (init.origOrigin[2] - pz) * sz;
            const z1 = pz + (init.origOrigin[2] + init.origSize[2] - pz) * sz;
            nextOrigin = [
                cleanNumber(Math.min(x0, x1) + deltaBedrock[0]),
                cleanNumber(Math.min(y0, y1) + deltaBedrock[1]),
                cleanNumber(Math.min(z0, z1) + deltaBedrock[2]),
            ];
            nextSize = [
                cleanNumber(Math.max(0.01, Math.abs(x1 - x0))),
                cleanNumber(Math.max(0.01, Math.abs(y1 - y0))),
                cleanNumber(Math.max(0.01, Math.abs(z1 - z0))),
            ];
        }

        const rot: Vec3 = [
            normalizeDegrees(-THREE.MathUtils.radToDeg(obj.rotation.x)),
            normalizeDegrees(-THREE.MathUtils.radToDeg(obj.rotation.y)),
            normalizeDegrees(THREE.MathUtils.radToDeg(obj.rotation.z)),
        ];
        const hasRot = rot.some((v) => Math.abs(v) > 0.001);
        if (hasRot && !nextPivot) {
            nextPivot = [
                cleanNumber(init.origAnchorPivot[0] + deltaBedrock[0]),
                cleanNumber(init.origAnchorPivot[1] + deltaBedrock[1]),
                cleanNumber(init.origAnchorPivot[2] + deltaBedrock[2]),
            ];
        }
        this.callbacks.onCubeTransformChange({
            boneName: init.boneName,
            cubeId: init.cubeId,
            origin: nextOrigin,
            size: nextSize,
            pivot: nextPivot,
            rotation: hasRot ? rot : undefined,
            finalize,
        });
    }

    private finishPaint3D(): void {
        if (!this.isPainting3D) return;
        this.isPainting3D = false;
        if (this.paintPointerId !== null && this.canvas.hasPointerCapture(this.paintPointerId)) {
            this.canvas.releasePointerCapture(this.paintPointerId);
        }
        this.paintPointerId = null;
        this.controls.enabled = true;
        this.callbacks.onPaint3DEnd?.();
    }

    private onPointerDown = (event: PointerEvent): void => {
        if (this.tool === "paint") {
            // kalo jari kedua nyentuh pas ngecat di hp, stop ngecat biar OrbitControls bisa pinch zoom
            if (!event.isPrimary) {
                this.finishPaint3D();
                return;
            }
            if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey) {
                const uvHit = this.pickSurfaceUvAt(event.clientX, event.clientY);
                if (uvHit) {
                    event.stopPropagation();
                    this.isPainting3D = true;
                    this.paintPointerId = event.pointerId;
                    this.controls.enabled = false;
                    try {
                        this.canvas.setPointerCapture(event.pointerId);
                    } catch {
                        // abaikan kalo pointer capture ga didukung
                    }
                    this.callbacks.onPaint3DStart?.(uvHit.x, uvHit.y);
                    return;
                }
            }
        }
        this.pointerDownPos = { x: event.clientX, y: event.clientY };
    };

    private onPointerUp = (event: PointerEvent): void => {
        if (this.isPainting3D) {
            this.finishPaint3D();
            return;
        }
        if (this.tool === "paint") return;
        if (event.button !== 0 || this.transformControls.dragging) return;
        const dx = event.clientX - this.pointerDownPos.x;
        const dy = event.clientY - this.pointerDownPos.y;
        // cuma pilih target pas klik pendek, bukan pas selesai orbit kamera
        if (dx * dx + dy * dy > 25) return;
        const hit = this.pickTargetAt(event.clientX, event.clientY);
        this.selectTarget(hit);
    };

    private onPointerMove = (event: PointerEvent): void => {
        if (this.isPainting3D) {
            const uvHit = this.pickSurfaceUvAt(event.clientX, event.clientY);
            if (uvHit) {
                this.callbacks.onPaint3DMove?.(uvHit.x, uvHit.y);
            }
            return;
        }
        if (this.tool === "paint") {
            if (event.buttons === 0) {
                const uvHit = this.pickSurfaceUvAt(event.clientX, event.clientY);
                this.canvas.style.cursor = uvHit ? "crosshair" : "grab";
            }
            return;
        }
        if (event.buttons !== 0 || this.transformControls.dragging) return;
        const hit = this.pickTargetAt(event.clientX, event.clientY);
        const nextBone = hit?.kind === "bone" ? hit.boneName : null;
        const nextCube = hit?.kind === "cube" ? hit.cubeId : null;
        if (nextBone !== this.hoveredBoneName || nextCube !== this.hoveredCubeId) {
            this.hoveredBoneName = nextBone;
            this.hoveredCubeId = nextCube;
            this.refreshMaterialHighlights();
            this.canvas.style.cursor = hit ? "pointer" : "default";
            this.requestRender();
        }
    };

    private onPointerLeave = (): void => {
        if (this.hoveredBoneName !== null || this.hoveredCubeId !== null) {
            this.hoveredBoneName = null;
            this.hoveredCubeId = null;
            this.refreshMaterialHighlights();
            this.canvas.style.cursor = "default";
            this.requestRender();
        }
    };

    private pickSurfaceUvAt(clientX: number, clientY: number): THREE.Vector2 | null {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
        const hits = this.raycaster.intersectObjects(this.modelContainer.children, true);
        for (const hit of hits) {
            if (!hit.uv) continue;
            let curr: THREE.Object3D | null = hit.object;
            let hidden = false;
            while (curr && curr !== this.modelContainer) {
                if (!curr.visible) {
                    hidden = true;
                    break;
                }
                curr = curr.parent;
            }
            if (hidden) continue;
            return hit.uv;
        }
        return null;
    }

    private pickTargetAt(clientX: number, clientY: number): SelectionTarget | null {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
        const hits = this.raycaster.intersectObjects(this.modelContainer.children, true);
        for (const hit of hits) {
            let curr: THREE.Object3D | null = hit.object;
            let hidden = false;
            while (curr && curr !== this.modelContainer) {
                if (!curr.visible) {
                    hidden = true;
                    break;
                }
                curr = curr.parent;
            }
            if (hidden) continue;
            const boneName = hit.object.userData?.boneName as string | undefined;
            const cubeId = hit.object.userData?.cubeId as string | undefined;
            if (!boneName || !this.boneMap.has(boneName)) continue;
            if (this.pickMode === "cube" && cubeId && this.cubeMap.has(cubeId)) {
                return { kind: "cube", boneName, cubeId };
            }
            return { kind: "bone", boneName };
        }
        return null;
    }

    private handleResize(): void {
        const width = Math.max(this.canvas.clientWidth, 1);
        const height = Math.max(this.canvas.clientHeight, 1);
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        this.renderer.setPixelRatio(pixelRatio);
        const targetW = Math.floor(width * pixelRatio);
        const targetH = Math.floor(height * pixelRatio);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.renderer.setSize(width, height, false);
        }
        const aspect = width / height;
        this.perspCamera.aspect = aspect;
        this.perspCamera.updateProjectionMatrix();
        this.updateOrthoFrustum(aspect);
        this.requestRender();
    }

    private updateOrthoFrustum(aspect: number): void {
        const dist = this.activeCamera.position.distanceTo(this.controls.target);
        const halfH = Math.max(dist * Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov * 0.5)), 4);
        this.orthoCamera.left = -halfH * aspect;
        this.orthoCamera.right = halfH * aspect;
        this.orthoCamera.top = halfH;
        this.orthoCamera.bottom = -halfH;
        this.orthoCamera.updateProjectionMatrix();
    }

    private applySnapSettings(): void {
        if (this.snapEnabled) {
            this.transformControls.setTranslationSnap(1);
            this.transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
            this.transformControls.setScaleSnap(0.1);
        } else {
            this.transformControls.setTranslationSnap(null);
            this.transformControls.setRotationSnap(null);
            this.transformControls.setScaleSnap(null);
        }
    }

    private refreshMaterialHighlights(): void {
        for (const rec of this.cubeMap.values()) {
            if (this.tool === "paint") {
                setBedrockMaterialHighlight(rec.material, 0.0);
                continue;
            }
            const isSelectedCube = this.selection?.kind === "cube" && this.selection.cubeId === rec.cubeId;
            const isSelectedBone = this.selection?.kind === "bone" && this.selection.boneName === rec.boneName;
            const isHovered =
                rec.cubeId === this.hoveredCubeId || rec.boneName === this.hoveredBoneName;
            const amount = isSelectedCube ? 0.28 : isSelectedBone ? 0.22 : isHovered ? 0.13 : 0.0;
            setBedrockMaterialHighlight(rec.material, amount);
        }
    }

    private emitAxisProjections(): void {
        // proyeksikan 6 sumbu dunia ke ruang kamera buat gizmo SVG interaktif
        const invQuat = this.activeCamera.quaternion.clone().invert();
        const items: AxisProjection[] = AXIS_DEFS.map((axis) => {
            const v = axis.vec.clone().applyQuaternion(invQuat);
            return {
                id: axis.id,
                label: axis.label,
                x: v.x,
                y: -v.y,
                z: v.z,
                color: axis.color,
                positive: axis.positive,
            };
        });
        items.sort((a, b) => a.z - b.z);
        this.callbacks.onCameraProjections(items);
    }

    public requestRender(): void {
        if (this.disposed) return;
        this.needsRender = true;
        if (this.rafId === null) {
            this.rafId = requestAnimationFrame(this.renderFrame);
        }
    }

    private renderFrame = (now: number): void => {
        this.rafId = null;
        if (this.disposed) return;
        let keepLooping = false;

        if (this.cameraTween) {
            const t = Math.min((now - this.cameraTween.startTime) / this.cameraTween.duration, 1);
            const eased = 1 - Math.pow(1 - t, 3);
            this.activeCamera.position.lerpVectors(this.cameraTween.fromPos, this.cameraTween.toPos, eased);
            this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, eased);
            this.activeCamera.lookAt(this.controls.target);
            if (this.projection === "orthographic") {
                const aspect = Math.max(this.canvas.clientWidth, 1) / Math.max(this.canvas.clientHeight, 1);
                this.updateOrthoFrustum(aspect);
            }
            this.emitAxisProjections();
            if (t < 1) {
                keepLooping = true;
            } else {
                this.cameraTween = null;
            }
            this.needsRender = true;
        }

        if (this.isDampingActive) {
            const prevPos = this.activeCamera.position.clone();
            const prevTarget = this.controls.target.clone();
            this.controls.update();
            const moved =
                prevPos.distanceToSquared(this.activeCamera.position) > 1e-7 ||
                prevTarget.distanceToSquared(this.controls.target) > 1e-7;
            if (moved) {
                keepLooping = true;
                this.needsRender = true;
            } else {
                this.isDampingActive = false;
            }
        }

        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }

        if (this.needsRender) {
            this.needsRender = false;
            this.renderer.render(this.scene, this.activeCamera);
        }

        if (keepLooping) {
            this.rafId = requestAnimationFrame(this.renderFrame);
        }
    };

    public async loadModel(
        geo: BedrockGeometry,
        textureUrl: string,
        options: {
            preserveCamera?: boolean;
            selection?: SelectionTarget | null;
            hiddenBones?: Record<string, boolean>;
            boneScales?: Record<string, Vec3>;
            canvasSource?: HTMLCanvasElement | null;
        } = {}
    ): Promise<void> {
        const canvasSource = options.canvasSource ?? null;
        const reuseTex = Boolean(
            this.activeTexture &&
                (canvasSource
                    ? this.activeCanvasSource === canvasSource &&
                      this.activeCanvasWidth === canvasSource.width &&
                      this.activeCanvasHeight === canvasSource.height
                    : textureUrl === this.activeTextureUrl && !this.activeCanvasSource)
        );
        this.deselectTarget(false);
        disposeObjectTree(this.modelContainer, !reuseTex);
        this.modelContainer.clear();
        this.boneMap.clear();
        this.cubeMap.clear();
        this.boneDataMap.clear();
        this.hoveredBoneName = null;
        this.hoveredCubeId = null;

        const built = await buildBedrockModel({
            parentGroup: this.modelContainer,
            geo,
            textureUrl,
            canvasSource,
            existingTexture: reuseTex ? this.activeTexture : null,
            shadingMode: this.shadingMode,
            isWebGL2: this.renderer.capabilities.isWebGL2,
            boneScales: options.boneScales,
        });
        this.activeTexture = built.texture;
        if (canvasSource) {
            this.activeTexture.needsUpdate = true;
            this.activeCanvasWidth = canvasSource.width;
            this.activeCanvasHeight = canvasSource.height;
        } else {
            this.activeCanvasWidth = 0;
            this.activeCanvasHeight = 0;
        }
        this.activeTextureUrl = textureUrl;
        this.activeCanvasSource = canvasSource;
        this.texWidth = built.texWidth;
        this.texHeight = built.texHeight;
        this.boneMap = built.boneMap;
        this.cubeMap = built.cubeMap;
        this.boneDataMap = built.boneDataMap;

        if (options.hiddenBones) {
            for (const [bName, isHidden] of Object.entries(options.hiddenBones)) {
                const grp = this.boneMap.get(bName);
                if (grp) grp.visible = !isHidden;
            }
        }

        if (!options.preserveCamera) {
            this.frameModel();
        }
        if (options.selection) {
            this.selectTarget(options.selection, false);
        } else {
            this.callbacks.onSelectTarget(null);
        }
        this.requestRender();
    }

    public notifyTexturePainted(): void {
        if (!this.activeTexture) return;
        this.activeTexture.needsUpdate = true;
        this.requestRender();
    }

    public rebindPaintCanvas(canvas: HTMLCanvasElement): void {
        const prev = this.activeTexture;
        const next = new THREE.CanvasTexture(canvas);
        next.colorSpace = THREE.NoColorSpace;
        next.magFilter = THREE.NearestFilter;
        next.minFilter = THREE.NearestFilter;
        next.generateMipmaps = false;
        next.flipY = false;
        next.needsUpdate = true;

        this.activeTexture = next;
        this.activeCanvasSource = canvas;
        this.activeCanvasWidth = canvas.width;
        this.activeCanvasHeight = canvas.height;
        for (const rec of this.cubeMap.values()) {
            if (rec.material.uniforms.uMap) {
                rec.material.uniforms.uMap.value = next;
            }
        }
        if (prev && prev !== next) {
            prev.dispose();
        }
        this.requestRender();
    }

    public updateSingleCubeInPlace(
        boneData: BedrockBone,
        cubeData: BedrockCube,
        cubeIndex: number
    ): void {
        if (!this.activeTexture) return;
        const cubeId = cubeData._uid || `${boneData.name}_${cubeIndex}`;
        const boneGroup = this.boneMap.get(boneData.name);
        const existing = this.cubeMap.get(cubeId);
        if (!boneGroup) return;

        const wasAttached = existing && this.transformControls.object === existing.group;
        if (wasAttached) {
            this.transformControls.detach();
        }
        if (existing) {
            boneGroup.remove(existing.group);
            disposeObjectTree(existing.group, false);
            this.cubeMap.delete(cubeId);
        }

        const nextRec = buildCubeRecord({
            boneData,
            cubeData,
            cubeIndex,
            texture: this.activeTexture,
            texWidth: this.texWidth,
            texHeight: this.texHeight,
            shadingMode: this.shadingMode,
            isWebGL2: this.renderer.capabilities.isWebGL2,
        });
        this.cubeMap.set(cubeId, nextRec);
        boneGroup.add(nextRec.group);
        this.boneDataMap.set(boneData.name, boneData);

        if (this.selection?.kind === "cube" && this.selection.cubeId === cubeId) {
            if (this.tool !== "select" && this.tool !== "paint") {
                this.transformControls.attach(nextRec.group);
            }
            this.rebuildSelectionBox(nextRec.group);
        } else if (this.selection?.kind === "bone" && this.selection.boneName === boneData.name) {
            this.rebuildSelectionBox(boneGroup);
        }
        this.refreshMaterialHighlights();
        this.requestRender();
    }

    private rebuildSelectionBox(target: THREE.Object3D): void {
        if (this.selectionBoxHelper) {
            this.scene.remove(this.selectionBoxHelper);
            this.selectionBoxHelper.dispose();
            this.selectionBoxHelper = null;
        }
        this.selectionBoxHelper = new THREE.BoxHelper(target, 0x4c8bf5);
        this.selectionBoxHelper.visible = this.tool !== "paint";
        this.scene.add(this.selectionBoxHelper);
    }

    public frameModel(): void {
        this.modelContainer.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(this.modelContainer);
        if (box.isEmpty()) {
            this.defaultCenter.set(0, 12, 0);
            this.defaultDistance = 42;
        } else {
            const size = box.getSize(new THREE.Vector3());
            box.getCenter(this.defaultCenter);
            const fov = THREE.MathUtils.degToRad(this.perspCamera.fov);
            const radius = Math.max(size.length() * 0.5, 4);
            this.defaultDistance = (radius / Math.tan(fov * 0.5)) * 1.35;
        }
        const pos = new THREE.Vector3(
            this.defaultCenter.x + this.defaultDistance * 0.58,
            this.defaultCenter.y + this.defaultDistance * 0.42,
            this.defaultCenter.z - this.defaultDistance * 0.78
        );
        this.activeCamera.position.copy(pos);
        this.controls.target.copy(this.defaultCenter);
        this.controls.update();
        if (this.projection === "orthographic") {
            const aspect = Math.max(this.canvas.clientWidth, 1) / Math.max(this.canvas.clientHeight, 1);
            this.updateOrthoFrustum(aspect);
        }
        this.emitAxisProjections();
        this.requestRender();
    }

    public snapCamera(target: AxisSnapTarget): void {
        if (target === "home") {
            const toPos = new THREE.Vector3(
                this.defaultCenter.x + this.defaultDistance * 0.58,
                this.defaultCenter.y + this.defaultDistance * 0.42,
                this.defaultCenter.z - this.defaultDistance * 0.78
            );
            this.animateCameraTo(toPos, this.defaultCenter.clone());
            return;
        }
        const dirMap: Record<Exclude<AxisSnapTarget, "home">, THREE.Vector3> = {
            "+x": new THREE.Vector3(1, 0, 0),
            "-x": new THREE.Vector3(-1, 0, 0),
            "+y": new THREE.Vector3(0, 1, 0.001).normalize(),
            "-y": new THREE.Vector3(0, -1, -0.001).normalize(),
            "+z": new THREE.Vector3(0, 0, 1),
            "-z": new THREE.Vector3(0, 0, -1),
        };
        const dist = Math.max(this.activeCamera.position.distanceTo(this.controls.target), 8);
        const toPos = this.controls.target.clone().addScaledVector(dirMap[target], dist);
        this.animateCameraTo(toPos, this.controls.target.clone());
    }

    public orbitByDelta(deltaX: number, deltaY: number): void {
        this.cameraTween = null;
        const offset = this.activeCamera.position.clone().sub(this.controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta -= deltaX * 0.012;
        spherical.phi = Math.max(0.05, Math.min(Math.PI - 0.05, spherical.phi - deltaY * 0.012));
        offset.setFromSpherical(spherical);
        this.activeCamera.position.copy(this.controls.target).add(offset);
        this.activeCamera.lookAt(this.controls.target);
        this.controls.update();
        this.emitAxisProjections();
        this.requestRender();
    }

    private animateCameraTo(toPos: THREE.Vector3, toTarget: THREE.Vector3): void {
        this.cameraTween = {
            startTime: performance.now(),
            duration: 210,
            fromPos: this.activeCamera.position.clone(),
            toPos,
            fromTarget: this.controls.target.clone(),
            toTarget,
        };
        this.requestRender();
    }

    public setProjection(next: CameraProjection): void {
        if (next === this.projection) return;
        const pos = this.activeCamera.position.clone();
        const target = this.controls.target.clone();
        this.projection = next;
        const aspect = Math.max(this.canvas.clientWidth, 1) / Math.max(this.canvas.clientHeight, 1);
        if (next === "orthographic") {
            this.orthoCamera.position.copy(pos);
            this.orthoCamera.lookAt(target);
            this.activeCamera = this.orthoCamera;
            this.updateOrthoFrustum(aspect);
        } else {
            this.perspCamera.position.copy(pos);
            this.perspCamera.aspect = aspect;
            this.perspCamera.updateProjectionMatrix();
            this.perspCamera.lookAt(target);
            this.activeCamera = this.perspCamera;
        }
        this.controls.object = this.activeCamera;
        this.transformControls.camera = this.activeCamera;
        this.controls.target.copy(target);
        this.controls.update();
        this.emitAxisProjections();
        this.requestRender();
    }

    public setPickMode(mode: PickMode): void {
        this.pickMode = mode;
    }

    public setTool(tool: TransformTool): void {
        if (this.isPainting3D) this.finishPaint3D();
        this.tool = tool;
        if (tool === "select" || tool === "paint") {
            this.transformControls.detach();
        } else {
            this.transformControls.setMode(tool);
            this.attachGizmoToSelection();
        }
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.visible = tool !== "paint";
        }
        this.canvas.style.cursor = tool === "paint" ? "crosshair" : "default";
        this.refreshMaterialHighlights();
        this.requestRender();
    }

    private attachGizmoToSelection(): void {
        if (!this.selection || this.tool === "select" || this.tool === "paint") {
            this.transformControls.detach();
            return;
        }
        if (this.selection.kind === "bone") {
            const grp = this.boneMap.get(this.selection.boneName);
            if (grp) this.transformControls.attach(grp);
        } else {
            const rec = this.cubeMap.get(this.selection.cubeId);
            if (rec) this.transformControls.attach(rec.group);
        }
    }

    public setSpace(space: TransformSpace): void {
        this.transformControls.setSpace(space);
        this.requestRender();
    }

    public setSnapEnabled(enabled: boolean): void {
        this.snapEnabled = enabled;
        this.applySnapSettings();
    }

    public setGridVisible(visible: boolean): void {
        this.gridVisible = visible;
        this.gridMinor.visible = visible;
        this.gridMajor.visible = visible;
        this.requestRender();
    }

    public setShadingMode(mode: ShadingMode): void {
        this.shadingMode = mode;
        for (const rec of this.cubeMap.values()) {
            updateBedrockMaterialMode(rec.material, mode);
        }
        this.requestRender();
    }

    public selectTarget(target: SelectionTarget | null, notify = true): void {
        if (!target) {
            this.deselectTarget(notify);
            return;
        }
        if (target.kind === "bone") {
            const group = this.boneMap.get(target.boneName);
            if (!group) {
                this.deselectTarget(notify);
                return;
            }
            this.selection = target;
            this.attachGizmoToSelection();
            this.rebuildSelectionBox(group);
        } else {
            const rec = this.cubeMap.get(target.cubeId);
            if (!rec) {
                this.deselectTarget(notify);
                return;
            }
            this.selection = { kind: "cube", boneName: rec.boneName, cubeId: rec.cubeId };
            this.attachGizmoToSelection();
            this.rebuildSelectionBox(rec.group);
        }
        this.refreshMaterialHighlights();
        if (notify) this.callbacks.onSelectTarget(this.selection);
        this.requestRender();
    }

    public deselectTarget(notify = true): void {
        this.transformControls.detach();
        this.selection = null;
        if (this.selectionBoxHelper) {
            this.scene.remove(this.selectionBoxHelper);
            this.selectionBoxHelper.dispose();
            this.selectionBoxHelper = null;
        }
        this.refreshMaterialHighlights();
        if (notify) this.callbacks.onSelectTarget(null);
        this.requestRender();
    }

    public setBoneVisible(boneName: string, visible: boolean): void {
        const group = this.boneMap.get(boneName);
        if (!group) return;
        group.visible = visible;
        this.requestRender();
    }

    public getBoneMap(): Map<string, THREE.Group> {
        return this.boneMap;
    }

    public getBoneScales(): Record<string, Vec3> {
        const scales: Record<string, Vec3> = {};
        for (const [name, grp] of this.boneMap.entries()) {
            if (
                Math.abs(grp.scale.x - 1) > 1e-4 ||
                Math.abs(grp.scale.y - 1) > 1e-4 ||
                Math.abs(grp.scale.z - 1) > 1e-4
            ) {
                scales[name] = [cleanNumber(grp.scale.x), cleanNumber(grp.scale.y), cleanNumber(grp.scale.z)];
            }
        }
        return scales;
    }

    public getBoneTransformValues(boneName: string): BoneTransformValues | null {
        const group = this.boneMap.get(boneName);
        const data = this.boneDataMap.get(boneName);
        if (!group || !data) return null;
        return {
            position: [
                cleanNumber(group.position.x, 3),
                cleanNumber(group.position.y, 3),
                cleanNumber(group.position.z, 3),
            ],
            rotationDeg: [
                normalizeDegrees(-THREE.MathUtils.radToDeg(group.rotation.x)),
                normalizeDegrees(-THREE.MathUtils.radToDeg(group.rotation.y)),
                normalizeDegrees(THREE.MathUtils.radToDeg(group.rotation.z)),
            ],
            scale: [
                cleanNumber(group.scale.x, 3),
                cleanNumber(group.scale.y, 3),
                cleanNumber(group.scale.z, 3),
            ],
            bedrockPivot: [...(data.pivot || [0, 0, 0])],
            cubeCount: Array.isArray(data.cubes) ? data.cubes.length : 0,
            parent: data.parent ?? null,
            mirror: Boolean(data.mirror),
        };
    }

    public setBoneNumericProperty(
        boneName: string,
        prop: "position" | "rotationDeg" | "scale",
        axis: 0 | 1 | 2,
        value: number
    ): void {
        const group = this.boneMap.get(boneName);
        if (!group || !Number.isFinite(value)) return;
        if (prop === "position") {
            const arr: Vec3 = [group.position.x, group.position.y, group.position.z];
            arr[axis] = value;
            group.position.set(arr[0], arr[1], arr[2]);
        } else if (prop === "rotationDeg") {
            const deg: Vec3 = [
                -THREE.MathUtils.radToDeg(group.rotation.x),
                -THREE.MathUtils.radToDeg(group.rotation.y),
                THREE.MathUtils.radToDeg(group.rotation.z),
            ];
            deg[axis] = value;
            group.rotation.order = "ZYX";
            group.rotation.set(
                THREE.MathUtils.degToRad(-deg[0]),
                THREE.MathUtils.degToRad(-deg[1]),
                THREE.MathUtils.degToRad(deg[2])
            );
        } else {
            const arr: Vec3 = [group.scale.x, group.scale.y, group.scale.z];
            arr[axis] = Math.max(0.01, value);
            group.scale.set(arr[0], arr[1], arr[2]);
        }
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }
        this.requestRender();
    }

    public resetBoneTransform(boneName: string): boolean {
        const group = this.boneMap.get(boneName);
        if (!group) return false;
        const initPos = group.userData.initialPosition as THREE.Vector3 | undefined;
        const initRot = group.userData.initialRotation as THREE.Euler | undefined;
        if (initPos) {
            group.position.copy(initPos);
        }
        if (initRot) {
            group.rotation.copy(initRot);
        } else {
            group.rotation.set(0, 0, 0);
        }
        group.scale.set(1, 1, 1);
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }
        this.requestRender();
        return true;
    }

    public resetAllBonesToBindPose(): void {
        for (const group of this.boneMap.values()) {
            const initPos = group.userData.initialPosition as THREE.Vector3 | undefined;
            const initRot = group.userData.initialRotation as THREE.Euler | undefined;
            if (initPos) group.position.copy(initPos);
            if (initRot) group.rotation.copy(initRot);
            else group.rotation.set(0, 0, 0);
            group.scale.set(1, 1, 1);
        }
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }
        this.requestRender();
    }

    public applyAnimationPose(poseMap: Record<string, BonePoseDelta>): void {
        for (const [boneName, group] of this.boneMap.entries()) {
            const initPos = group.userData.initialPosition as THREE.Vector3 | undefined;
            const boneData = this.boneDataMap.get(boneName);
            const bindRot = boneData?.rotation || [0, 0, 0];
            const delta = poseMap[boneName];

            if (initPos) {
                if (delta?.position) {
                    group.position.set(
                        initPos.x - delta.position[0],
                        initPos.y + delta.position[1],
                        initPos.z + delta.position[2]
                    );
                } else {
                    group.position.copy(initPos);
                }
            }

            const rx = bindRot[0] + (delta?.rotation?.[0] ?? 0);
            const ry = bindRot[1] + (delta?.rotation?.[1] ?? 0);
            const rz = bindRot[2] + (delta?.rotation?.[2] ?? 0);
            group.rotation.order = "ZYX";
            group.rotation.set(
                THREE.MathUtils.degToRad(-rx),
                THREE.MathUtils.degToRad(-ry),
                THREE.MathUtils.degToRad(rz)
            );

            if (delta?.scale) {
                group.scale.set(
                    Math.max(0.001, delta.scale[0]),
                    Math.max(0.001, delta.scale[1]),
                    Math.max(0.001, delta.scale[2])
                );
            } else {
                group.scale.set(1, 1, 1);
            }
        }
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }
        this.requestRender();
    }

    public getBoneAnimationDelta(
        boneName: string
    ): { position: Vec3; rotation: Vec3; scale: Vec3 } | null {
        const group = this.boneMap.get(boneName);
        const boneData = this.boneDataMap.get(boneName);
        if (!group || !boneData) return null;
        const initPos = (group.userData.initialPosition as THREE.Vector3 | undefined) ?? new THREE.Vector3();
        const bindRot = boneData.rotation || [0, 0, 0];
        const curRotDeg: Vec3 = [
            normalizeDegrees(-THREE.MathUtils.radToDeg(group.rotation.x)),
            normalizeDegrees(-THREE.MathUtils.radToDeg(group.rotation.y)),
            normalizeDegrees(THREE.MathUtils.radToDeg(group.rotation.z)),
        ];
        return {
            position: [
                cleanNumber(-(group.position.x - initPos.x), 3),
                cleanNumber(group.position.y - initPos.y, 3),
                cleanNumber(group.position.z - initPos.z, 3),
            ],
            rotation: [
                cleanNumber(curRotDeg[0] - bindRot[0], 2),
                cleanNumber(curRotDeg[1] - bindRot[1], 2),
                cleanNumber(curRotDeg[2] - bindRot[2], 2),
            ],
            scale: [
                cleanNumber(group.scale.x, 3),
                cleanNumber(group.scale.y, 3),
                cleanNumber(group.scale.z, 3),
            ],
        };
    }

    public serializeBoneTransform(boneName: string): SerializedBoneTransform | null {
        const obj = this.boneMap.get(boneName);
        if (!obj) return null;
        return {
            name: boneName,
            position: [cleanNumber(obj.position.x, 4), cleanNumber(obj.position.y, 4), cleanNumber(obj.position.z, 4)],
            quaternion: [
                cleanNumber(obj.quaternion.x, 5),
                cleanNumber(obj.quaternion.y, 5),
                cleanNumber(obj.quaternion.z, 5),
                cleanNumber(obj.quaternion.w, 5),
            ],
            scale: [cleanNumber(obj.scale.x, 4), cleanNumber(obj.scale.y, 4), cleanNumber(obj.scale.z, 4)],
        };
    }

    public serializeAllBoneTransforms(): SerializedBoneTransform[] {
        const out: SerializedBoneTransform[] = [];
        for (const name of this.boneMap.keys()) {
            const entry = this.serializeBoneTransform(name);
            if (entry) out.push(entry);
        }
        return out;
    }

    public applyBoneTransforms(bones: SerializedBoneTransform[], skipDraggingBone = true): void {
        for (const entry of bones) {
            if (!entry || typeof entry.name !== "string") continue;
            if (skipDraggingBone && this.transformControls.dragging && this.transformControls.object?.name === entry.name) {
                continue;
            }
            const obj = this.boneMap.get(entry.name);
            if (!obj) continue;
            if (Array.isArray(entry.position) && entry.position.length >= 3) {
                obj.position.set(
                    Number.isFinite(Number(entry.position[0])) ? Number(entry.position[0]) : obj.position.x,
                    Number.isFinite(Number(entry.position[1])) ? Number(entry.position[1]) : obj.position.y,
                    Number.isFinite(Number(entry.position[2])) ? Number(entry.position[2]) : obj.position.z
                );
            }
            if (Array.isArray(entry.quaternion) && entry.quaternion.length >= 4) {
                obj.quaternion.set(
                    Number.isFinite(Number(entry.quaternion[0])) ? Number(entry.quaternion[0]) : obj.quaternion.x,
                    Number.isFinite(Number(entry.quaternion[1])) ? Number(entry.quaternion[1]) : obj.quaternion.y,
                    Number.isFinite(Number(entry.quaternion[2])) ? Number(entry.quaternion[2]) : obj.quaternion.z,
                    Number.isFinite(Number(entry.quaternion[3])) ? Number(entry.quaternion[3]) : obj.quaternion.w
                );
            }
            if (Array.isArray(entry.scale) && entry.scale.length >= 3) {
                obj.scale.set(
                    Number.isFinite(Number(entry.scale[0])) ? Number(entry.scale[0]) : obj.scale.x,
                    Number.isFinite(Number(entry.scale[1])) ? Number(entry.scale[1]) : obj.scale.y,
                    Number.isFinite(Number(entry.scale[2])) ? Number(entry.scale[2]) : obj.scale.z
                );
            }
        }
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }
        this.requestRender();
    }

    public takeScreenshot(fileName = "bedrock3dlab_screenshot.png"): boolean {
        const origBg = this.scene.background;
        const origClearCol = this.renderer.getClearColor(new THREE.Color()).clone();
        const origClearAlpha = this.renderer.getClearAlpha();
        const origHelperVis = this.transformHelper.visible;
        const origBoxVis = this.selectionBoxHelper?.visible ?? false;
        const prevSelection = this.selection;
        const prevHoverBone = this.hoveredBoneName;
        const prevHoverCube = this.hoveredCubeId;
        try {
            this.gridMinor.visible = false;
            this.gridMajor.visible = false;
            this.transformHelper.visible = false;
            if (this.selectionBoxHelper) this.selectionBoxHelper.visible = false;
            // bersihin highlight seleksi pas ngambil screenshot biar warna model murni
            this.selection = null;
            this.hoveredBoneName = null;
            this.hoveredCubeId = null;
            this.refreshMaterialHighlights();

            this.scene.background = null;
            this.renderer.setClearColor(0x000000, 0);
            this.renderer.clear(true, true, true);
            this.renderer.render(this.scene, this.activeCamera);

            const gl = this.renderer.getContext();
            const width = gl.drawingBufferWidth;
            const height = gl.drawingBufferHeight;
            const pixels = new Uint8Array(width * height * 4);
            gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

            let top = height;
            let left = width;
            let right = -1;
            let bottom = -1;
            for (let y = 0; y < height; y += 1) {
                for (let x = 0; x < width; x += 1) {
                    if (pixels[(y * width + x) * 4 + 3] > 0) {
                        if (y < top) top = y;
                        if (x < left) left = x;
                        if (x > right) right = x;
                        if (y > bottom) bottom = y;
                    }
                }
            }
            const cropW = right - left + 1;
            const cropH = bottom - top + 1;
            if (cropW <= 0 || cropH <= 0) return false;

            const tempCanvas = document.createElement("canvas");
            tempCanvas.width = width;
            tempCanvas.height = height;
            const clamped = new Uint8ClampedArray(pixels.byteLength);
            clamped.set(pixels);
            tempCanvas.getContext("2d")!.putImageData(new ImageData(clamped, width, height), 0, 0);

            const cropCanvas = document.createElement("canvas");
            cropCanvas.width = cropW;
            cropCanvas.height = cropH;
            const cropCtx = cropCanvas.getContext("2d")!;
            cropCtx.translate(0, cropH);
            cropCtx.scale(1, -1);
            cropCtx.drawImage(tempCanvas, left, top, cropW, cropH, 0, 0, cropW, cropH);

            const link = document.createElement("a");
            link.download = fileName;
            link.href = cropCanvas.toDataURL("image/png");
            link.click();
            return true;
        } finally {
            this.gridMinor.visible = this.gridVisible;
            this.gridMajor.visible = this.gridVisible;
            this.transformHelper.visible = origHelperVis;
            if (this.selectionBoxHelper) this.selectionBoxHelper.visible = origBoxVis;
            this.selection = prevSelection;
            this.hoveredBoneName = prevHoverBone;
            this.hoveredCubeId = prevHoverCube;
            this.refreshMaterialHighlights();
            this.scene.background = origBg;
            this.renderer.setClearColor(origClearCol, origClearAlpha);
            this.requestRender();
        }
    }

    public dispose(): void {
        this.disposed = true;
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.resizeObserver.disconnect();
        this.canvas.removeEventListener("pointerdown", this.onPointerDown, { capture: true });
        this.canvas.removeEventListener("pointerup", this.onPointerUp);
        this.canvas.removeEventListener("pointercancel", this.onPointerUp);
        this.canvas.removeEventListener("pointermove", this.onPointerMove);
        this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
        this.deselectTarget(false);
        disposeObjectTree(this.modelContainer, true);
        this.activeTexture = null;
        this.gridMinor.geometry.dispose();
        (this.gridMinor.material as THREE.Material).dispose();
        this.gridMajor.geometry.dispose();
        (this.gridMajor.material as THREE.Material).dispose();
        this.transformControls.dispose();
        this.controls.dispose();
        this.renderer.dispose();
    }
}

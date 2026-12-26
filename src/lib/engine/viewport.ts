import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type {
    BedrockBone,
    BedrockGeometry,
    BoneTransformValues,
    SerializedBoneTransform,
    Vec3,
} from "../types/bedrock";
import type {
    AxisProjection,
    AxisSnapTarget,
    CameraProjection,
    ShadingMode,
    TransformSpace,
    TransformTool,
} from "../types/workbench";
import { cleanNumber, normalizeDegrees } from "../bedrock/exporter";
import { buildBedrockModel, disposeObjectTree } from "./builder";
import { setBedrockMaterialHighlight, updateBedrockMaterialMode } from "./shaders";
import { cloneTransformSnapshot, type TransformSnapshot, UndoHistory } from "./undo";

export interface ViewportCallbacks {
    onSelectBone: (boneName: string | null) => void;
    onTransformChange: (boneName: string, immediate: boolean) => void;
    onHistoryChange: (undoCount: number, redoCount: number) => void;
    onCameraProjections: (axes: AxisProjection[]) => void;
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
    private boneMaterials = new Map<string, THREE.ShaderMaterial[]>();
    private boneDataMap = new Map<string, BedrockBone>();
    private initialSnapshots = new Map<string, TransformSnapshot>();
    private selectedBoneName: string | null = null;
    private hoveredBoneName: string | null = null;
    private tool: TransformTool = "translate";
    private shadingMode: ShadingMode = "minecraft";
    private snapEnabled = true;
    private gridVisible = true;

    private undoHistory = new UndoHistory();
    private dragStartSnapshot: { boneName: string; before: TransformSnapshot } | null = null;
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
            const fp = `${obj.name}|${cleanNumber(obj.position.x)},${cleanNumber(obj.position.y)},${cleanNumber(obj.position.z)}|${cleanNumber(obj.quaternion.x)},${cleanNumber(obj.quaternion.y)},${cleanNumber(obj.quaternion.z)},${cleanNumber(obj.quaternion.w)}|${cleanNumber(obj.scale.x)},${cleanNumber(obj.scale.y)},${cleanNumber(obj.scale.z)}`;
            if (fp !== this.lastTransformFingerprint) {
                this.lastTransformFingerprint = fp;
                this.callbacks.onTransformChange(obj.name, false);
            }
            this.requestRender();
        });
        this.transformControls.addEventListener("mouseDown", () => {
            const obj = this.transformControls.object;
            if (obj) {
                this.dragStartSnapshot = {
                    boneName: obj.name,
                    before: cloneTransformSnapshot(obj),
                };
            }
        });
        this.transformControls.addEventListener("mouseUp", () => {
            if (!this.dragStartSnapshot) return;
            const obj = this.boneMap.get(this.dragStartSnapshot.boneName);
            if (obj) {
                const after = cloneTransformSnapshot(obj);
                this.undoHistory.push({
                    boneName: obj.name,
                    before: this.dragStartSnapshot.before,
                    after,
                });
                this.lastTransformFingerprint = "";
                this.emitHistory();
                this.callbacks.onTransformChange(obj.name, true);
            }
            this.dragStartSnapshot = null;
            this.requestRender();
        });

        this.canvas.addEventListener("pointerdown", this.onPointerDown);
        this.canvas.addEventListener("pointerup", this.onPointerUp);
        this.canvas.addEventListener("pointermove", this.onPointerMove);
        this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    }

    private onPointerDown = (event: PointerEvent): void => {
        this.pointerDownPos = { x: event.clientX, y: event.clientY };
    };

    private onPointerUp = (event: PointerEvent): void => {
        if (event.button !== 0 || this.transformControls.dragging) return;
        const dx = event.clientX - this.pointerDownPos.x;
        const dy = event.clientY - this.pointerDownPos.y;
        // cuma pilih bone pas klik pendek, bukan pas selesai orbit kamera
        if (dx * dx + dy * dy > 25) return;
        const hitBone = this.pickBoneAt(event.clientX, event.clientY);
        this.selectBone(hitBone);
    };

    private onPointerMove = (event: PointerEvent): void => {
        if (event.buttons !== 0 || this.transformControls.dragging) return;
        const hitBone = this.pickBoneAt(event.clientX, event.clientY);
        if (hitBone !== this.hoveredBoneName) {
            this.hoveredBoneName = hitBone;
            this.refreshMaterialHighlights();
            this.canvas.style.cursor = hitBone ? "pointer" : "default";
            this.requestRender();
        }
    };

    private onPointerLeave = (): void => {
        if (this.hoveredBoneName !== null) {
            this.hoveredBoneName = null;
            this.refreshMaterialHighlights();
            this.canvas.style.cursor = "default";
            this.requestRender();
        }
    };

    private pickBoneAt(clientX: number, clientY: number): string | null {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
        const hits = this.raycaster.intersectObjects(this.modelContainer.children, true);
        for (const hit of hits) {
            if (!hit.object.visible) continue;
            let curr: THREE.Object3D | null = hit.object;
            while (curr && curr !== this.modelContainer) {
                if (typeof curr.userData?.boneName === "string" && this.boneMap.has(curr.userData.boneName)) {
                    return curr.userData.boneName;
                }
                curr = curr.parent;
            }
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
        for (const [boneName, mats] of this.boneMaterials.entries()) {
            const amount =
                boneName === this.selectedBoneName
                    ? 0.24
                    : boneName === this.hoveredBoneName
                    ? 0.14
                    : 0.0;
            for (const mat of mats) {
                setBedrockMaterialHighlight(mat, amount);
            }
        }
    }

    private emitHistory(): void {
        this.callbacks.onHistoryChange(this.undoHistory.undoCount, this.undoHistory.redoCount);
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
            preserveSelection?: boolean;
            preserveUndo?: boolean;
        } = {}
    ): Promise<void> {
        const prevSelected = options.preserveSelection ? this.selectedBoneName : null;
        this.deselectBone(false);
        disposeObjectTree(this.modelContainer);
        this.modelContainer.clear();
        this.boneMap.clear();
        this.boneMaterials.clear();
        this.boneDataMap.clear();
        this.initialSnapshots.clear();
        this.hoveredBoneName = null;
        if (!options.preserveUndo) {
            this.undoHistory.clear();
            this.emitHistory();
        }

        const built = await buildBedrockModel({
            parentGroup: this.modelContainer,
            geo,
            textureUrl,
            shadingMode: this.shadingMode,
            isWebGL2: this.renderer.capabilities.isWebGL2,
        });
        this.boneMap = built.boneMap;
        this.boneMaterials = built.boneMaterials;
        this.boneDataMap = built.boneDataMap;
        for (const [name, group] of this.boneMap.entries()) {
            this.initialSnapshots.set(name, cloneTransformSnapshot(group));
        }

        if (!options.preserveCamera) {
            this.frameModel();
        }
        if (prevSelected && this.boneMap.has(prevSelected)) {
            this.selectBone(prevSelected);
        } else {
            this.callbacks.onSelectBone(null);
        }
        this.requestRender();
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

    public setTool(tool: TransformTool): void {
        this.tool = tool;
        if (tool === "select") {
            this.transformControls.detach();
        } else {
            this.transformControls.setMode(tool);
            if (this.selectedBoneName) {
                const group = this.boneMap.get(this.selectedBoneName);
                if (group) this.transformControls.attach(group);
            }
        }
        this.requestRender();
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
        for (const mats of this.boneMaterials.values()) {
            for (const mat of mats) {
                updateBedrockMaterialMode(mat, mode);
            }
        }
        this.requestRender();
    }

    public selectBone(boneName: string | null): void {
        if (!boneName || !this.boneMap.has(boneName)) {
            this.deselectBone(true);
            return;
        }
        const target = this.boneMap.get(boneName)!;
        this.selectedBoneName = boneName;
        if (this.tool !== "select") {
            this.transformControls.attach(target);
        } else {
            this.transformControls.detach();
        }
        if (this.selectionBoxHelper) {
            this.scene.remove(this.selectionBoxHelper);
            this.selectionBoxHelper.dispose();
            this.selectionBoxHelper = null;
        }
        this.selectionBoxHelper = new THREE.BoxHelper(target, 0x4c8bf5);
        this.scene.add(this.selectionBoxHelper);
        this.refreshMaterialHighlights();
        this.callbacks.onSelectBone(boneName);
        this.requestRender();
    }

    public deselectBone(notify = true): void {
        this.transformControls.detach();
        this.selectedBoneName = null;
        if (this.selectionBoxHelper) {
            this.scene.remove(this.selectionBoxHelper);
            this.selectionBoxHelper.dispose();
            this.selectionBoxHelper = null;
        }
        this.refreshMaterialHighlights();
        if (notify) {
            this.callbacks.onSelectBone(null);
        }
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
        };
    }

    public beginNumericEdit(boneName: string): TransformSnapshot | null {
        const group = this.boneMap.get(boneName);
        return group ? cloneTransformSnapshot(group) : null;
    }

    public setBoneNumericProperty(
        boneName: string,
        prop: "position" | "rotationDeg" | "scale",
        axis: 0 | 1 | 2,
        value: number,
        recordBefore?: TransformSnapshot | null
    ): void {
        const group = this.boneMap.get(boneName);
        if (!group || !Number.isFinite(value)) return;
        const before = recordBefore ?? cloneTransformSnapshot(group);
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
        if (recordBefore === undefined) {
            this.undoHistory.push({ boneName, before, after: cloneTransformSnapshot(group) });
            this.emitHistory();
            this.callbacks.onTransformChange(boneName, true);
        } else {
            this.callbacks.onTransformChange(boneName, false);
        }
        this.requestRender();
    }

    public commitNumericEdit(boneName: string, before: TransformSnapshot | null): void {
        if (!before) return;
        const group = this.boneMap.get(boneName);
        if (!group) return;
        this.undoHistory.push({ boneName, before, after: cloneTransformSnapshot(group) });
        this.emitHistory();
        this.callbacks.onTransformChange(boneName, true);
        this.requestRender();
    }

    public resetBoneTransform(boneName: string): void {
        const group = this.boneMap.get(boneName);
        const initial = this.initialSnapshots.get(boneName);
        if (!group || !initial) return;
        const before = cloneTransformSnapshot(group);
        group.position.copy(initial.position);
        group.quaternion.copy(initial.quaternion);
        group.scale.copy(initial.scale);
        this.undoHistory.push({ boneName, before, after: cloneTransformSnapshot(group) });
        this.emitHistory();
        if (this.selectionBoxHelper) {
            this.selectionBoxHelper.update();
        }
        this.callbacks.onTransformChange(boneName, true);
        this.requestRender();
    }

    public undo(): string | null {
        const bone = this.undoHistory.undo(this.boneMap);
        if (bone) {
            this.emitHistory();
            if (this.selectionBoxHelper) this.selectionBoxHelper.update();
            this.callbacks.onTransformChange(bone, true);
            this.requestRender();
        }
        return bone;
    }

    public redo(): string | null {
        const bone = this.undoHistory.redo(this.boneMap);
        if (bone) {
            this.emitHistory();
            if (this.selectionBoxHelper) this.selectionBoxHelper.update();
            this.callbacks.onTransformChange(bone, true);
            this.requestRender();
        }
        return bone;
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
        const prevSelected = this.selectedBoneName;
        const prevHover = this.hoveredBoneName;
        try {
            this.gridMinor.visible = false;
            this.gridMajor.visible = false;
            this.transformHelper.visible = false;
            if (this.selectionBoxHelper) this.selectionBoxHelper.visible = false;
            // bersihin highlight seleksi pas ngambil screenshot biar warna model murni
            this.selectedBoneName = null;
            this.hoveredBoneName = null;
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
            if (cropW <= 0 || cropH <= 0) {
                return false;
            }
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
            this.selectedBoneName = prevSelected;
            this.hoveredBoneName = prevHover;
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
        this.canvas.removeEventListener("pointerdown", this.onPointerDown);
        this.canvas.removeEventListener("pointerup", this.onPointerUp);
        this.canvas.removeEventListener("pointermove", this.onPointerMove);
        this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
        this.deselectBone(false);
        disposeObjectTree(this.modelContainer);
        this.gridMinor.geometry.dispose();
        (this.gridMinor.material as THREE.Material).dispose();
        this.gridMajor.geometry.dispose();
        (this.gridMajor.material as THREE.Material).dispose();
        this.transformControls.dispose();
        this.controls.dispose();
        this.renderer.dispose();
    }
}

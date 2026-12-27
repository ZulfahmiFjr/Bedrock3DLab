export type TransformTool = "select" | "translate" | "rotate" | "scale" | "paint";
export type TransformSpace = "local" | "world";
export type PickMode = "bone" | "cube";
export type ShadingMode = "minecraft" | "flat" | "solid" | "uv" | "wireframe";
export type CameraProjection = "perspective" | "orthographic";
export type RightTab = "inspector" | "uv" | "relay";
export type AxisSnapTarget = "+x" | "-x" | "+y" | "-y" | "+z" | "-z" | "home";
export type PaintTool = "brush" | "eraser" | "fill" | "eyedropper" | "line" | "rect";
export type UvCanvasMode = "uv" | "paint";

export interface ModelStats {
    boneCount: number;
    cubeCount: number;
    textureWidth: number;
    textureHeight: number;
    uvMode: "box" | "per-face" | "mixed" | "none";
    formatVersion: string;
}

export interface ToastItem {
    id: number;
    kind: "info" | "success" | "warning" | "error";
    message: string;
}

export interface AxisProjection {
    id: AxisSnapTarget;
    label: string;
    x: number;
    y: number;
    z: number;
    color: string;
    positive: boolean;
}

export type OutlinerDragPayload =
    | { kind: "bone"; boneName: string }
    | { kind: "cube"; boneName: string; cubeId: string };

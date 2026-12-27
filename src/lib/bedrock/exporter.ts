import * as THREE from "three";
import type {
    BedrockBone,
    BedrockGeometryDocument,
    BedrockLocator,
    Vec3,
} from "../types/bedrock";
import { stripEditorMetadata } from "./parser";

export function cleanNumber(value: number, precision = 4): number {
    const factor = Math.pow(10, precision);
    const rounded = Math.round(value * factor) / factor;
    return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeDegrees(degrees: number): number {
    const normalized = (((degrees + 180) % 360) + 360) % 360 - 180;
    return cleanNumber(normalized, 3);
}

export function deepClone<T>(value: T): T {
    if (typeof structuredClone === "function") {
        return structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value)) as T;
}

export function makeSafeFileName(value: string): string {
    return String(value || "geometry")
        .replace(/\.json$/i, "")
        .replace(/[^\w.-]+/g, "_");
}

export function downloadJsonFile(data: unknown, fileName: string): void {
    const jsonString = JSON.stringify(data, null, 4);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}

export interface ExportGeometryResult {
    exportedData?: BedrockGeometryDocument;
    activeGeometryIdentifier?: string;
    hasUnsupportedScale?: boolean;
    error?: string;
}

function hasDelta(delta: Vec3): boolean {
    return delta.some((v) => Math.abs(v) > 0.0001);
}

function shiftVec3(vector: Vec3, delta: Vec3): void {
    vector[0] = cleanNumber(vector[0] + delta[0]);
    vector[1] = cleanNumber(vector[1] + delta[1]);
    vector[2] = cleanNumber(vector[2] + delta[2]);
}

function shiftLocators(locators: Record<string, BedrockLocator> | undefined, delta: Vec3): void {
    if (!locators || typeof locators !== "object") return;
    for (const locator of Object.values(locators)) {
        if (Array.isArray(locator)) {
            if (locator.length >= 3) shiftVec3(locator, delta);
        } else if (locator && typeof locator === "object") {
            if (Array.isArray(locator.offset) && locator.offset.length >= 3) {
                shiftVec3(locator.offset, delta);
            }
            if (Array.isArray(locator.pivot) && locator.pivot.length >= 3) {
                shiftVec3(locator.pivot, delta);
            }
        }
    }
}

function shiftBoneGeometryData(bone: BedrockBone, delta: Vec3): void {
    if (!hasDelta(delta)) return;
    if (Array.isArray(bone.cubes)) {
        for (const cube of bone.cubes) {
            if (Array.isArray(cube.origin) && cube.origin.length >= 3) {
                shiftVec3(cube.origin, delta);
            }
            if (Array.isArray(cube.pivot) && cube.pivot.length >= 3) {
                shiftVec3(cube.pivot, delta);
            }
        }
    }
    shiftLocators(bone.locators, delta);
}

function bakeBoneScaleIntoGeometry(bone: BedrockBone, pivot: Vec3, scale: Vec3): void {
    // bake skala bone langsung ke origin sama ukuran cube biar kebaca akurat di Minecraft Bedrock
    const [sx, sy, sz] = scale;
    const [px, py, pz] = pivot;
    if (Array.isArray(bone.cubes)) {
        for (const cube of bone.cubes) {
            if (Array.isArray(cube.origin) && Array.isArray(cube.size)) {
                const x0 = px + (cube.origin[0] - px) * sx;
                const x1 = px + (cube.origin[0] + cube.size[0] - px) * sx;
                const y0 = py + (cube.origin[1] - py) * sy;
                const y1 = py + (cube.origin[1] + cube.size[1] - py) * sy;
                const z0 = pz + (cube.origin[2] - pz) * sz;
                const z1 = pz + (cube.origin[2] + cube.size[2] - pz) * sz;
                cube.origin = [
                    cleanNumber(Math.min(x0, x1)),
                    cleanNumber(Math.min(y0, y1)),
                    cleanNumber(Math.min(z0, z1)),
                ];
                cube.size = [
                    cleanNumber(Math.abs(x1 - x0)),
                    cleanNumber(Math.abs(y1 - y0)),
                    cleanNumber(Math.abs(z1 - z0)),
                ];
            }
            if (Array.isArray(cube.pivot)) {
                cube.pivot = [
                    cleanNumber(px + (cube.pivot[0] - px) * sx),
                    cleanNumber(py + (cube.pivot[1] - py) * sy),
                    cleanNumber(pz + (cube.pivot[2] - pz) * sz),
                ];
            }
        }
    }
    if (bone.locators && typeof bone.locators === "object") {
        for (const locator of Object.values(bone.locators)) {
            if (Array.isArray(locator)) {
                if (locator.length >= 3) {
                    locator[0] = cleanNumber(px + (locator[0] - px) * sx);
                    locator[1] = cleanNumber(py + (locator[1] - py) * sy);
                    locator[2] = cleanNumber(pz + (locator[2] - pz) * sz);
                }
            } else if (locator && typeof locator === "object" && Array.isArray(locator.offset)) {
                locator.offset[0] = cleanNumber(px + (locator.offset[0] - px) * sx);
                locator.offset[1] = cleanNumber(py + (locator.offset[1] - py) * sy);
                locator.offset[2] = cleanNumber(pz + (locator.offset[2] - pz) * sz);
            }
        }
    }
}

export function buildEditedGeometryData(
    modelData: BedrockGeometryDocument | null,
    activeGeometryIndex: number | null,
    activeGeometryIdentifier: string,
    boneMap: Map<string, THREE.Group>,
    options: { bakeScale?: boolean } = {}
): ExportGeometryResult {
    if (!modelData) {
        return { error: "Belum ada file JSON yang dimuat" };
    }
    if (activeGeometryIndex === null) {
        return { error: "Belum ada geometry aktif, pilih model dulu" };
    }
    const geometries = modelData["minecraft:geometry"];
    if (!geometries || !geometries[activeGeometryIndex]) {
        return { error: "Geometry aktif tidak ditemukan" };
    }
    const exportedData = deepClone(modelData);
    const exportedGeo = exportedData["minecraft:geometry"][activeGeometryIndex];
    if (!exportedGeo.bones || exportedGeo.bones.length === 0) {
        return { error: "Geometry aktif tidak memiliki bones" };
    }
    const bonesByName = new Map<string, BedrockBone>();
    const originalPivotByName = new Map<string, Vec3>();
    const exportedPivotCache = new Map<string, Vec3>();
    let hasUnsupportedScale = false;
    for (const bone of exportedGeo.bones) {
        bonesByName.set(bone.name, bone);
        const p = bone.pivot || [0, 0, 0];
        originalPivotByName.set(bone.name, [p[0], p[1], p[2]]);
    }
    const getExportedPivot = (bone: BedrockBone): Vec3 => {
        if (exportedPivotCache.has(bone.name)) {
            return exportedPivotCache.get(bone.name)!;
        }
        const object = boneMap.get(bone.name);
        if (!object) {
            const fallback = originalPivotByName.get(bone.name) || [0, 0, 0];
            const copy: Vec3 = [fallback[0], fallback[1], fallback[2]];
            exportedPivotCache.set(bone.name, copy);
            return copy;
        }
        let pivot: Vec3;
        if (bone.parent && bonesByName.has(bone.parent)) {
            const parentBone = bonesByName.get(bone.parent)!;
            const parentPivot = getExportedPivot(parentBone);
            // kebalikan rumus import parent-child: X dibalik antara ruang ThreeJS sama Bedrock
            pivot = [
                cleanNumber(parentPivot[0] - object.position.x),
                cleanNumber(object.position.y + parentPivot[1]),
                cleanNumber(object.position.z + parentPivot[2]),
            ];
        } else {
            pivot = [
                cleanNumber(-object.position.x),
                cleanNumber(object.position.y),
                cleanNumber(object.position.z),
            ];
        }
        exportedPivotCache.set(bone.name, pivot);
        return pivot;
    };
    for (const bone of exportedGeo.bones) {
        const object = boneMap.get(bone.name);
        if (!object) continue;
        const originalPivot = originalPivotByName.get(bone.name) || [0, 0, 0];
        const exportedPivot = getExportedPivot(bone);
        const pivotDelta: Vec3 = [
            cleanNumber(exportedPivot[0] - originalPivot[0]),
            cleanNumber(exportedPivot[1] - originalPivot[1]),
            cleanNumber(exportedPivot[2] - originalPivot[2]),
        ];
        bone.pivot = exportedPivot;
        shiftBoneGeometryData(bone, pivotDelta);
        const rotation: Vec3 = [
            normalizeDegrees(-THREE.MathUtils.radToDeg(object.rotation.x)),
            normalizeDegrees(-THREE.MathUtils.radToDeg(object.rotation.y)),
            normalizeDegrees(THREE.MathUtils.radToDeg(object.rotation.z)),
        ];
        if (rotation.some((v) => Math.abs(v) > 0.0001)) {
            bone.rotation = rotation;
        } else {
            delete bone.rotation;
        }
        const scaleChanged =
            Math.abs(object.scale.x - 1) > 0.0001 ||
            Math.abs(object.scale.y - 1) > 0.0001 ||
            Math.abs(object.scale.z - 1) > 0.0001;
        if (scaleChanged) {
            if (options.bakeScale) {
                bakeBoneScaleIntoGeometry(bone, exportedPivot, [
                    object.scale.x,
                    object.scale.y,
                    object.scale.z,
                ]);
            } else {
                hasUnsupportedScale = true;
            }
        }
    }
    stripEditorMetadata(exportedData);
    return {
        exportedData,
        activeGeometryIdentifier,
        hasUnsupportedScale,
    };
}

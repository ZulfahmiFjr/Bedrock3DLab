import type {
    BedrockBone,
    BedrockGeometry,
    BedrockGeometryDocument,
    BoneTreeNode,
    Vec3,
} from "../types/bedrock";
import type { ModelStats } from "../types/workbench";

function toVec3(value: unknown, fallback: Vec3 = [0, 0, 0]): Vec3 {
    if (!Array.isArray(value) || value.length < 3) return [...fallback];
    return [
        Number.isFinite(Number(value[0])) ? Number(value[0]) : fallback[0],
        Number.isFinite(Number(value[1])) ? Number(value[1]) : fallback[1],
        Number.isFinite(Number(value[2])) ? Number(value[2]) : fallback[2],
    ];
}

export function normalizeBedrockGeometryJson(parsed: unknown): BedrockGeometryDocument | null {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj["minecraft:geometry"]) && obj["minecraft:geometry"].length > 0) {
        return obj as unknown as BedrockGeometryDocument;
    }
    // konversi format legacy 1_8 atau 1_10 yg key root-nya langsung geometry
    const converted: BedrockGeometry[] = [];
    for (const [key, val] of Object.entries(obj)) {
        if (key === "format_version" || key === "debug" || !val || typeof val !== "object" || Array.isArray(val)) {
            continue;
        }
        const entry = val as Record<string, unknown>;
        if (!Array.isArray(entry.bones) || entry.bones.length === 0) {
            continue;
        }
        converted.push({
            description: {
                identifier: String(key).split(":")[0],
                texture_width: Number(entry.texturewidth ?? entry.texture_width ?? 64) || 64,
                texture_height: Number(entry.textureheight ?? entry.texture_height ?? 64) || 64,
                visible_bounds_width: Number(entry.visible_bounds_width ?? 2) || 2,
                visible_bounds_height: Number(entry.visible_bounds_height ?? 2) || 2,
                visible_bounds_offset: toVec3(entry.visible_bounds_offset, [0, 1, 0]),
            },
            bones: entry.bones as BedrockBone[],
        });
    }
    if (converted.length > 0) {
        return {
            format_version: "1.12.0",
            "minecraft:geometry": converted,
        };
    }
    return null;
}

export function getGeometryIdentifier(geo: BedrockGeometry | null | undefined, index = 0): string {
    return (
        geo?.description?.identifier ||
        geo?.description?.geometry_name ||
        `geometry_${index}`
    );
}

export function buildBoneTree(bones: BedrockBone[]): BoneTreeNode[] {
    const map = new Map<string, BoneTreeNode>();
    for (const bone of bones) {
        map.set(bone.name, {
            name: bone.name,
            parent: bone.parent ?? null,
            depth: 0,
            cubeCount: Array.isArray(bone.cubes) ? bone.cubes.length : 0,
            hasChildren: false,
            pivot: toVec3(bone.pivot, [0, 0, 0]),
            children: [],
        });
    }
    const roots: BoneTreeNode[] = [];
    for (const node of map.values()) {
        if (node.parent && map.has(node.parent) && node.parent !== node.name) {
            const parentNode = map.get(node.parent)!;
            parentNode.children.push(node);
            parentNode.hasChildren = true;
        } else {
            roots.push(node);
        }
    }
    const assignDepth = (nodes: BoneTreeNode[], depth: number, visited: Set<string>) => {
        for (const node of nodes) {
            if (visited.has(node.name)) continue;
            visited.add(node.name);
            node.depth = depth;
            if (node.children.length > 0) {
                assignDepth(node.children, depth + 1, visited);
            }
        }
    };
    assignDepth(roots, 0, new Set());
    return roots;
}

export function computeModelStats(
    geo: BedrockGeometry,
    formatVersion = "1.12.0"
): ModelStats {
    let cubeCount = 0;
    let hasBoxUv = false;
    let hasPerFaceUv = false;
    for (const bone of geo.bones || []) {
        if (!Array.isArray(bone.cubes)) continue;
        cubeCount += bone.cubes.length;
        for (const cube of bone.cubes) {
            if (Array.isArray(cube.uv)) {
                hasBoxUv = true;
            } else if (cube.uv && typeof cube.uv === "object") {
                hasPerFaceUv = true;
            }
        }
    }
    const uvMode =
        hasBoxUv && hasPerFaceUv
            ? "mixed"
            : hasBoxUv
            ? "box"
            : hasPerFaceUv
            ? "per-face"
            : "none";
    return {
        boneCount: geo.bones?.length || 0,
        cubeCount,
        textureWidth: Number(geo.description?.texture_width || geo.texturewidth || 64) || 64,
        textureHeight: Number(geo.description?.texture_height || geo.textureheight || 64) || 64,
        uvMode,
        formatVersion,
    };
}

export function findGeometryIndexForSkinResponse(
    geometries: BedrockGeometry[],
    geometryName?: string,
    skinId?: string
): number {
    if (!Array.isArray(geometries) || geometries.length === 0) {
        throw new Error("Geometry JSON tidak punya minecraft:geometry yang valid");
    }
    const trimmedGeo = String(geometryName || "").trim();
    const trimmedSkin = String(skinId || "").trim();
    const preferred = trimmedGeo
        ? trimmedGeo
        : trimmedSkin.toLowerCase().includes("slim")
        ? "geometry.humanoid.customSlim"
        : "geometry.humanoid.custom";
    const exactIndex = geometries.findIndex((geo) => {
        const id = geo.description?.identifier || "";
        const gName = geo.description?.geometry_name || "";
        return id === preferred || gName === preferred;
    });
    if (exactIndex >= 0) return exactIndex;
    const classicIndex = geometries.findIndex((geo) => {
        const id = geo.description?.identifier || "";
        const gName = geo.description?.geometry_name || "";
        return id === "geometry.humanoid.custom" || gName === "geometry.humanoid.custom";
    });
    if (classicIndex >= 0) return classicIndex;
    const firstNonCape = geometries.findIndex((geo) => {
        const id = geo.description?.identifier || "";
        const gName = geo.description?.geometry_name || "";
        return id !== "geometry.cape" && gName !== "geometry.cape";
    });
    return firstNonCape >= 0 ? firstNonCape : 0;
}

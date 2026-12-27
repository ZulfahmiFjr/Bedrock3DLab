import type {
    BedrockBone,
    BedrockCube,
    BedrockGeometry,
    BedrockGeometryDocument,
    BoneTreeNode,
    CubeTreeNode,
    Vec3,
} from "../types/bedrock";
import type { ModelStats } from "../types/workbench";

let cubeUidCounter = 0;

export function generateCubeUid(): string {
    cubeUidCounter += 1;
    return `c_${Date.now().toString(36)}_${cubeUidCounter}`;
}

export function ensureCubeIds(doc: BedrockGeometryDocument): BedrockGeometryDocument {
    for (const geo of doc["minecraft:geometry"] || []) {
        for (const bone of geo.bones || []) {
            if (!Array.isArray(bone.cubes)) continue;
            bone.cubes.forEach((cube, idx) => {
                if (!cube._uid) {
                    cube._uid = generateCubeUid();
                }
                if (!cube._name) {
                    cube._name = `${bone.name}_cube_${idx + 1}`;
                }
            });
        }
    }
    return doc;
}

export function stripEditorMetadata(doc: BedrockGeometryDocument): BedrockGeometryDocument {
    for (const geo of doc["minecraft:geometry"] || []) {
        for (const bone of geo.bones || []) {
            if (!Array.isArray(bone.cubes)) continue;
            for (const cube of bone.cubes) {
                delete cube._uid;
                delete cube._name;
            }
        }
    }
    return doc;
}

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
        return ensureCubeIds(obj as unknown as BedrockGeometryDocument);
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
        return ensureCubeIds({
            format_version: "1.12.0",
            "minecraft:geometry": converted,
        });
    }
    return null;
}

export function createBlankBedrockProject(): {
    doc: BedrockGeometryDocument;
    textureDataUrl: string;
} {
    // bikin tekstur checker 64x64 polos buat proyek model baru dari nol
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
        for (let y = 0; y < 64; y += 4) {
            for (let x = 0; x < 64; x += 4) {
                ctx.fillStyle = ((x + y) / 4) % 2 === 0 ? "#8e96a6" : "#707887";
                ctx.fillRect(x, y, 4, 4);
            }
        }
    }
    const cube: BedrockCube = {
        _uid: generateCubeUid(),
        _name: "cube_1",
        origin: [-4, 0, -4],
        size: [8, 8, 8],
        uv: [0, 0],
    };
    const doc: BedrockGeometryDocument = {
        format_version: "1.12.0",
        "minecraft:geometry": [
            {
                description: {
                    identifier: "geometry.custom_model",
                    texture_width: 64,
                    texture_height: 64,
                    visible_bounds_width: 2,
                    visible_bounds_height: 2,
                    visible_bounds_offset: [0, 1, 0],
                },
                bones: [
                    {
                        name: "bb_main",
                        pivot: [0, 0, 0],
                        cubes: [cube],
                    },
                ],
            },
        ],
    };
    return { doc, textureDataUrl: canvas.toDataURL("image/png") };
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
        const cubes: CubeTreeNode[] = (bone.cubes || []).map((cube, idx) => ({
            uid: cube._uid || `${bone.name}_${idx}`,
            name: cube._name || `cube_${idx + 1}`,
            boneName: bone.name,
            index: idx,
            size: toVec3(cube.size, [1, 1, 1]),
            origin: toVec3(cube.origin, [0, 0, 0]),
        }));
        map.set(bone.name, {
            name: bone.name,
            parent: bone.parent ?? null,
            depth: 0,
            cubeCount: cubes.length,
            hasChildren: cubes.length > 0,
            pivot: toVec3(bone.pivot, [0, 0, 0]),
            cubes,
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

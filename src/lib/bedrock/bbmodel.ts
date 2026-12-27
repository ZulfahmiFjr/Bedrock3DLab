import type { BedrockAnimationClip } from "../types/animation";
import type {
    BedrockBone,
    BedrockCube,
    BedrockGeometryDocument,
    BedrockPerFaceUv,
    FaceDirection,
    Vec2,
    Vec3,
} from "../types/bedrock";
import { parseBbmodelAnimations } from "../animation/codec";
import { cleanNumber } from "./exporter";

interface BbmodelFace {
    uv?: number[];
    rotation?: number;
    texture?: number | null;
}

interface BbmodelElement {
    uuid: string;
    name?: string;
    type?: string;
    from?: number[];
    to?: number[];
    origin?: number[];
    rotation?: number[];
    position?: number[];
    inflate?: number;
    box_uv?: boolean;
    uv_offset?: number[];
    mirror_uv?: boolean;
    visibility?: boolean;
    export?: boolean;
    faces?: Partial<Record<FaceDirection, BbmodelFace>>;
}

interface BbmodelGroup {
    uuid?: string;
    name?: string;
    origin?: number[];
    rotation?: number[];
    mirror_uv?: boolean;
    visibility?: boolean;
    export?: boolean;
    children?: (string | BbmodelGroup)[];
}

interface BbmodelTexture {
    name?: string;
    source?: string;
    width?: number;
    height?: number;
}

interface BbmodelDocument {
    meta?: {
        format_version?: string;
        model_format?: string;
        box_uv?: boolean;
    };
    name?: string;
    model_identifier?: string;
    resolution?: { width?: number; height?: number };
    visible_box?: number[];
    elements?: BbmodelElement[];
    groups?: BbmodelGroup[];
    outliner?: (string | BbmodelGroup)[];
    textures?: BbmodelTexture[];
}

export interface BbmodelImportResult {
    document: BedrockGeometryDocument;
    embeddedTextureUrl: string | null;
    embeddedTextureName: string | null;
    embeddedAnimations: BedrockAnimationClip[];
    modelName: string;
}

const FACE_DIRS: FaceDirection[] = ["north", "east", "south", "west", "up", "down"];

function safeVec3(arr: unknown, fallback: Vec3 = [0, 0, 0]): Vec3 {
    if (!Array.isArray(arr) || arr.length < 3) return [...fallback];
    return [
        Number.isFinite(Number(arr[0])) ? Number(arr[0]) : fallback[0],
        Number.isFinite(Number(arr[1])) ? Number(arr[1]) : fallback[1],
        Number.isFinite(Number(arr[2])) ? Number(arr[2]) : fallback[2],
    ];
}

function slugifyIdentifier(raw: string): string {
    const clean = String(raw || "custom")
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return clean || "custom";
}

export function isBbmodelDocument(parsed: unknown): boolean {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    const obj = parsed as Record<string, unknown>;
    return (
        Array.isArray(obj.elements) &&
        Array.isArray(obj.outliner) &&
        !Array.isArray(obj["minecraft:geometry"])
    );
}

export function convertBbmodelToBedrockDocument(raw: unknown): BbmodelImportResult {
    const bb = raw as BbmodelDocument;
    const texW = Number(bb.resolution?.width || 64) || 64;
    const texH = Number(bb.resolution?.height || 64) || 64;
    const globalBoxUv = Boolean(bb.meta?.box_uv);

    const elemByUuid = new Map<string, BbmodelElement>();
    for (const el of bb.elements || []) {
        if (el && typeof el.uuid === "string") {
            elemByUuid.set(el.uuid, el);
        }
    }

    // dukung bbmodel v5 yg naro detail group di array bb groups terpisah dari outliner
    const groupByUuid = new Map<string, BbmodelGroup>();
    for (const grp of bb.groups || []) {
        if (grp && typeof grp.uuid === "string") {
            groupByUuid.set(grp.uuid, grp);
        }
    }

    const usedBoneNames = new Set<string>();
    const makeUniqueBoneName = (rawName: string): string => {
        const base = String(rawName || "bone").trim() || "bone";
        if (!usedBoneNames.has(base)) {
            usedBoneNames.add(base);
            return base;
        }
        let i = 1;
        while (usedBoneNames.has(`${base}_${i}`)) i += 1;
        const unique = `${base}_${i}`;
        usedBoneNames.add(unique);
        return unique;
    };

    const convertElementToCube = (el: BbmodelElement, groupMirror: boolean): BedrockCube | null => {
        if (el.export === false || el.visibility === false) return null;
        if (el.type && el.type !== "cube") return null;
        if (!Array.isArray(el.from) || !Array.isArray(el.to)) return null;
        const from = safeVec3(el.from);
        const to = safeVec3(el.to);
        const size: Vec3 = [
            cleanNumber(Math.abs(to[0] - from[0])),
            cleanNumber(Math.abs(to[1] - from[1])),
            cleanNumber(Math.abs(to[2] - from[2])),
        ];
        const minX = Math.min(from[0], to[0]);
        const minY = Math.min(from[1], to[1]);
        const minZ = Math.min(from[2], to[2]);
        // konversi koordinat right-handed Blockbench ke left-handed X-mirrored Bedrock
        const origin: Vec3 = [
            cleanNumber(-(minX + size[0])),
            cleanNumber(minY),
            cleanNumber(minZ),
        ];
        const cube: BedrockCube = {
            _name: el.name || undefined,
            origin,
            size,
        };
        if (typeof el.inflate === "number" && Math.abs(el.inflate) > 1e-5) {
            cube.inflate = cleanNumber(el.inflate);
        }
        const rawRot = safeVec3(el.rotation);
        if (rawRot.some((v) => Math.abs(v) > 1e-5)) {
            const rawPivot = safeVec3(el.origin);
            cube.pivot = [cleanNumber(-rawPivot[0]), cleanNumber(rawPivot[1]), cleanNumber(rawPivot[2])];
            cube.rotation = [cleanNumber(-rawRot[0]), cleanNumber(-rawRot[1]), cleanNumber(rawRot[2])];
        }
        const isBoxUv = el.box_uv !== undefined ? Boolean(el.box_uv) : globalBoxUv;
        if (!isBoxUv && el.faces && typeof el.faces === "object") {
            const perFace: BedrockPerFaceUv = {};
            for (const dir of FACE_DIRS) {
                const f = el.faces[dir];
                if (!f || f.texture === null || !Array.isArray(f.uv) || f.uv.length < 4) continue;
                const [u0, v0, u1, v1] = f.uv.map(Number);
                const w = cleanNumber(u1 - u0);
                const h = cleanNumber(v1 - v0);
                // face up sama down di Bedrock perlu dibalik arah UV-nya sesuai codec resmi Blockbench
                const uvPos: Vec2 =
                    dir === "up" || dir === "down"
                        ? [cleanNumber(u0 + w), cleanNumber(v0 + h)]
                        : [cleanNumber(u0), cleanNumber(v0)];
                const uvSize: Vec2 =
                    dir === "up" || dir === "down"
                        ? [cleanNumber(-w), cleanNumber(-h)]
                        : [w, h];
                const entry: BedrockPerFaceUv[FaceDirection] = { uv: uvPos, uv_size: uvSize };
                if (typeof f.rotation === "number" && f.rotation !== 0) {
                    entry.uv_rotation = f.rotation;
                }
                perFace[dir] = entry;
            }
            cube.uv = perFace;
        } else {
            const offset = Array.isArray(el.uv_offset) ? el.uv_offset : [0, 0];
            cube.uv = [cleanNumber(Number(offset[0]) || 0), cleanNumber(Number(offset[1]) || 0)];
            const elMirror = Boolean(el.mirror_uv);
            if (elMirror !== groupMirror) {
                cube.mirror = elMirror;
            }
        }
        return cube;
    };

    const bones: BedrockBone[] = [];
    const rootLooseCubes: BedrockCube[] = [];
    const rootLocators: Record<string, Vec3> = {};

    for (const node of bb.outliner || []) {
        if (typeof node !== "string") continue;
        const el = elemByUuid.get(node);
        if (!el) continue;
        if (el.type === "locator") {
            const p = safeVec3(el.position ?? el.origin);
            rootLocators[el.name || "locator"] = [cleanNumber(-p[0]), cleanNumber(p[1]), cleanNumber(p[2])];
        } else {
            const cube = convertElementToCube(el, false);
            if (cube) rootLooseCubes.push(cube);
        }
    }

    if (rootLooseCubes.length > 0 || Object.keys(rootLocators).length > 0) {
        const rootBone: BedrockBone = {
            name: makeUniqueBoneName("bb_main"),
            pivot: [0, 0, 0],
        };
        if (rootLooseCubes.length > 0) rootBone.cubes = rootLooseCubes;
        if (Object.keys(rootLocators).length > 0) rootBone.locators = rootLocators;
        bones.push(rootBone);
    }

    const walkGroup = (rawNode: BbmodelGroup, parentBoneName: string | null) => {
        const merged: BbmodelGroup =
            typeof rawNode.uuid === "string" && groupByUuid.has(rawNode.uuid)
                ? { ...groupByUuid.get(rawNode.uuid), ...rawNode, children: rawNode.children ?? groupByUuid.get(rawNode.uuid)?.children }
                : rawNode;
        if (merged.export === false || merged.visibility === false) return;
        const boneName = makeUniqueBoneName(merged.name || "bone");
        const rawOrigin = safeVec3(merged.origin);
        const rawRot = safeVec3(merged.rotation);
        const groupMirror = Boolean(merged.mirror_uv);
        const bone: BedrockBone = {
            name: boneName,
            pivot: [cleanNumber(-rawOrigin[0]), cleanNumber(rawOrigin[1]), cleanNumber(rawOrigin[2])],
        };
        if (parentBoneName) bone.parent = parentBoneName;
        if (rawRot.some((v) => Math.abs(v) > 1e-5)) {
            bone.rotation = [cleanNumber(-rawRot[0]), cleanNumber(-rawRot[1]), cleanNumber(rawRot[2])];
        }
        if (groupMirror && globalBoxUv) {
            bone.mirror = true;
        }
        const cubes: BedrockCube[] = [];
        const locators: Record<string, Vec3> = {};
        const childGroups: BbmodelGroup[] = [];
        for (const ch of merged.children || []) {
            if (typeof ch === "string") {
                const el = elemByUuid.get(ch);
                if (!el) continue;
                if (el.type === "locator") {
                    const p = safeVec3(el.position ?? el.origin);
                    locators[el.name || "locator"] = [cleanNumber(-p[0]), cleanNumber(p[1]), cleanNumber(p[2])];
                } else {
                    const cube = convertElementToCube(el, groupMirror);
                    if (cube) cubes.push(cube);
                }
            } else if (ch && typeof ch === "object") {
                childGroups.push(ch);
            }
        }
        if (cubes.length > 0) bone.cubes = cubes;
        if (Object.keys(locators).length > 0) bone.locators = locators;
        bones.push(bone);
        for (const cg of childGroups) {
            walkGroup(cg, boneName);
        }
    };

    for (const node of bb.outliner || []) {
        if (node && typeof node === "object") {
            walkGroup(node, null);
        }
    }

    const rawId = bb.model_identifier || bb.name || "custom";
    const identifier = rawId.startsWith("geometry.")
        ? rawId
        : `geometry.${slugifyIdentifier(rawId)}`;
    const visBox = Array.isArray(bb.visible_box) ? bb.visible_box : [2, 2, 0];

    let embeddedTextureUrl: string | null = null;
    let embeddedTextureName: string | null = null;
    if (Array.isArray(bb.textures)) {
        const firstTex = bb.textures.find((t) => t && typeof t.source === "string" && t.source.startsWith("data:image/"));
        if (firstTex && firstTex.source) {
            embeddedTextureUrl = firstTex.source;
            embeddedTextureName = firstTex.name || `${slugifyIdentifier(bb.name || "texture")}.png`;
        }
    }

    const hasUvRotation = bones.some((b) =>
        (b.cubes || []).some(
            (c) =>
                c.uv &&
                !Array.isArray(c.uv) &&
                Object.values(c.uv).some((f) => f && typeof f.uv_rotation === "number" && f.uv_rotation !== 0)
        )
    );

    const document: BedrockGeometryDocument = {
        format_version: hasUvRotation ? "1.21.0" : "1.12.0",
        "minecraft:geometry": [
            {
                description: {
                    identifier,
                    texture_width: texW,
                    texture_height: texH,
                    visible_bounds_width: Number(visBox[0]) || 2,
                    visible_bounds_height: Number(visBox[1]) || 2,
                    visible_bounds_offset: [0, Number(visBox[2]) || 1, 0],
                },
                bones,
            },
        ],
    };

    const embeddedAnimations = parseBbmodelAnimations(raw as Record<string, unknown>);

    return {
        document,
        embeddedTextureUrl,
        embeddedTextureName,
        embeddedAnimations,
        modelName: bb.name || identifier,
    };
}

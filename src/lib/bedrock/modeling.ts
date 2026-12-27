import type {
    BedrockBone,
    BedrockCube,
    BedrockGeometry,
    BedrockPerFaceUv,
    FaceDirection,
    Vec2,
    Vec3,
} from "../types/bedrock";
import { cleanNumber, deepClone } from "./exporter";
import { generateCubeUid } from "./parser";

const ALL_FACES: FaceDirection[] = ["north", "east", "south", "west", "up", "down"];

export function findBone(geo: BedrockGeometry, boneName: string): BedrockBone | null {
    return geo.bones.find((b) => b.name === boneName) ?? null;
}

export function findCube(
    geo: BedrockGeometry,
    boneName: string,
    cubeId: string
): { bone: BedrockBone; cube: BedrockCube; index: number } | null {
    const bone = findBone(geo, boneName);
    if (!bone || !Array.isArray(bone.cubes)) return null;
    const index = bone.cubes.findIndex((c) => c._uid === cubeId);
    if (index < 0) return null;
    return { bone, cube: bone.cubes[index], index };
}

export function makeUniqueBoneName(geo: BedrockGeometry, baseName: string): string {
    const existing = new Set(geo.bones.map((b) => b.name));
    const clean = String(baseName || "bone").trim().replace(/\s+/g, "_") || "bone";
    if (!existing.has(clean)) return clean;
    let i = 1;
    while (existing.has(`${clean}_${i}`)) i += 1;
    return `${clean}_${i}`;
}

export function getDescendantBoneNames(geo: BedrockGeometry, rootBoneName: string): Set<string> {
    const result = new Set<string>([rootBoneName]);
    let added = true;
    while (added) {
        added = false;
        for (const b of geo.bones) {
            if (b.parent && result.has(b.parent) && !result.has(b.name)) {
                result.add(b.name);
                added = true;
            }
        }
    }
    return result;
}

export function addBoneToGeometry(
    geo: BedrockGeometry,
    parentName: string | null = null,
    desiredName = "bone"
): BedrockBone {
    const name = makeUniqueBoneName(geo, desiredName);
    const parentBone = parentName ? findBone(geo, parentName) : null;
    const pivot: Vec3 = parentBone?.pivot ? [...parentBone.pivot] : [0, 0, 0];
    const bone: BedrockBone = {
        name,
        pivot,
        cubes: [],
    };
    if (parentBone) {
        bone.parent = parentBone.name;
    }
    geo.bones.push(bone);
    return bone;
}

export function addCubeToGeometry(
    geo: BedrockGeometry,
    targetBoneName: string | null
): { boneName: string; cube: BedrockCube } {
    let bone = targetBoneName ? findBone(geo, targetBoneName) : geo.bones[0] ?? null;
    if (!bone) {
        bone = addBoneToGeometry(geo, null, "bb_main");
    }
    if (!Array.isArray(bone.cubes)) bone.cubes = [];
    const pivot = bone.pivot || [0, 0, 0];
    const cube: BedrockCube = {
        _uid: generateCubeUid(),
        _name: `${bone.name}_cube_${bone.cubes.length + 1}`,
        origin: [cleanNumber(pivot[0] - 2), cleanNumber(pivot[1]), cleanNumber(pivot[2] - 2)],
        size: [4, 4, 4],
        uv: [0, 0],
    };
    bone.cubes.push(cube);
    return { boneName: bone.name, cube };
}

export function duplicateCubeInGeometry(
    geo: BedrockGeometry,
    boneName: string,
    cubeId: string
): { boneName: string; cube: BedrockCube } | null {
    const found = findCube(geo, boneName, cubeId);
    if (!found) return null;
    const clone = deepClone(found.cube);
    clone._uid = generateCubeUid();
    clone._name = `${found.cube._name || "cube"}_copy`;
    found.bone.cubes!.splice(found.index + 1, 0, clone);
    return { boneName: found.bone.name, cube: clone };
}

export function duplicateBoneSubtree(
    geo: BedrockGeometry,
    boneName: string
): BedrockBone | null {
    const rootBone = findBone(geo, boneName);
    if (!rootBone) return null;
    const subtreeNames = getDescendantBoneNames(geo, boneName);
    const orderedSubtree = geo.bones.filter((b) => subtreeNames.has(b.name));
    const renameMap = new Map<string, string>();
    for (const b of orderedSubtree) {
        renameMap.set(b.name, makeUniqueBoneName(geo, `${b.name}_copy`));
    }
    let clonedRoot: BedrockBone | null = null;
    for (const orig of orderedSubtree) {
        const clone = deepClone(orig);
        clone.name = renameMap.get(orig.name)!;
        if (orig.name !== boneName && orig.parent && renameMap.has(orig.parent)) {
            clone.parent = renameMap.get(orig.parent)!;
        }
        if (Array.isArray(clone.cubes)) {
            clone.cubes.forEach((c, idx) => {
                c._uid = generateCubeUid();
                c._name = `${clone.name}_cube_${idx + 1}`;
            });
        }
        geo.bones.push(clone);
        if (orig.name === boneName) clonedRoot = clone;
    }
    return clonedRoot;
}

export function deleteCubeFromGeometry(
    geo: BedrockGeometry,
    boneName: string,
    cubeId: string
): boolean {
    const found = findCube(geo, boneName, cubeId);
    if (!found || !found.bone.cubes) return false;
    found.bone.cubes.splice(found.index, 1);
    return true;
}

export function deleteBoneSubtree(geo: BedrockGeometry, boneName: string): number {
    if (!findBone(geo, boneName)) return 0;
    const toDelete = getDescendantBoneNames(geo, boneName);
    const before = geo.bones.length;
    geo.bones = geo.bones.filter((b) => !toDelete.has(b.name));
    return before - geo.bones.length;
}

export function renameBoneInGeometry(
    geo: BedrockGeometry,
    oldName: string,
    nextNameRaw: string
): { ok: boolean; newName?: string; error?: string } {
    const newName = String(nextNameRaw || "").trim();
    if (!newName) return { ok: false, error: "Nama bone tidak boleh kosong" };
    if (newName === oldName) return { ok: true, newName };
    if (geo.bones.some((b) => b.name === newName)) {
        return { ok: false, error: `Bone '${newName}' sudah ada` };
    }
    const target = findBone(geo, oldName);
    if (!target) return { ok: false, error: "Bone tidak ditemukan" };
    target.name = newName;
    for (const b of geo.bones) {
        if (b.parent === oldName) {
            b.parent = newName;
        }
    }
    return { ok: true, newName };
}

export function reparentBoneInGeometry(
    geo: BedrockGeometry,
    boneName: string,
    newParentName: string | null
): { ok: boolean; error?: string } {
    const bone = findBone(geo, boneName);
    if (!bone) return { ok: false, error: "Bone tidak ditemukan" };
    if (newParentName === null || newParentName === "") {
        delete bone.parent;
        return { ok: true };
    }
    if (newParentName === boneName) {
        return { ok: false, error: "Bone tidak bisa menjadi parent dirinya sendiri" };
    }
    const descendants = getDescendantBoneNames(geo, boneName);
    if (descendants.has(newParentName)) {
        return { ok: false, error: "Tidak bisa memindahkan bone ke dalam turunannya sendiri" };
    }
    if (!findBone(geo, newParentName)) {
        return { ok: false, error: `Target parent '${newParentName}' tidak ditemukan` };
    }
    bone.parent = newParentName;
    return { ok: true };
}

export function moveCubeToBone(
    geo: BedrockGeometry,
    fromBoneName: string,
    cubeId: string,
    toBoneName: string
): { ok: boolean; error?: string } {
    if (fromBoneName === toBoneName) return { ok: true };
    const found = findCube(geo, fromBoneName, cubeId);
    const targetBone = findBone(geo, toBoneName);
    if (!found || !targetBone) return { ok: false, error: "Cube atau target bone tidak ditemukan" };
    const [moved] = found.bone.cubes!.splice(found.index, 1);
    if (!Array.isArray(targetBone.cubes)) targetBone.cubes = [];
    targetBone.cubes.push(moved);
    return { ok: true };
}

export function flipCubeAcrossX(geo: BedrockGeometry, boneName: string, cubeId: string): boolean {
    const found = findCube(geo, boneName, cubeId);
    if (!found) return false;
    const c = found.cube;
    // balik posisi X cube terhadap bidang X=0 sesuai sumbu simetri Minecraft
    c.origin[0] = cleanNumber(-(c.origin[0] + c.size[0]));
    if (Array.isArray(c.pivot)) {
        c.pivot[0] = cleanNumber(-c.pivot[0]);
    }
    if (Array.isArray(c.rotation)) {
        c.rotation = [c.rotation[0], cleanNumber(-c.rotation[1]), cleanNumber(-c.rotation[2])];
    }
    c.mirror = !Boolean(c.mirror);
    return true;
}

export function flipBoneAcrossX(geo: BedrockGeometry, boneName: string): boolean {
    const rootBone = findBone(geo, boneName);
    if (!rootBone) return false;
    const names = getDescendantBoneNames(geo, boneName);
    for (const b of geo.bones) {
        if (!names.has(b.name)) continue;
        if (Array.isArray(b.pivot)) {
            b.pivot[0] = cleanNumber(-b.pivot[0]);
        }
        if (Array.isArray(b.rotation)) {
            b.rotation = [b.rotation[0], cleanNumber(-b.rotation[1]), cleanNumber(-b.rotation[2])];
        }
        for (const c of b.cubes || []) {
            c.origin[0] = cleanNumber(-(c.origin[0] + c.size[0]));
            if (Array.isArray(c.pivot)) {
                c.pivot[0] = cleanNumber(-c.pivot[0]);
            }
            if (Array.isArray(c.rotation)) {
                c.rotation = [c.rotation[0], cleanNumber(-c.rotation[1]), cleanNumber(-c.rotation[2])];
            }
            c.mirror = !Boolean(c.mirror);
        }
    }
    return true;
}

export function centerCubePivot(geo: BedrockGeometry, boneName: string, cubeId: string): boolean {
    const found = findCube(geo, boneName, cubeId);
    if (!found) return false;
    const c = found.cube;
    c.pivot = [
        cleanNumber(c.origin[0] + c.size[0] * 0.5),
        cleanNumber(c.origin[1] + c.size[1] * 0.5),
        cleanNumber(c.origin[2] + c.size[2] * 0.5),
    ];
    return true;
}

export function convertCubeUvMode(
    geo: BedrockGeometry,
    boneName: string,
    cubeId: string,
    nextMode: "box" | "per-face"
): boolean {
    const found = findCube(geo, boneName, cubeId);
    if (!found) return false;
    const c = found.cube;
    const [w, h, d] = c.size;
    if (nextMode === "box") {
        if (Array.isArray(c.uv)) return false;
        const north = c.uv?.north?.uv;
        c.uv = north ? [cleanNumber(north[0]), cleanNumber(north[1])] : [0, 0];
        return true;
    }
    if (c.uv && !Array.isArray(c.uv)) return false;
    const [u, v]: Vec2 = Array.isArray(c.uv) ? c.uv : [0, 0];
    const perFace: BedrockPerFaceUv = {
        east: { uv: [cleanNumber(u), cleanNumber(v + d)], uv_size: [cleanNumber(d), cleanNumber(h)] },
        west: { uv: [cleanNumber(u + d + w), cleanNumber(v + d)], uv_size: [cleanNumber(d), cleanNumber(h)] },
        up: { uv: [cleanNumber(u + d), cleanNumber(v)], uv_size: [cleanNumber(w), cleanNumber(d)] },
        down: { uv: [cleanNumber(u + d + w), cleanNumber(v)], uv_size: [cleanNumber(w), cleanNumber(d)] },
        south: { uv: [cleanNumber(u + d + w + d), cleanNumber(v + d)], uv_size: [cleanNumber(w), cleanNumber(h)] },
        north: { uv: [cleanNumber(u + d), cleanNumber(v + d)], uv_size: [cleanNumber(w), cleanNumber(h)] },
    };
    c.uv = perFace;
    return true;
}

export function ensurePerFaceEntry(cube: BedrockCube, face: FaceDirection): { uv: Vec2; uv_size: Vec2; uv_rotation: number } {
    if (!cube.uv || Array.isArray(cube.uv)) {
        const obj: BedrockPerFaceUv = {};
        for (const f of ALL_FACES) {
            obj[f] = { uv: [0, 0], uv_size: [4, 4] };
        }
        cube.uv = obj;
    }
    if (!cube.uv[face]) {
        cube.uv[face] = { uv: [0, 0], uv_size: [4, 4] };
    }
    const entry = cube.uv[face]!;
    if (!Array.isArray(entry.uv_size)) {
        entry.uv_size = [4, 4];
    }
    return {
        uv: entry.uv,
        uv_size: entry.uv_size,
        uv_rotation: entry.uv_rotation ?? 0,
    };
}

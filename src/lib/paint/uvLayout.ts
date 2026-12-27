import type { BedrockCube, BedrockGeometry, FaceDirection } from "../types/bedrock";

export interface UvFaceRect {
    face: FaceDirection;
    shortLabel: string;
    color: string;
    // koordinat visual selalu positif (w >= 0, h >= 0) biar gampang dirender sama di-hit-test
    x: number;
    y: number;
    w: number;
    h: number;
    // koordinat mentah Bedrock buat simpan tanda minus (misal up/down flip)
    rawU: number;
    rawV: number;
    rawW: number;
    rawH: number;
    isBoxUv: boolean;
    cubeId: string;
    boneName: string;
}

export interface BoxUvBounds {
    x: number;
    y: number;
    w: number;
    h: number;
}

export const FACE_META: Record<FaceDirection, { short: string; color: string }> = {
    north: { short: "N", color: "#4c8bf5" },
    south: { short: "S", color: "#e05555" },
    east: { short: "E", color: "#55b864" },
    west: { short: "W", color: "#d99b38" },
    up: { short: "U", color: "#a67bf5" },
    down: { short: "D", color: "#4ac6c6" },
};

const ALL_FACES: FaceDirection[] = ["north", "east", "south", "west", "up", "down"];

export function computeBoxUvBounds(cube: BedrockCube): BoxUvBounds | null {
    if (!Array.isArray(cube.uv)) return null;
    const u = Number(cube.uv[0]) || 0;
    const v = Number(cube.uv[1]) || 0;
    const [w, h, d] = cube.size;
    return {
        x: u,
        y: v,
        w: Math.max(0, 2 * (Math.abs(d) + Math.abs(w))),
        h: Math.max(0, Math.abs(d) + Math.abs(h)),
    };
}

export function computeCubeUvRects(
    cube: BedrockCube,
    boneName: string,
    boneMirror = false
): UvFaceRect[] {
    const cubeId = cube._uid || "";
    const [rawW, rawH, rawD] = cube.size;
    const w = Math.abs(rawW);
    const h = Math.abs(rawH);
    const d = Math.abs(rawD);
    const mirror = cube.mirror !== undefined ? Boolean(cube.mirror) : Boolean(boneMirror);

    if (Array.isArray(cube.uv)) {
        const u = Number(cube.uv[0]) || 0;
        const v = Number(cube.uv[1]) || 0;
        // urutan persis sama kayak mapping di src/lib/engine/uv
        const eastRect: [number, number, number, number] = mirror
            ? [u + d + w, v + d, d, h]
            : [u, v + d, d, h];
        const westRect: [number, number, number, number] = mirror
            ? [u, v + d, d, h]
            : [u + d + w, v + d, d, h];

        const map: Record<FaceDirection, [number, number, number, number]> = {
            east: eastRect,
            west: westRect,
            up: [u + d, v, w, d],
            down: [u + d + w, v, w, d],
            south: [u + d + w + d, v + d, w, h],
            north: [u + d, v + d, w, h],
        };

        return ALL_FACES.map((face) => {
            const [rx, ry, rw, rh] = map[face];
            return {
                face,
                shortLabel: FACE_META[face].short,
                color: FACE_META[face].color,
                x: rx,
                y: ry,
                w: Math.abs(rw),
                h: Math.abs(rh),
                rawU: rx,
                rawV: ry,
                rawW: rw,
                rawH: rh,
                isBoxUv: true,
                cubeId,
                boneName,
            };
        });
    }

    if (cube.uv && typeof cube.uv === "object") {
        const defaultSize: Record<FaceDirection, [number, number]> = {
            east: [d, h],
            west: [d, h],
            up: [w, d],
            down: [w, d],
            south: [w, h],
            north: [w, h],
        };
        const out: UvFaceRect[] = [];
        for (const face of ALL_FACES) {
            const entry = cube.uv[face];
            if (!entry || !Array.isArray(entry.uv)) continue;
            const [defW, defH] = defaultSize[face];
            const ru = Number(entry.uv[0]) || 0;
            const rv = Number(entry.uv[1]) || 0;
            const rsw = Array.isArray(entry.uv_size) ? Number(entry.uv_size[0]) : defW;
            const rsh = Array.isArray(entry.uv_size) ? Number(entry.uv_size[1]) : defH;
            const x = rsw >= 0 ? ru : ru + rsw;
            const y = rsh >= 0 ? rv : rv + rsh;
            out.push({
                face,
                shortLabel: FACE_META[face].short,
                color: FACE_META[face].color,
                x,
                y,
                w: Math.abs(rsw),
                h: Math.abs(rsh),
                rawU: ru,
                rawV: rv,
                rawW: rsw,
                rawH: rsh,
                isBoxUv: false,
                cubeId,
                boneName,
            });
        }
        return out;
    }

    return [];
}

export function computeAllGeometryUvRects(geo: BedrockGeometry): UvFaceRect[] {
    const out: UvFaceRect[] = [];
    for (const bone of geo.bones || []) {
        if (!Array.isArray(bone.cubes)) continue;
        for (const cube of bone.cubes) {
            out.push(...computeCubeUvRects(cube, bone.name, Boolean(bone.mirror)));
        }
    }
    return out;
}

export function hitTestUvRects(
    rects: UvFaceRect[],
    u: number,
    v: number,
    preferFace?: FaceDirection
): UvFaceRect | null {
    // prioritaskan face yg lagi aktif kalo ada tumpang tindih UV
    if (preferFace) {
        const preferred = rects.find(
            (r) => r.face === preferFace && u >= r.x && u <= r.x + r.w && v >= r.y && v <= r.y + r.h
        );
        if (preferred) return preferred;
    }
    for (let i = rects.length - 1; i >= 0; i -= 1) {
        const r = rects[i];
        if (u >= r.x && u <= r.x + r.w && v >= r.y && v <= r.y + r.h) {
            return r;
        }
    }
    return null;
}

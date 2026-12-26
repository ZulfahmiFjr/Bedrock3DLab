import * as THREE from "three";
import type { BedrockCube, FaceDirection } from "../types/bedrock";

const PER_FACE_ORDER: FaceDirection[] = ["east", "west", "up", "down", "south", "north"];

export function applyUvToCube(
    geometry: THREE.BoxGeometry,
    cubeData: BedrockCube,
    texWidth: number,
    texHeight: number,
    boneMirror = false
): void {
    const { uv, size } = cubeData;
    const mirror = cubeData.mirror !== undefined ? Boolean(cubeData.mirror) : Boolean(boneMirror);
    const [w, h, d] = size;
    const uvAttr = geometry.attributes.uv as THREE.BufferAttribute;
    if (Array.isArray(uv)) {
        // urutan face BoxGeometry: +X, -X, +Y, -Y, +Z, -Z
        const faces: [number, number, number, number][] = [
            [uv[0], uv[1] + d, d, h],
            [uv[0] + d + w, uv[1] + d, d, h],
            [uv[0] + d, uv[1], w, d],
            [uv[0] + d + w, uv[1], w, d],
            [uv[0] + d + w + d, uv[1] + d, w, h],
            [uv[0] + d, uv[1] + d, w, h],
        ];
        if (mirror) {
            [faces[0], faces[1]] = [faces[1], faces[0]];
        }
        for (let i = 0; i < 6; i += 1) {
            const [u, v, fw, fh] = faces[i];
            // cegah UV inset kebalik pas sisi cube tipis nol
            const insetX = fw > 0 ? Math.min(0.08, fw * 0.25) / texWidth : 0;
            const insetY = fh > 0 ? Math.min(0.08, fh * 0.25) / texHeight : 0;
            let u0 = u / texWidth + insetX;
            let v0 = v / texHeight + insetY;
            let u1 = (u + fw) / texWidth - insetX;
            let v1 = (v + fh) / texHeight - insetY;
            if (i !== 2 && i !== 3) {
                [u0, u1] = [u1, u0];
            }
            if (i === 2 || i === 3) {
                [v0, v1] = [v1, v0];
            }
            if (i === 3) {
                uvAttr.setXY(i * 4 + 0, u0, v1);
                uvAttr.setXY(i * 4 + 1, u1, v1);
                uvAttr.setXY(i * 4 + 2, u0, v0);
                uvAttr.setXY(i * 4 + 3, u1, v0);
            } else {
                uvAttr.setXY(i * 4 + 0, u1, v0);
                uvAttr.setXY(i * 4 + 1, u0, v0);
                uvAttr.setXY(i * 4 + 2, u1, v1);
                uvAttr.setXY(i * 4 + 3, u0, v1);
            }
        }
    } else if (uv && typeof uv === "object") {
        const defaultFaceSize: Record<FaceDirection, [number, number]> = {
            east: [d, h],
            west: [d, h],
            up: [w, d],
            down: [w, d],
            south: [w, h],
            north: [w, h],
        };
        for (let i = 0; i < 6; i += 1) {
            const faceName = PER_FACE_ORDER[i];
            const faceUv = uv[faceName];
            if (faceUv && Array.isArray(faceUv.uv)) {
                const [defW, defH] = defaultFaceSize[faceName];
                const fu = Number(faceUv.uv[0]) || 0;
                const fv = Number(faceUv.uv[1]) || 0;
                const fuw = Array.isArray(faceUv.uv_size) ? Number(faceUv.uv_size[0]) : defW;
                const fvh = Array.isArray(faceUv.uv_size) ? Number(faceUv.uv_size[1]) : defH;
                let u0 = fu / texWidth;
                let v0 = fv / texHeight;
                let u1 = (fu + fuw) / texWidth;
                let v1 = (fv + fvh) / texHeight;
                if (i !== 2 && i !== 3) {
                    [u0, u1] = [u1, u0];
                }
                if (i === 2 || i === 3) {
                    [v0, v1] = [v1, v0];
                }
                let corners: [number, number][] = [
                    [u1, v0],
                    [u0, v0],
                    [u1, v1],
                    [u0, v1],
                ];
                const rotSteps = ((Math.round((Number(faceUv.uv_rotation) || 0) / 90) % 4) + 4) % 4;
                for (let step = 0; step < rotSteps; step += 1) {
                    corners = [corners[2], corners[0], corners[3], corners[1]];
                }
                uvAttr.setXY(i * 4 + 0, corners[0][0], corners[0][1]);
                uvAttr.setXY(i * 4 + 1, corners[1][0], corners[1][1]);
                uvAttr.setXY(i * 4 + 2, corners[2][0], corners[2][1]);
                uvAttr.setXY(i * 4 + 3, corners[3][0], corners[3][1]);
            } else {
                uvAttr.setXY(i * 4 + 0, 0, 0);
                uvAttr.setXY(i * 4 + 1, 0, 0);
                uvAttr.setXY(i * 4 + 2, 0, 0);
                uvAttr.setXY(i * 4 + 3, 0, 0);
            }
        }
    }
    uvAttr.needsUpdate = true;
}

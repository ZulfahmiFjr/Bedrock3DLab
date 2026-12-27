import * as THREE from "three";
import type { BedrockBone, BedrockCube, BedrockGeometry, Vec3 } from "../types/bedrock";
import type { ShadingMode } from "../types/workbench";
import { createBedrockMaterial } from "./shaders";
import { applyUvToCube } from "./uv";

export interface CubeNodeRecord {
    cubeId: string;
    boneName: string;
    group: THREE.Group;
    mesh: THREE.Mesh;
    material: THREE.ShaderMaterial;
}

export interface BuiltBedrockScene {
    boneMap: Map<string, THREE.Group>;
    cubeMap: Map<string, CubeNodeRecord>;
    boneDataMap: Map<string, BedrockBone>;
    texture: THREE.Texture;
    texWidth: number;
    texHeight: number;
}

export function disposeObjectTree(object: THREE.Object3D, disposeTextures = true): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTextures = new Set<THREE.Texture>();
    object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
            mesh.geometry.dispose();
            disposedGeos.add(mesh.geometry);
        }
        if (mesh.material) {
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of materials) {
                if (!mat || disposedMats.has(mat)) continue;
                if (disposeTextures) {
                    const shaderMat = mat as THREE.ShaderMaterial;
                    if (shaderMat.uniforms) {
                        for (const uniform of Object.values(shaderMat.uniforms)) {
                            const val = uniform?.value;
                            if (val && val.isTexture && !disposedTextures.has(val)) {
                                val.dispose();
                                disposedTextures.add(val);
                            }
                        }
                    }
                }
                mat.dispose();
                disposedMats.add(mat);
            }
        }
    });
}

export function getCubeAnchorPivotBedrock(cubeData: BedrockCube): Vec3 {
    if (Array.isArray(cubeData.pivot) && cubeData.pivot.length >= 3) {
        return [cubeData.pivot[0], cubeData.pivot[1], cubeData.pivot[2]];
    }
    const origin = cubeData.origin || [0, 0, 0];
    const size = cubeData.size || [1, 1, 1];
    return [origin[0] + size[0] * 0.5, origin[1] + size[1] * 0.5, origin[2] + size[2] * 0.5];
}

export function buildCubeRecord(options: {
    boneData: BedrockBone;
    cubeData: BedrockCube;
    cubeIndex: number;
    texture: THREE.Texture;
    texWidth: number;
    texHeight: number;
    shadingMode: ShadingMode;
    isWebGL2: boolean;
}): CubeNodeRecord {
    const { boneData, cubeData, cubeIndex, texture, texWidth, texHeight, shadingMode, isWebGL2 } = options;
    const cubeId = cubeData._uid || `${boneData.name}_${cubeIndex}`;
    const bonePivot = [...(boneData.pivot || [0, 0, 0])];
    bonePivot[0] = -bonePivot[0];

    const inflate = cubeData.inflate ?? boneData.inflate ?? 0;
    const rawSize = cubeData.size || [1, 1, 1];
    const size: Vec3 = [
        rawSize[0] === 0 ? 0.01 : Math.abs(rawSize[0]),
        rawSize[1] === 0 ? 0.01 : Math.abs(rawSize[1]),
        rawSize[2] === 0 ? 0.01 : Math.abs(rawSize[2]),
    ];
    const origin = [...(cubeData.origin || [0, 0, 0])];
    origin[0] = -(origin[0] + size[0]);
    const finalOrigin: Vec3 = [origin[0] - inflate, origin[1] - inflate, origin[2] - inflate];

    const geometry = new THREE.BoxGeometry(
        size[0] + inflate * 2,
        size[1] + inflate * 2,
        size[2] + inflate * 2
    );
    applyUvToCube(geometry, cubeData, texWidth, texHeight, Boolean(boneData.mirror));

    const isOuterLayer = inflate > 0;
    const material = createBedrockMaterial({
        texture,
        texWidth,
        texHeight,
        isOuterLayer,
        shadingMode,
        isWebGL2,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData = { boneName: boneData.name, cubeId };
    mesh.renderOrder = isOuterLayer ? 1 : 0;

    // bungkus tiap cube dgan group di pivot-nya biar gizmo bisa langsung nempel ke cube atau bone
    const anchorBedrock = getCubeAnchorPivotBedrock(cubeData);
    const anchorThree: Vec3 = [-anchorBedrock[0], anchorBedrock[1], anchorBedrock[2]];
    const cubeGroup = new THREE.Group();
    cubeGroup.name = cubeId;
    cubeGroup.userData = { boneName: boneData.name, cubeId };
    cubeGroup.position.set(
        anchorThree[0] - bonePivot[0],
        anchorThree[1] - bonePivot[1],
        anchorThree[2] - bonePivot[2]
    );
    cubeGroup.rotation.order = "ZYX";
    if (Array.isArray(cubeData.rotation) && cubeData.rotation.length >= 3) {
        cubeGroup.rotation.set(
            THREE.MathUtils.degToRad(-cubeData.rotation[0]),
            THREE.MathUtils.degToRad(-cubeData.rotation[1]),
            THREE.MathUtils.degToRad(cubeData.rotation[2])
        );
    }
    mesh.position.set(
        finalOrigin[0] - anchorThree[0] + (size[0] + inflate * 2) / 2,
        finalOrigin[1] - anchorThree[1] + (size[1] + inflate * 2) / 2,
        finalOrigin[2] - anchorThree[2] + (size[2] + inflate * 2) / 2
    );
    cubeGroup.add(mesh);

    return {
        cubeId,
        boneName: boneData.name,
        group: cubeGroup,
        mesh,
        material,
    };
}

export async function buildBedrockModel(options: {
    parentGroup: THREE.Group;
    geo: BedrockGeometry;
    textureUrl: string;
    canvasSource?: HTMLCanvasElement | null;
    existingTexture?: THREE.Texture | null;
    shadingMode: ShadingMode;
    isWebGL2: boolean;
    boneScales?: Record<string, Vec3>;
}): Promise<BuiltBedrockScene> {
    const {
        parentGroup,
        geo,
        textureUrl,
        canvasSource,
        existingTexture,
        shadingMode,
        isWebGL2,
        boneScales,
    } = options;
    let texture: THREE.Texture;
    if (existingTexture) {
        texture = existingTexture;
    } else if (canvasSource) {
        texture = new THREE.CanvasTexture(canvasSource);
        texture.colorSpace = THREE.NoColorSpace;
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        texture.needsUpdate = true;
    } else {
        const textureLoader = new THREE.TextureLoader();
        texture = await textureLoader.loadAsync(textureUrl);
        // pake NoColorSpace biar shader custom kita langsung ngolah sRGB asli tanpa gamma ganda
        texture.colorSpace = THREE.NoColorSpace;
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        texture.needsUpdate = true;
    }

    const texWidth = Number(geo.description?.texture_width || geo.texturewidth || 64) || 64;
    const texHeight = Number(geo.description?.texture_height || geo.textureheight || 64) || 64;
    const boneMap = new Map<string, THREE.Group>();
    const cubeMap = new Map<string, CubeNodeRecord>();
    const boneDataMap = new Map<string, BedrockBone>();
    const bonesToRender = Array.isArray(geo.bones) ? geo.bones : [];

    for (const boneData of bonesToRender) {
        const boneGroup = new THREE.Group();
        boneGroup.name = boneData.name;
        boneGroup.userData = { boneName: boneData.name };
        boneMap.set(boneData.name, boneGroup);
        boneDataMap.set(boneData.name, boneData);

        const pivot = [...(boneData.pivot || [0, 0, 0])];
        const rotation = [...(boneData.rotation || [0, 0, 0])];
        pivot[0] = -pivot[0];
        boneGroup.position.set(pivot[0], pivot[1], pivot[2]);
        boneGroup.rotation.order = "ZYX";
        boneGroup.rotation.set(
            THREE.MathUtils.degToRad(-rotation[0]),
            THREE.MathUtils.degToRad(-rotation[1]),
            THREE.MathUtils.degToRad(rotation[2])
        );
        const savedScale = boneScales?.[boneData.name];
        if (savedScale) {
            boneGroup.scale.set(savedScale[0], savedScale[1], savedScale[2]);
        }

        if (Array.isArray(boneData.cubes)) {
            boneData.cubes.forEach((cubeData, cubeIndex) => {
                const record = buildCubeRecord({
                    boneData,
                    cubeData,
                    cubeIndex,
                    texture,
                    texWidth,
                    texHeight,
                    shadingMode,
                    isWebGL2,
                });
                cubeMap.set(record.cubeId, record);
                boneGroup.add(record.group);
            });
        }
    }

    for (const boneData of bonesToRender) {
        const bone = boneMap.get(boneData.name);
        if (!bone) continue;
        if (boneData.parent && boneMap.has(boneData.parent) && boneData.parent !== boneData.name) {
            const parentBone = boneMap.get(boneData.parent)!;
            const parentData = boneDataMap.get(boneData.parent);
            const parentPivot = parentData?.pivot || [0, 0, 0];
            const childPivot = boneData.pivot || [0, 0, 0];
            bone.position.set(
                parentPivot[0] - childPivot[0],
                childPivot[1] - parentPivot[1],
                childPivot[2] - parentPivot[2]
            );
            parentBone.add(bone);
        } else {
            parentGroup.add(bone);
        }
        bone.userData.initialPosition = bone.position.clone();
        bone.userData.initialRotation = bone.rotation.clone();
    }

    return { boneMap, cubeMap, boneDataMap, texture, texWidth, texHeight };
}

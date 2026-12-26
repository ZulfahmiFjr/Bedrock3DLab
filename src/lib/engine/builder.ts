import * as THREE from "three";
import type { BedrockBone, BedrockGeometry } from "../types/bedrock";
import type { ShadingMode } from "../types/workbench";
import { createBedrockMaterial } from "./shaders";
import { applyUvToCube } from "./uv";

export interface BuiltBedrockScene {
    boneMap: Map<string, THREE.Group>;
    boneMaterials: Map<string, THREE.ShaderMaterial[]>;
    boneDataMap: Map<string, BedrockBone>;
    texture: THREE.Texture;
}

export function disposeObjectTree(object: THREE.Object3D): void {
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
                for (const val of Object.values(mat)) {
                    if (val && typeof val === "object" && "isTexture" in val && val.isTexture) {
                        const tex = val as THREE.Texture;
                        if (!disposedTextures.has(tex)) {
                            tex.dispose();
                            disposedTextures.add(tex);
                        }
                    }
                }
                mat.dispose();
                disposedMats.add(mat);
            }
        }
    });
}

export async function buildBedrockModel(options: {
    parentGroup: THREE.Group;
    geo: BedrockGeometry;
    textureUrl: string;
    shadingMode: ShadingMode;
    isWebGL2: boolean;
}): Promise<BuiltBedrockScene> {
    const { parentGroup, geo, textureUrl, shadingMode, isWebGL2 } = options;
    const textureLoader = new THREE.TextureLoader();
    const texture = await textureLoader.loadAsync(textureUrl);
    // pake NoColorSpace biar shader custom kita langsung ngolah sRGB asli tanpa gamma ganda
    texture.colorSpace = THREE.NoColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;

    const texWidth = Number(geo.description?.texture_width || geo.texturewidth || 64) || 64;
    const texHeight = Number(geo.description?.texture_height || geo.textureheight || 64) || 64;
    const boneMap = new Map<string, THREE.Group>();
    const boneMaterials = new Map<string, THREE.ShaderMaterial[]>();
    const boneDataMap = new Map<string, BedrockBone>();
    const bonesToRender = Array.isArray(geo.bones) ? geo.bones : [];

    for (const boneData of bonesToRender) {
        const boneGroup = new THREE.Group();
        boneGroup.name = boneData.name;
        boneGroup.userData.boneName = boneData.name;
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

        // pisahin material inner sama outer layer per bone biar highlight seleksi bisa per bone tanpa rebuild mesh
        let innerMat: THREE.ShaderMaterial | null = null;
        let outerMat: THREE.ShaderMaterial | null = null;
        const matsForBone: THREE.ShaderMaterial[] = [];

        if (Array.isArray(boneData.cubes)) {
            for (const cubeData of boneData.cubes) {
                const inflate = cubeData.inflate ?? boneData.inflate ?? 0;
                const size = [...cubeData.size];
                const origin = [...(cubeData.origin || [0, 0, 0])];
                if (size[0] === 0) size[0] = 0.01;
                if (size[1] === 0) size[1] = 0.01;
                if (size[2] === 0) size[2] = 0.01;
                origin[0] = -(origin[0] + size[0]);
                const finalOrigin = [origin[0] - inflate, origin[1] - inflate, origin[2] - inflate];
                const geometry = new THREE.BoxGeometry(
                    size[0] + inflate * 2,
                    size[1] + inflate * 2,
                    size[2] + inflate * 2
                );
                applyUvToCube(geometry, cubeData, texWidth, texHeight, Boolean(boneData.mirror));

                const isOuterLayer = inflate > 0;
                let material: THREE.ShaderMaterial;
                if (isOuterLayer) {
                    if (!outerMat) {
                        outerMat = createBedrockMaterial({
                            texture,
                            texWidth,
                            texHeight,
                            isOuterLayer: true,
                            shadingMode,
                            isWebGL2,
                        });
                        matsForBone.push(outerMat);
                    }
                    material = outerMat;
                } else {
                    if (!innerMat) {
                        innerMat = createBedrockMaterial({
                            texture,
                            texWidth,
                            texHeight,
                            isOuterLayer: false,
                            shadingMode,
                            isWebGL2,
                        });
                        matsForBone.push(innerMat);
                    }
                    material = innerMat;
                }

                const mesh = new THREE.Mesh(geometry, material);
                mesh.userData.boneName = boneData.name;
                mesh.renderOrder = isOuterLayer ? 1 : 0;

                if (Array.isArray(cubeData.rotation) && !cubeData.rotation.every((r) => r === 0)) {
                    const cubePivot = Array.isArray(cubeData.pivot) ? [...cubeData.pivot] : [0, 0, 0];
                    cubePivot[0] = -cubePivot[0];
                    const cubeGroup = new THREE.Group();
                    cubeGroup.position.set(
                        cubePivot[0] - pivot[0],
                        cubePivot[1] - pivot[1],
                        cubePivot[2] - pivot[2]
                    );
                    cubeGroup.rotation.order = "ZYX";
                    cubeGroup.rotation.set(
                        THREE.MathUtils.degToRad(-cubeData.rotation[0]),
                        THREE.MathUtils.degToRad(-cubeData.rotation[1]),
                        THREE.MathUtils.degToRad(cubeData.rotation[2])
                    );
                    mesh.position.set(
                        finalOrigin[0] - cubePivot[0] + (size[0] + inflate * 2) / 2,
                        finalOrigin[1] - cubePivot[1] + (size[1] + inflate * 2) / 2,
                        finalOrigin[2] - cubePivot[2] + (size[2] + inflate * 2) / 2
                    );
                    cubeGroup.add(mesh);
                    boneGroup.add(cubeGroup);
                } else {
                    mesh.position.set(
                        finalOrigin[0] - pivot[0] + (size[0] + inflate * 2) / 2,
                        finalOrigin[1] - pivot[1] + (size[1] + inflate * 2) / 2,
                        finalOrigin[2] - pivot[2] + (size[2] + inflate * 2) / 2
                    );
                    boneGroup.add(mesh);
                }
            }
        }
        boneMaterials.set(boneData.name, matsForBone);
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
    }

    return { boneMap, boneMaterials, boneDataMap, texture };
}

import * as THREE from "three";
import type { ShadingMode } from "../types/workbench";

const MODE_TO_INT: Record<ShadingMode, number> = {
    minecraft: 0,
    flat: 1,
    solid: 2,
    uv: 3,
    wireframe: 4,
};

// shader WebGL2 pake centroid UV biar MSAA ga bocor ke piksel tetangga
const VERTEX_GLSL3 = /* glsl */ `
centroid out vec2 vUv;
out float vLight;

void main() {
    vUv = uv;
    vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
    vec3 an = abs(worldNormal);
    float yShade = worldNormal.y >= 0.0 ? 1.0 : 0.55;
    float weight = max(an.x + an.y + an.z, 0.0001);
    vLight = clamp((an.x * 0.72 + an.y * yShade + an.z * 0.85) / weight, 0.50, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_GLSL3 = /* glsl */ `
uniform sampler2D uMap;
uniform int uMode;
uniform float uHighlight;
uniform vec2 uTexSize;

centroid in vec2 vUv;
in float vLight;
out vec4 fragColor;

void main() {
    vec4 texel = texture(uMap, vUv);
    if (uMode == 4) {
        vec3 wireCol = mix(vec3(0.45, 0.68, 0.98), vec3(1.0, 0.84, 0.32), step(0.15, uHighlight));
        fragColor = vec4(wireCol, 1.0);
        return;
    }
    if (texel.a < 0.05 && uMode != 2 && uMode != 3) {
        discard;
    }
    vec3 color;
    if (uMode == 0) {
        color = texel.rgb * vLight;
    } else if (uMode == 1) {
        color = texel.rgb;
    } else if (uMode == 2) {
        color = vec3(0.76, 0.78, 0.82) * vLight;
    } else {
        vec2 px = floor(vUv * uTexSize);
        float checker = mod(px.x + px.y, 2.0);
        vec3 uvTint = vec3(clamp(vUv.x, 0.0, 1.0), clamp(vUv.y, 0.0, 1.0), 0.55);
        color = mix(uvTint * 0.62, uvTint * 0.95, checker) * (0.65 + 0.35 * vLight);
    }
    if (uHighlight > 0.001) {
        vec3 tint = uHighlight > 0.2 ? vec3(0.35, 0.62, 1.0) : vec3(0.85, 0.92, 1.0);
        color = mix(color, tint, uHighlight);
    }
    fragColor = vec4(color, uMode == 2 || uMode == 3 ? 1.0 : texel.a);
}
`;

// fallback WebGL1 kalo browser ga dukung WebGL2
const VERTEX_GLSL1 = /* glsl */ `
varying vec2 vUv;
varying float vLight;

void main() {
    vUv = uv;
    vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
    vec3 an = abs(worldNormal);
    float yShade = worldNormal.y >= 0.0 ? 1.0 : 0.55;
    float weight = max(an.x + an.y + an.z, 0.0001);
    vLight = clamp((an.x * 0.72 + an.y * yShade + an.z * 0.85) / weight, 0.50, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_GLSL1 = /* glsl */ `
uniform sampler2D uMap;
uniform int uMode;
uniform float uHighlight;
uniform vec2 uTexSize;

varying vec2 vUv;
varying float vLight;

void main() {
    vec4 texel = texture2D(uMap, vUv);
    if (uMode == 4) {
        vec3 wireCol = mix(vec3(0.45, 0.68, 0.98), vec3(1.0, 0.84, 0.32), step(0.15, uHighlight));
        gl_FragColor = vec4(wireCol, 1.0);
        return;
    }
    if (texel.a < 0.05 && uMode != 2 && uMode != 3) {
        discard;
    }
    vec3 color;
    if (uMode == 0) {
        color = texel.rgb * vLight;
    } else if (uMode == 1) {
        color = texel.rgb;
    } else if (uMode == 2) {
        color = vec3(0.76, 0.78, 0.82) * vLight;
    } else {
        vec2 px = floor(vUv * uTexSize);
        float checker = mod(px.x + px.y, 2.0);
        vec3 uvTint = vec3(clamp(vUv.x, 0.0, 1.0), clamp(vUv.y, 0.0, 1.0), 0.55);
        color = mix(uvTint * 0.62, uvTint * 0.95, checker) * (0.65 + 0.35 * vLight);
    }
    if (uHighlight > 0.001) {
        vec3 tint = uHighlight > 0.2 ? vec3(0.35, 0.62, 1.0) : vec3(0.85, 0.92, 1.0);
        color = mix(color, tint, uHighlight);
    }
    gl_FragColor = vec4(color, uMode == 2 || uMode == 3 ? 1.0 : texel.a);
}
`;

export function createBedrockMaterial(options: {
    texture: THREE.Texture;
    texWidth: number;
    texHeight: number;
    isOuterLayer: boolean;
    shadingMode: ShadingMode;
    isWebGL2: boolean;
}): THREE.ShaderMaterial {
    const { texture, texWidth, texHeight, isOuterLayer, shadingMode, isWebGL2 } = options;
    return new THREE.ShaderMaterial({
        glslVersion: isWebGL2 ? THREE.GLSL3 : THREE.GLSL1,
        vertexShader: isWebGL2 ? VERTEX_GLSL3 : VERTEX_GLSL1,
        fragmentShader: isWebGL2 ? FRAGMENT_GLSL3 : FRAGMENT_GLSL1,
        uniforms: {
            uMap: { value: texture },
            uMode: { value: MODE_TO_INT[shadingMode] },
            uHighlight: { value: 0.0 },
            uTexSize: { value: new THREE.Vector2(texWidth, texHeight) },
        },
        transparent: isOuterLayer,
        depthWrite: !isOuterLayer,
        side: THREE.DoubleSide,
        wireframe: shadingMode === "wireframe",
    });
}

export function updateBedrockMaterialMode(
    material: THREE.ShaderMaterial,
    shadingMode: ShadingMode
): void {
    if (material.uniforms.uMode) {
        material.uniforms.uMode.value = MODE_TO_INT[shadingMode];
    }
    material.wireframe = shadingMode === "wireframe";
}

export function setBedrockMaterialHighlight(
    material: THREE.ShaderMaterial,
    amount: number
): void {
    if (material.uniforms.uHighlight) {
        material.uniforms.uHighlight.value = amount;
    }
}

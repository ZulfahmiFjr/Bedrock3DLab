export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export type QuatTuple = [number, number, number, number];

export type FaceDirection = "north" | "south" | "east" | "west" | "up" | "down";

export interface BedrockFaceUv {
    uv: Vec2;
    uv_size?: Vec2;
    uv_rotation?: number;
    material_instance?: string;
}

export type BedrockPerFaceUv = Partial<Record<FaceDirection, BedrockFaceUv>>;

export interface BedrockCube {
    // metadata internal editor, otomatis dibuang pas export JSON Bedrock
    _uid?: string;
    _name?: string;
    origin: Vec3;
    size: Vec3;
    uv?: Vec2 | BedrockPerFaceUv;
    inflate?: number;
    mirror?: boolean;
    pivot?: Vec3;
    rotation?: Vec3;
}

export interface BedrockLocatorObject {
    offset?: Vec3;
    pivot?: Vec3;
    rotation?: Vec3;
    ignore_inherited_scale?: boolean;
}

export type BedrockLocator = Vec3 | BedrockLocatorObject;

export interface BedrockBone {
    name: string;
    parent?: string;
    pivot?: Vec3;
    rotation?: Vec3;
    mirror?: boolean;
    inflate?: number;
    neverRender?: boolean;
    cubes?: BedrockCube[];
    locators?: Record<string, BedrockLocator>;
}

export interface BedrockGeometryDescription {
    identifier?: string;
    geometry_name?: string;
    texture_width?: number;
    texture_height?: number;
    visible_bounds_width?: number;
    visible_bounds_height?: number;
    visible_bounds_offset?: Vec3;
}

export interface BedrockGeometry {
    description?: BedrockGeometryDescription;
    texturewidth?: number;
    textureheight?: number;
    bones: BedrockBone[];
}

export interface BedrockGeometryDocument {
    format_version?: string;
    "minecraft:geometry": BedrockGeometry[];
}

export interface CubeTreeNode {
    uid: string;
    name: string;
    boneName: string;
    index: number;
    size: Vec3;
    origin: Vec3;
}

export interface BoneTreeNode {
    name: string;
    parent: string | null;
    depth: number;
    cubeCount: number;
    hasChildren: boolean;
    pivot: Vec3;
    cubes: CubeTreeNode[];
    children: BoneTreeNode[];
}

export type SelectionTarget =
    | { kind: "bone"; boneName: string }
    | { kind: "cube"; boneName: string; cubeId: string };

export interface BoneTransformValues {
    position: Vec3;
    rotationDeg: Vec3;
    scale: Vec3;
    bedrockPivot: Vec3;
    cubeCount: number;
    parent: string | null;
    mirror: boolean;
}

export interface CubeTransformValues {
    uid: string;
    name: string;
    boneName: string;
    origin: Vec3;
    size: Vec3;
    pivot: Vec3;
    rotation: Vec3;
    inflate: number;
    mirror: boolean;
    uvMode: "box" | "per-face";
    boxUv: Vec2;
    perFaceUv: BedrockPerFaceUv;
}

export interface SerializedBoneTransform {
    name: string;
    position: Vec3;
    quaternion: QuatTuple;
    scale: Vec3;
}

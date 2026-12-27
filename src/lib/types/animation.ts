import type { Vec3 } from "./bedrock";

export type AnimChannel = "rotation" | "position" | "scale";
export type AnimLoopMode = "loop" | "once" | "hold";
export type AnimInterpolation = "linear" | "catmullrom" | "step";

export interface AnimKeyframe {
    id: string;
    time: number;
    value: Vec3;
    interpolation: AnimInterpolation;
    post?: Vec3;
}

export interface BoneAnimationTrack {
    rotation: AnimKeyframe[];
    position: AnimKeyframe[];
    scale: AnimKeyframe[];
}

export interface BedrockAnimationClip {
    id: string;
    name: string;
    loop: AnimLoopMode;
    length: number;
    snappingFps: number;
    bones: Record<string, BoneAnimationTrack>;
}

export interface BonePoseDelta {
    position?: Vec3;
    rotation?: Vec3;
    scale?: Vec3;
}

export interface SelectedKeyframeRef {
    boneName: string;
    channel: AnimChannel;
    keyframeId: string;
}

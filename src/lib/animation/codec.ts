import type {
    AnimChannel,
    AnimInterpolation,
    AnimKeyframe,
    AnimLoopMode,
    BedrockAnimationClip,
    BoneAnimationTrack,
} from "../types/animation";
import type { Vec3 } from "../types/bedrock";
import { cleanNumber } from "../bedrock/exporter";
import { evaluateMolangNumber, sortKeyframes } from "./evaluator";

let animUidSeq = 0;

export function generateAnimUid(prefix = "anim"): string {
    animUidSeq += 1;
    return `${prefix}_${Date.now().toString(36)}_${animUidSeq.toString(36)}`;
}

export function createEmptyBoneTrack(): BoneAnimationTrack {
    return {
        rotation: [],
        position: [],
        scale: [],
    };
}

export function createBlankAnimationClip(
    name = "animation.model.new",
    length = 2
): BedrockAnimationClip {
    return {
        id: generateAnimUid("clip"),
        name,
        loop: "loop",
        length: Math.max(0.1, cleanNumber(length, 3)),
        snappingFps: 20,
        bones: {},
    };
}

export function isBedrockAnimationDocument(raw: unknown): boolean {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const obj = raw as Record<string, unknown>;
    return Boolean(
        obj.animations &&
            typeof obj.animations === "object" &&
            !Array.isArray(obj.animations)
    );
}

function parseTupleAtTime(
    raw: unknown,
    time: number,
    fallbackScalar = 0
): Vec3 {
    if (typeof raw === "number" || typeof raw === "string") {
        const v = cleanNumber(evaluateMolangNumber(raw, time), 3);
        return [v, v, v];
    }
    if (Array.isArray(raw)) {
        return [
            cleanNumber(evaluateMolangNumber(raw[0] ?? fallbackScalar, time), 3),
            cleanNumber(evaluateMolangNumber(raw[1] ?? fallbackScalar, time), 3),
            cleanNumber(evaluateMolangNumber(raw[2] ?? fallbackScalar, time), 3),
        ];
    }
    return [fallbackScalar, fallbackScalar, fallbackScalar];
}

function hasTimeExpression(raw: unknown): boolean {
    if (typeof raw === "string") {
        return /(anim_time|life_time|distance_moved|math\.)/i.test(raw);
    }
    if (Array.isArray(raw)) {
        return raw.some((item) => hasTimeExpression(item));
    }
    return false;
}

function parseChannelData(
    rawChannel: unknown,
    channel: AnimChannel,
    clipLength: number
): AnimKeyframe[] {
    const fallback = channel === "scale" ? 1 : 0;
    if (rawChannel === undefined || rawChannel === null) return [];

    // format statis atau ekspresi Molang langsung tanpa timestamp
    if (typeof rawChannel === "number" || typeof rawChannel === "string" || Array.isArray(rawChannel)) {
        if (hasTimeExpression(rawChannel)) {
            // sampling otomatis ekspresi Molang ke keyframe halus biar bisa diedit di timeline
            const steps = Math.max(8, Math.min(24, Math.round(clipLength * 8)));
            const out: AnimKeyframe[] = [];
            for (let i = 0; i <= steps; i += 1) {
                const t = cleanNumber((clipLength * i) / steps, 3);
                out.push({
                    id: generateAnimUid("kf"),
                    time: t,
                    value: parseTupleAtTime(rawChannel, t, fallback),
                    interpolation: "catmullrom",
                });
            }
            return out;
        }
        return [
            {
                id: generateAnimUid("kf"),
                time: 0,
                value: parseTupleAtTime(rawChannel, 0, fallback),
                interpolation: "linear",
            },
        ];
    }

    if (typeof rawChannel !== "object") return [];
    const obj = rawChannel as Record<string, unknown>;

    // cek apakah ini single keyframe object { post, pre, lerp_mode }
    if ("post" in obj || "pre" in obj || "vector" in obj) {
        const rawVal = obj.pre ?? obj.post ?? obj.vector;
        const val = parseTupleAtTime(rawVal, 0, fallback);
        const post = obj.pre && obj.post ? parseTupleAtTime(obj.post, 0, fallback) : undefined;
        const interp: AnimInterpolation = obj.lerp_mode === "catmullrom" ? "catmullrom" : "linear";
        return [{ id: generateAnimUid("kf"), time: 0, value: val, interpolation: interp, post }];
    }

    // format standar map timestamp keyframe (angka detik ke tuple atau object post/lerp_mode)
    const frames: AnimKeyframe[] = [];
    for (const [timeKey, entry] of Object.entries(obj)) {
        const time = cleanNumber(Number(timeKey), 4);
        if (!Number.isFinite(time) || time < 0) continue;
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
            const kfObj = entry as Record<string, unknown>;
            const rawPrimary = kfObj.pre ?? kfObj.post ?? kfObj.vector ?? [fallback, fallback, fallback];
            const value = parseTupleAtTime(rawPrimary, time, fallback);
            const post = kfObj.pre && kfObj.post ? parseTupleAtTime(kfObj.post, time, fallback) : undefined;
            const lerp = String(kfObj.lerp_mode || "linear").toLowerCase();
            const interpolation: AnimInterpolation =
                lerp === "catmullrom" ? "catmullrom" : lerp === "step" ? "step" : "linear";
            frames.push({
                id: generateAnimUid("kf"),
                time,
                value,
                interpolation,
                post,
            });
        } else {
            frames.push({
                id: generateAnimUid("kf"),
                time,
                value: parseTupleAtTime(entry, time, fallback),
                interpolation: "linear",
            });
        }
    }
    return sortKeyframes(frames);
}

function parseLoopMode(rawLoop: unknown): AnimLoopMode {
    if (rawLoop === "hold_on_last_frame" || rawLoop === "hold") return "hold";
    if (rawLoop === true || rawLoop === "loop") return "loop";
    return "once";
}

export function parseBedrockAnimationJson(raw: unknown): BedrockAnimationClip[] {
    if (!isBedrockAnimationDocument(raw)) return [];
    const doc = raw as { animations: Record<string, Record<string, unknown>> };
    const clips: BedrockAnimationClip[] = [];

    for (const [animName, animObj] of Object.entries(doc.animations)) {
        if (!animObj || typeof animObj !== "object") continue;
        const explicitLen = Number(animObj.animation_length);
        const provisionalLen = Number.isFinite(explicitLen) && explicitLen > 0 ? explicitLen : 2;
        const bonesOut: Record<string, BoneAnimationTrack> = {};
        let maxTime = 0;

        if (animObj.bones && typeof animObj.bones === "object") {
            for (const [boneName, boneRaw] of Object.entries(
                animObj.bones as Record<string, Record<string, unknown>>
            )) {
                if (!boneRaw || typeof boneRaw !== "object") continue;
                const track: BoneAnimationTrack = {
                    rotation: parseChannelData(boneRaw.rotation, "rotation", provisionalLen),
                    position: parseChannelData(boneRaw.position, "position", provisionalLen),
                    scale: parseChannelData(boneRaw.scale, "scale", provisionalLen),
                };
                for (const list of [track.rotation, track.position, track.scale]) {
                    for (const kf of list) {
                        if (kf.time > maxTime) maxTime = kf.time;
                    }
                }
                if (track.rotation.length || track.position.length || track.scale.length) {
                    bonesOut[boneName] = track;
                }
            }
        }

        const finalLen =
            Number.isFinite(explicitLen) && explicitLen > 0
                ? cleanNumber(explicitLen, 3)
                : Math.max(0.5, cleanNumber(maxTime, 3));

        clips.push({
            id: generateAnimUid("clip"),
            name: animName,
            loop: parseLoopMode(animObj.loop),
            length: finalLen,
            snappingFps: 20,
            bones: bonesOut,
        });
    }
    return clips;
}

// konversi animasi tertanam dari file bbmodel Blockbench ke format clip kita
export function parseBbmodelAnimations(rawBbmodel: Record<string, unknown>): BedrockAnimationClip[] {
    if (!Array.isArray(rawBbmodel.animations)) return [];
    const clips: BedrockAnimationClip[] = [];
    for (const item of rawBbmodel.animations) {
        if (!item || typeof item !== "object") continue;
        const a = item as Record<string, unknown>;
        const name = String(a.name || "animation.model.clip");
        const len = Number(a.length);
        const snapping = Number(a.snapping);
        const bonesOut: Record<string, BoneAnimationTrack> = {};

        if (a.animators && typeof a.animators === "object") {
            for (const animatorRaw of Object.values(a.animators as Record<string, Record<string, unknown>>)) {
                if (!animatorRaw || animatorRaw.type !== "bone") continue;
                const boneName = String(animatorRaw.name || "").trim();
                if (!boneName || !Array.isArray(animatorRaw.keyframes)) continue;
                const track = createEmptyBoneTrack();
                for (const kfRaw of animatorRaw.keyframes as Record<string, unknown>[]) {
                    const ch = String(kfRaw.channel || "") as AnimChannel;
                    if (ch !== "rotation" && ch !== "position" && ch !== "scale") continue;
                    const t = cleanNumber(Number(kfRaw.time) || 0, 4);
                    const dp = Array.isArray(kfRaw.data_points)
                        ? (kfRaw.data_points as Record<string, unknown>[])
                        : [];
                    const first = dp[0];
                    if (!first) continue;
                    const fb = ch === "scale" ? 1 : 0;
                    const val: Vec3 = [
                        cleanNumber(evaluateMolangNumber(first.x ?? fb, t), 3),
                        cleanNumber(evaluateMolangNumber(first.y ?? fb, t), 3),
                        cleanNumber(evaluateMolangNumber(first.z ?? fb, t), 3),
                    ];
                    let post: Vec3 | undefined;
                    if (dp[1]) {
                        post = [
                            cleanNumber(evaluateMolangNumber(dp[1].x ?? fb, t), 3),
                            cleanNumber(evaluateMolangNumber(dp[1].y ?? fb, t), 3),
                            cleanNumber(evaluateMolangNumber(dp[1].z ?? fb, t), 3),
                        ];
                    }
                    const interpRaw = String(kfRaw.interpolation || "linear").toLowerCase();
                    const interpolation: AnimInterpolation =
                        interpRaw === "catmullrom" ? "catmullrom" : interpRaw === "step" ? "step" : "linear";
                    track[ch].push({
                        id: generateAnimUid("kf"),
                        time: Math.max(0, t),
                        value: val,
                        interpolation,
                        post,
                    });
                }
                track.rotation = sortKeyframes(track.rotation);
                track.position = sortKeyframes(track.position);
                track.scale = sortKeyframes(track.scale);
                if (track.rotation.length || track.position.length || track.scale.length) {
                    bonesOut[boneName] = track;
                }
            }
        }

        clips.push({
            id: generateAnimUid("clip"),
            name,
            loop: parseLoopMode(a.loop),
            length: Number.isFinite(len) && len > 0 ? cleanNumber(len, 3) : 2,
            snappingFps: Number.isFinite(snapping) && snapping >= 1 ? Math.round(snapping) : 20,
            bones: bonesOut,
        });
    }
    return clips;
}

function serializeChannel(keyframes: AnimKeyframe[]): unknown {
    const sorted = sortKeyframes(keyframes);
    if (sorted.length === 0) return undefined;
    if (
        sorted.length === 1 &&
        Math.abs(sorted[0].time) < 1e-5 &&
        !sorted[0].post &&
        sorted[0].interpolation === "linear"
    ) {
        return sorted[0].value.map((n) => cleanNumber(n, 3));
    }
    const map: Record<string, unknown> = {};
    for (const kf of sorted) {
        const key = String(cleanNumber(kf.time, 4));
        const val = kf.value.map((n) => cleanNumber(n, 3));
        if (kf.post || kf.interpolation === "catmullrom" || kf.interpolation === "step") {
            const entry: Record<string, unknown> = {};
            if (kf.post) {
                entry.pre = val;
                entry.post = kf.post.map((n) => cleanNumber(n, 3));
            } else {
                entry.post = val;
            }
            if (kf.interpolation !== "linear") {
                entry.lerp_mode = kf.interpolation;
            }
            map[key] = entry;
        } else {
            map[key] = val;
        }
    }
    return map;
}

export function exportBedrockAnimationJson(
    clips: BedrockAnimationClip[]
): Record<string, unknown> {
    const animations: Record<string, unknown> = {};
    for (const clip of clips) {
        const bonesObj: Record<string, unknown> = {};
        for (const [boneName, track] of Object.entries(clip.bones)) {
            const bOut: Record<string, unknown> = {};
            const rot = serializeChannel(track.rotation);
            const pos = serializeChannel(track.position);
            const scl = serializeChannel(track.scale);
            if (rot !== undefined) bOut.rotation = rot;
            if (pos !== undefined) bOut.position = pos;
            if (scl !== undefined) bOut.scale = scl;
            if (Object.keys(bOut).length > 0) {
                bonesObj[boneName] = bOut;
            }
        }

        const animEntry: Record<string, unknown> = {};
        if (clip.loop === "loop") animEntry.loop = true;
        else if (clip.loop === "hold") animEntry.loop = "hold_on_last_frame";
        else animEntry.loop = false;

        animEntry.animation_length = cleanNumber(Math.max(0.1, clip.length), 3);
        if (Object.keys(bonesObj).length > 0) {
            animEntry.bones = bonesObj;
        }
        animations[clip.name || "animation.model.unnamed"] = animEntry;
    }

    return {
        format_version: "1.8.0",
        animations,
    };
}

// preset animasi siap pakai biar user bisa langsung tes playback 60fps di model humanoid atau custom
export function createPresetAnimation(
    preset: "idle" | "walk" | "wave",
    availableBoneNames: string[]
): BedrockAnimationClip {
    const findMatch = (candidates: string[]): string | null => {
        const lowerMap = new Map(availableBoneNames.map((n) => [n.toLowerCase(), n]));
        for (const c of candidates) {
            const hit = lowerMap.get(c.toLowerCase());
            if (hit) return hit;
        }
        return null;
    };

    const head = findMatch(["head", "hat"]) ?? availableBoneNames[0] ?? "head";
    const rightArm = findMatch(["rightArm", "right_arm", "arm_right", "rightSleeve"]);
    const leftArm = findMatch(["leftArm", "left_arm", "arm_left", "leftSleeve"]);
    const rightLeg = findMatch(["rightLeg", "right_leg", "leg_right", "rightPants"]);
    const leftLeg = findMatch(["leftLeg", "left_leg", "leg_left", "leftPants"]);
    const body = findMatch(["body", "waist", "torso"]);

    const kf = (time: number, value: Vec3, interpolation: AnimInterpolation = "catmullrom"): AnimKeyframe => ({
        id: generateAnimUid("kf"),
        time,
        value,
        interpolation,
    });

    if (preset === "walk") {
        const bones: Record<string, BoneAnimationTrack> = {};
        if (rightLeg) {
            bones[rightLeg] = {
                rotation: [kf(0, [32, 0, 0]), kf(0.5, [-32, 0, 0]), kf(1, [32, 0, 0])],
                position: [],
                scale: [],
            };
        }
        if (leftLeg) {
            bones[leftLeg] = {
                rotation: [kf(0, [-32, 0, 0]), kf(0.5, [32, 0, 0]), kf(1, [-32, 0, 0])],
                position: [],
                scale: [],
            };
        }
        if (rightArm) {
            bones[rightArm] = {
                rotation: [kf(0, [-26, 0, 0]), kf(0.5, [26, 0, 0]), kf(1, [-26, 0, 0])],
                position: [],
                scale: [],
            };
        }
        if (leftArm) {
            bones[leftArm] = {
                rotation: [kf(0, [26, 0, 0]), kf(0.5, [-26, 0, 0]), kf(1, [26, 0, 0])],
                position: [],
                scale: [],
            };
        }
        if (body) {
            bones[body] = {
                rotation: [],
                position: [kf(0, [0, 0, 0]), kf(0.25, [0, 0.7, 0]), kf(0.5, [0, 0, 0]), kf(0.75, [0, 0.7, 0]), kf(1, [0, 0, 0])],
                scale: [],
            };
        }
        if (Object.keys(bones).length === 0) {
            bones[head] = {
                rotation: [kf(0, [0, -15, 0]), kf(0.5, [0, 15, 0]), kf(1, [0, -15, 0])],
                position: [],
                scale: [],
            };
        }
        return {
            id: generateAnimUid("clip"),
            name: "animation.model.walk",
            loop: "loop",
            length: 1,
            snappingFps: 20,
            bones,
        };
    }

    if (preset === "wave") {
        const bones: Record<string, BoneAnimationTrack> = {};
        const arm = rightArm ?? leftArm ?? head;
        bones[arm] = {
            rotation: [
                kf(0, [0, 0, 0]),
                kf(0.25, [-145, 0, -18]),
                kf(0.5, [-145, 0, 18]),
                kf(0.75, [-145, 0, -18]),
                kf(1.0, [-145, 0, 18]),
                kf(1.35, [0, 0, 0]),
            ],
            position: [],
            scale: [],
        };
        if (head && head !== arm) {
            bones[head] = {
                rotation: [kf(0, [0, 0, 0]), kf(0.4, [-6, 10, -8]), kf(1.0, [-6, 10, -8]), kf(1.35, [0, 0, 0])],
                position: [],
                scale: [],
            };
        }
        return {
            id: generateAnimUid("clip"),
            name: "animation.model.wave",
            loop: "loop",
            length: 1.5,
            snappingFps: 20,
            bones,
        };
    }

    // default preset idle breathe
    const bones: Record<string, BoneAnimationTrack> = {};
    bones[head] = {
        rotation: [kf(0, [0, 0, 0]), kf(1.0, [3.5, 5, 0]), kf(2.0, [0, 0, 0])],
        position: [],
        scale: [],
    };
    if (rightArm) {
        bones[rightArm] = {
            rotation: [kf(0, [0, 0, 2]), kf(1.0, [0, 0, 6]), kf(2.0, [0, 0, 2])],
            position: [],
            scale: [],
        };
    }
    if (leftArm) {
        bones[leftArm] = {
            rotation: [kf(0, [0, 0, -2]), kf(1.0, [0, 0, -6]), kf(2.0, [0, 0, -2])],
            position: [],
            scale: [],
        };
    }
    return {
        id: generateAnimUid("clip"),
        name: "animation.model.idle",
        loop: "loop",
        length: 2,
        snappingFps: 20,
        bones,
    };
}

import type {
    AnimChannel,
    AnimKeyframe,
    BedrockAnimationClip,
    BonePoseDelta,
} from "../types/animation";
import type { Vec3 } from "../types/bedrock";

// parser ekspresi Molang ringan tanpa eval biar aman pas baca animation JSON Bedrock
interface Token {
    type: "num" | "id" | "op" | "lparen" | "rparen" | "comma" | "qmark" | "colon";
    value: string;
}

function tokenizeMolang(expr: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;
    const len = expr.length;
    while (i < len) {
        const ch = expr[i];
        if (/\s/.test(ch)) {
            i += 1;
            continue;
        }
        if ((ch >= "0" && ch <= "9") || (ch === "." && i + 1 < len && /\d/.test(expr[i + 1]))) {
            let start = i;
            while (i < len && /[\d.]/.test(expr[i])) i += 1;
            if (i < len && (expr[i] === "e" || expr[i] === "E")) {
                i += 1;
                if (i < len && (expr[i] === "+" || expr[i] === "-")) i += 1;
                while (i < len && /\d/.test(expr[i])) i += 1;
            }
            tokens.push({ type: "num", value: expr.slice(start, i) });
            continue;
        }
        if (/[a-zA-Z_]/.test(ch)) {
            const start = i;
            while (i < len && /[a-zA-Z0-9_.]/.test(expr[i])) i += 1;
            tokens.push({ type: "id", value: expr.slice(start, i).toLowerCase() });
            continue;
        }
        if (ch === "(") {
            tokens.push({ type: "lparen", value: ch });
            i += 1;
        } else if (ch === ")") {
            tokens.push({ type: "rparen", value: ch });
            i += 1;
        } else if (ch === ",") {
            tokens.push({ type: "comma", value: ch });
            i += 1;
        } else if (ch === "?") {
            tokens.push({ type: "qmark", value: ch });
            i += 1;
        } else if (ch === ":") {
            tokens.push({ type: "colon", value: ch });
            i += 1;
        } else {
            const two = expr.slice(i, i + 2);
            if (two === ">=" || two === "<=" || two === "==" || two === "!=" || two === "&&" || two === "||") {
                tokens.push({ type: "op", value: two });
                i += 2;
            } else if ("+-*/%<>!".includes(ch)) {
                tokens.push({ type: "op", value: ch });
                i += 1;
            } else {
                i += 1;
            }
        }
    }
    return tokens;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function evalMolangFunction(name: string, args: number[]): number {
    const a = args[0] ?? 0;
    const b = args[1] ?? 0;
    const c = args[2] ?? 0;
    // trigonometri Molang Bedrock selalu pake derajat bukan radian
    switch (name) {
        case "math.sin":
            return Math.sin(a * DEG_TO_RAD);
        case "math.cos":
            return Math.cos(a * DEG_TO_RAD);
        case "math.tan":
            return Math.tan(a * DEG_TO_RAD);
        case "math.asin":
            return Math.asin(Math.max(-1, Math.min(1, a))) * RAD_TO_DEG;
        case "math.acos":
            return Math.acos(Math.max(-1, Math.min(1, a))) * RAD_TO_DEG;
        case "math.atan":
            return Math.atan(a) * RAD_TO_DEG;
        case "math.atan2":
            return Math.atan2(a, b) * RAD_TO_DEG;
        case "math.abs":
            return Math.abs(a);
        case "math.floor":
            return Math.floor(a);
        case "math.ceil":
            return Math.ceil(a);
        case "math.round":
            return Math.round(a);
        case "math.trunc":
            return Math.trunc(a);
        case "math.min":
            return Math.min(a, b);
        case "math.max":
            return Math.max(a, b);
        case "math.clamp":
            return Math.max(b, Math.min(c, a));
        case "math.pow":
            return Math.pow(a, b);
        case "math.sqrt":
            return Math.sqrt(Math.max(0, a));
        case "math.mod":
            return b === 0 ? 0 : a % b;
        case "math.lerp":
            return a + (b - a) * c;
        case "math.hermite_blend": {
            const t = Math.max(0, Math.min(1, a));
            return 3 * t * t - 2 * t * t * t;
        }
        default:
            return 0;
    }
}

export function evaluateMolangNumber(input: unknown, animTime = 0): number {
    if (typeof input === "number") {
        return Number.isFinite(input) ? input : 0;
    }
    if (typeof input !== "string") return 0;
    const trimmed = input.trim();
    if (!trimmed) return 0;
    const direct = Number(trimmed);
    if (Number.isFinite(direct)) return direct;

    const tokens = tokenizeMolang(trimmed);
    if (tokens.length === 0) return 0;
    let pos = 0;

    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    const parseTernary = (): number => {
        const cond = parseComparison();
        if (peek()?.type === "qmark") {
            next();
            const truthy = parseTernary();
            if (peek()?.type === "colon") next();
            const falsy = parseTernary();
            return cond !== 0 ? truthy : falsy;
        }
        return cond;
    };

    const parseComparison = (): number => {
        let left = parseAddSub();
        while (peek()?.type === "op" && ["<", ">", "<=", ">=", "==", "!="].includes(peek()!.value)) {
            const op = next()!.value;
            const right = parseAddSub();
            if (op === "<") left = left < right ? 1 : 0;
            else if (op === ">") left = left > right ? 1 : 0;
            else if (op === "<=") left = left <= right ? 1 : 0;
            else if (op === ">=") left = left >= right ? 1 : 0;
            else if (op === "==") left = Math.abs(left - right) < 1e-6 ? 1 : 0;
            else if (op === "!=") left = Math.abs(left - right) >= 1e-6 ? 1 : 0;
        }
        return left;
    };

    const parseAddSub = (): number => {
        let left = parseMulDiv();
        while (peek()?.type === "op" && (peek()!.value === "+" || peek()!.value === "-")) {
            const op = next()!.value;
            const right = parseMulDiv();
            left = op === "+" ? left + right : left - right;
        }
        return left;
    };

    const parseMulDiv = (): number => {
        let left = parseUnary();
        while (peek()?.type === "op" && (peek()!.value === "*" || peek()!.value === "/" || peek()!.value === "%")) {
            const op = next()!.value;
            const right = parseUnary();
            if (op === "*") left *= right;
            else if (op === "/") left = right === 0 ? 0 : left / right;
            else left = right === 0 ? 0 : left % right;
        }
        return left;
    };

    const parseUnary = (): number => {
        if (peek()?.type === "op") {
            if (peek()!.value === "-") {
                next();
                return -parseUnary();
            }
            if (peek()!.value === "+") {
                next();
                return parseUnary();
            }
            if (peek()!.value === "!") {
                next();
                return parseUnary() === 0 ? 1 : 0;
            }
        }
        return parsePrimary();
    };

    const parsePrimary = (): number => {
        const tok = peek();
        if (!tok) return 0;
        if (tok.type === "num") {
            next();
            const n = Number(tok.value);
            return Number.isFinite(n) ? n : 0;
        }
        if (tok.type === "lparen") {
            next();
            const val = parseTernary();
            if (peek()?.type === "rparen") next();
            return val;
        }
        if (tok.type === "id") {
            next();
            if (peek()?.type === "lparen") {
                next();
                const args: number[] = [];
                if (peek()?.type !== "rparen") {
                    args.push(parseTernary());
                    while (peek()?.type === "comma") {
                        next();
                        args.push(parseTernary());
                    }
                }
                if (peek()?.type === "rparen") next();
                return evalMolangFunction(tok.value, args);
            }
            if (tok.value === "math.pi" || tok.value === "pi") return Math.PI;
            if (
                tok.value === "query.anim_time" ||
                tok.value === "q.anim_time" ||
                tok.value === "query.life_time" ||
                tok.value === "q.life_time" ||
                tok.value === "t"
            ) {
                return animTime;
            }
            if (
                tok.value === "query.modified_distance_moved" ||
                tok.value === "q.modified_distance_moved"
            ) {
                return animTime * 4;
            }
            if (tok.value === "query.modified_move_speed" || tok.value === "q.modified_move_speed") {
                return 1;
            }
            return 0;
        }
        next();
        return 0;
    };

    try {
        const res = parseTernary();
        return Number.isFinite(res) ? res : 0;
    } catch {
        return 0;
    }
}

export function sortKeyframes(keyframes: AnimKeyframe[]): AnimKeyframe[] {
    return [...keyframes].sort((a, b) => a.time - b.time);
}

// interpolasi spline kubik Catmull-Rom seragam biar gerakannya mulus kayak Blockbench sama Bedrock
function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
        0.5 *
        (2 * p1 +
            (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
}

export function evaluateChannel(
    keyframes: AnimKeyframe[],
    time: number,
    defaultValue: Vec3
): Vec3 {
    const count = keyframes.length;
    if (count === 0) return [defaultValue[0], defaultValue[1], defaultValue[2]];
    if (count === 1) {
        const k = keyframes[0];
        const v = time >= k.time && k.post ? k.post : k.value;
        return [v[0], v[1], v[2]];
    }

    const first = keyframes[0];
    if (time <= first.time) {
        const v = Math.abs(time - first.time) < 1e-6 && first.post ? first.post : first.value;
        return [v[0], v[1], v[2]];
    }

    const last = keyframes[count - 1];
    if (time >= last.time) {
        const v = last.post ?? last.value;
        return [v[0], v[1], v[2]];
    }

    // cari indeks segmen kiri k1 <= time <= k2
    let idx = 0;
    while (idx < count - 2 && keyframes[idx + 1].time <= time) {
        idx += 1;
    }

    const k1 = keyframes[idx];
    const k2 = keyframes[idx + 1];
    const span = k2.time - k1.time;
    const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (time - k1.time) / span)) : 0;
    const v1 = k1.post ?? k1.value;
    const v2 = k2.value;

    if (k1.interpolation === "step") {
        return [v1[0], v1[1], v1[2]];
    }

    if (k1.interpolation === "catmullrom" || k2.interpolation === "catmullrom") {
        const k0 = keyframes[Math.max(0, idx - 1)];
        const k3 = keyframes[Math.min(count - 1, idx + 2)];
        const v0 = k0.post ?? k0.value;
        const v3 = k3.value;
        return [
            catmullRomScalar(v0[0], v1[0], v2[0], v3[0], alpha),
            catmullRomScalar(v0[1], v1[1], v2[1], v3[1], alpha),
            catmullRomScalar(v0[2], v1[2], v2[2], v3[2], alpha),
        ];
    }

    return [
        v1[0] + (v2[0] - v1[0]) * alpha,
        v1[1] + (v2[1] - v1[1]) * alpha,
        v1[2] + (v2[2] - v1[2]) * alpha,
    ];
}

export function getDefaultChannelValue(channel: AnimChannel): Vec3 {
    return channel === "scale" ? [1, 1, 1] : [0, 0, 0];
}

export function evaluateAnimationAtTime(
    clip: BedrockAnimationClip,
    time: number
): Record<string, BonePoseDelta> {
    const out: Record<string, BonePoseDelta> = {};
    for (const [boneName, track] of Object.entries(clip.bones)) {
        const hasRot = track.rotation.length > 0;
        const hasPos = track.position.length > 0;
        const hasScale = track.scale.length > 0;
        if (!hasRot && !hasPos && !hasScale) continue;
        const delta: BonePoseDelta = {};
        if (hasPos) delta.position = evaluateChannel(track.position, time, [0, 0, 0]);
        if (hasRot) delta.rotation = evaluateChannel(track.rotation, time, [0, 0, 0]);
        if (hasScale) delta.scale = evaluateChannel(track.scale, time, [1, 1, 1]);
        out[boneName] = delta;
    }
    return out;
}

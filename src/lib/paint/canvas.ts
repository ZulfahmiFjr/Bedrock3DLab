import type { UvFaceRect } from "./uvLayout";

export type RgbaTuple = [number, number, number, number];

export interface PaintBuffer {
    width: number;
    height: number;
    data: Uint8ClampedArray;
}

export interface PaintDabOptions {
    colorHex: string;
    size: number;
    opacity: number;
    erase?: boolean;
    mirrorX?: boolean;
}

export interface PaintHistoryEntry {
    label: string;
    beforeWidth: number;
    beforeHeight: number;
    beforeData: Uint8ClampedArray;
    afterWidth: number;
    afterHeight: number;
    afterData: Uint8ClampedArray;
}

const MAX_PAINT_HISTORY = 40;

export const MINECRAFT_PALETTE: string[] = [
    "#181a1f",
    "#ffffff",
    "#9da3ae",
    "#575d69",
    "#e05555",
    "#d97c38",
    "#e8c547",
    "#55b864",
    "#3aa89b",
    "#4c8bf5",
    "#8e66e6",
    "#d868a6",
    "#f2c4a2",
    "#c98a5b",
    "#7c4d32",
    "#422a1d",
];

export function parseHexToRgba(hex: string, opacity = 1): RgbaTuple {
    const clean = String(hex || "#ffffff").trim().replace(/^#/, "");
    let r = 255;
    let g = 255;
    let b = 255;
    if (clean.length === 3) {
        r = parseInt(clean[0] + clean[0], 16) || 0;
        g = parseInt(clean[1] + clean[1], 16) || 0;
        b = parseInt(clean[2] + clean[2], 16) || 0;
    } else if (clean.length >= 6) {
        r = parseInt(clean.slice(0, 2), 16) || 0;
        g = parseInt(clean.slice(2, 4), 16) || 0;
        b = parseInt(clean.slice(4, 6), 16) || 0;
    }
    const a = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, opacity)) * 255)));
    return [r, g, b, a];
}

export function rgbaToHex(r: number, g: number, b: number): string {
    const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// algoritma garis piksel Bresenham biar coretan cepet ga bolong
export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    let cx = Math.round(x0);
    let cy = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);
    const points: [number, number][] = [];
    const dx = Math.abs(tx - cx);
    const dy = Math.abs(ty - cy);
    const sx = cx < tx ? 1 : -1;
    const sy = cy < ty ? 1 : -1;
    let err = dx - dy;

    while (true) {
        points.push([cx, cy]);
        if (cx === tx && cy === ty) break;
        const e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            cx += sx;
        }
        if (e2 < dx) {
            err += dx;
            cy += sy;
        }
    }
    return points;
}

function blendPixelAt(
    buf: PaintBuffer,
    x: number,
    y: number,
    rgba: RgbaTuple,
    erase: boolean
): boolean {
    if (x < 0 || y < 0 || x >= buf.width || y >= buf.height) return false;
    const idx = (y * buf.width + x) * 4;
    if (erase) {
        if (buf.data[idx + 3] === 0) return false;
        const factor = 1 - rgba[3] / 255;
        const nextA = Math.round(buf.data[idx + 3] * factor);
        if (nextA <= 0) {
            buf.data[idx] = 0;
            buf.data[idx + 1] = 0;
            buf.data[idx + 2] = 0;
            buf.data[idx + 3] = 0;
        } else {
            buf.data[idx + 3] = nextA;
        }
        return true;
    }

    const srcA = rgba[3] / 255;
    if (srcA <= 0) return false;
    if (srcA >= 0.999) {
        if (
            buf.data[idx] === rgba[0] &&
            buf.data[idx + 1] === rgba[1] &&
            buf.data[idx + 2] === rgba[2] &&
            buf.data[idx + 3] === 255
        ) {
            return false;
        }
        buf.data[idx] = rgba[0];
        buf.data[idx + 1] = rgba[1];
        buf.data[idx + 2] = rgba[2];
        buf.data[idx + 3] = 255;
        return true;
    }

    const dstA = buf.data[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return false;
    buf.data[idx] = Math.round((rgba[0] * srcA + buf.data[idx] * dstA * (1 - srcA)) / outA);
    buf.data[idx + 1] = Math.round((rgba[1] * srcA + buf.data[idx + 1] * dstA * (1 - srcA)) / outA);
    buf.data[idx + 2] = Math.round((rgba[2] * srcA + buf.data[idx + 2] * dstA * (1 - srcA)) / outA);
    buf.data[idx + 3] = Math.round(outA * 255);
    return true;
}

export function drawSquareDabBuffer(
    buf: PaintBuffer,
    px: number,
    py: number,
    opts: PaintDabOptions
): boolean {
    const size = Math.max(1, Math.min(32, Math.round(opts.size)));
    const half = Math.floor((size - 1) / 2);
    const rgba = parseHexToRgba(opts.colorHex, opts.opacity);
    const erase = Boolean(opts.erase);
    let changed = false;

    const stamp = (cx: number, cy: number) => {
        for (let dy = 0; dy < size; dy += 1) {
            for (let dx = 0; dx < size; dx += 1) {
                if (blendPixelAt(buf, cx - half + dx, cy - half + dy, rgba, erase)) {
                    changed = true;
                }
            }
        }
    };

    const rx = Math.floor(px);
    const ry = Math.floor(py);
    stamp(rx, ry);
    if (opts.mirrorX) {
        const mx = buf.width - 1 - rx;
        if (mx !== rx) stamp(mx, ry);
    }
    return changed;
}

export function drawLineBuffer(
    buf: PaintBuffer,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    opts: PaintDabOptions
): boolean {
    let changed = false;
    for (const [px, py] of bresenhamLine(x0, y0, x1, y1)) {
        if (drawSquareDabBuffer(buf, px, py, opts)) {
            changed = true;
        }
    }
    return changed;
}

export function drawRectBuffer(
    buf: PaintBuffer,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    opts: PaintDabOptions & { filled?: boolean }
): boolean {
    const minX = Math.max(0, Math.min(Math.floor(x0), Math.floor(x1)));
    const maxX = Math.min(buf.width - 1, Math.max(Math.floor(x0), Math.floor(x1)));
    const minY = Math.max(0, Math.min(Math.floor(y0), Math.floor(y1)));
    const maxY = Math.min(buf.height - 1, Math.max(Math.floor(y0), Math.floor(y1)));
    const rgba = parseHexToRgba(opts.colorHex, opts.opacity);
    const erase = Boolean(opts.erase);
    const filled = opts.filled !== false;
    let changed = false;

    const put = (x: number, y: number) => {
        if (blendPixelAt(buf, x, y, rgba, erase)) changed = true;
        if (opts.mirrorX) {
            const mx = buf.width - 1 - x;
            if (mx !== x && blendPixelAt(buf, mx, y, rgba, erase)) changed = true;
        }
    };

    for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
            if (filled || x === minX || x === maxX || y === minY || y === maxY) {
                put(x, y);
            }
        }
    }
    return changed;
}

export function floodFillBuffer(
    buf: PaintBuffer,
    startX: number,
    startY: number,
    colorHex: string,
    opacity = 1,
    tolerance = 12,
    mirrorX = false
): boolean {
    const runSingle = (sx: number, sy: number): boolean => {
        const ix = Math.floor(sx);
        const iy = Math.floor(sy);
        if (ix < 0 || iy < 0 || ix >= buf.width || iy >= buf.height) return false;

        const targetIdx = (iy * buf.width + ix) * 4;
        const tr = buf.data[targetIdx];
        const tg = buf.data[targetIdx + 1];
        const tb = buf.data[targetIdx + 2];
        const ta = buf.data[targetIdx + 3];
        const fill = parseHexToRgba(colorHex, opacity);

        // lewatin kalo warna tujuan udah persis sama biar ga muter sia-sia
        if (
            Math.abs(tr - fill[0]) === 0 &&
            Math.abs(tg - fill[1]) === 0 &&
            Math.abs(tb - fill[2]) === 0 &&
            Math.abs(ta - fill[3]) === 0
        ) {
            return false;
        }

        const tol = Math.max(0, Math.min(255, Math.round(tolerance)));
        const visited = new Uint8Array(buf.width * buf.height);
        const stack: number[] = [ix, iy];
        let changed = false;

        const matchesTarget = (x: number, y: number): boolean => {
            const p = y * buf.width + x;
            if (visited[p]) return false;
            const i = p * 4;
            return (
                Math.abs(buf.data[i] - tr) <= tol &&
                Math.abs(buf.data[i + 1] - tg) <= tol &&
                Math.abs(buf.data[i + 2] - tb) <= tol &&
                Math.abs(buf.data[i + 3] - ta) <= tol
            );
        };

        while (stack.length > 0) {
            const y = stack.pop()!;
            const x = stack.pop()!;
            const p = y * buf.width + x;
            if (visited[p] || !matchesTarget(x, y)) continue;
            visited[p] = 1;
            if (blendPixelAt(buf, x, y, fill, false)) {
                changed = true;
            }
            if (x > 0 && !visited[p - 1]) stack.push(x - 1, y);
            if (x + 1 < buf.width && !visited[p + 1]) stack.push(x + 1, y);
            if (y > 0 && !visited[p - buf.width]) stack.push(x, y - 1);
            if (y + 1 < buf.height && !visited[p + buf.width]) stack.push(x, y + 1);
        }
        return changed;
    };

    const primary = runSingle(startX, startY);
    if (mirrorX) {
        const mx = buf.width - 1 - Math.floor(startX);
        if (mx !== Math.floor(startX)) {
            return runSingle(mx, startY) || primary;
        }
    }
    return primary;
}

export function resizeBufferNearest(
    src: PaintBuffer,
    nextWidth: number,
    nextHeight: number,
    mode: "scale" | "clear" | "checker"
): PaintBuffer {
    const w = Math.max(8, Math.min(512, Math.round(nextWidth)));
    const h = Math.max(8, Math.min(512, Math.round(nextHeight)));
    const data = new Uint8ClampedArray(w * h * 4);

    if (mode === "clear") {
        return { width: w, height: h, data };
    }

    if (mode === "checker") {
        const cell = Math.max(2, Math.floor(w / 16));
        for (let y = 0; y < h; y += 1) {
            for (let x = 0; x < w; x += 1) {
                const dark = ((Math.floor(x / cell) + Math.floor(y / cell)) & 1) === 0;
                const v = dark ? 44 : 56;
                const i = (y * w + x) * 4;
                data[i] = v;
                data[i + 1] = v + 3;
                data[i + 2] = v + 10;
                data[i + 3] = 255;
            }
        }
        return { width: w, height: h, data };
    }

    for (let y = 0; y < h; y += 1) {
        const sy = Math.min(src.height - 1, Math.floor((y / h) * src.height));
        for (let x = 0; x < w; x += 1) {
            const sx = Math.min(src.width - 1, Math.floor((x / w) * src.width));
            const si = (sy * src.width + sx) * 4;
            const di = (y * w + x) * 4;
            data[di] = src.data[si];
            data[di + 1] = src.data[si + 1];
            data[di + 2] = src.data[si + 2];
            data[di + 3] = src.data[si + 3];
        }
    }
    return { width: w, height: h, data };
}

export class PaintUndoHistory {
    private undoStack: PaintHistoryEntry[] = [];
    private redoStack: PaintHistoryEntry[] = [];

    public get undoCount(): number {
        return this.undoStack.length;
    }

    public get redoCount(): number {
        return this.redoStack.length;
    }

    public clear(): void {
        this.undoStack = [];
        this.redoStack = [];
    }

    public push(entry: PaintHistoryEntry): void {
        this.undoStack.push(entry);
        if (this.undoStack.length > MAX_PAINT_HISTORY) {
            this.undoStack.shift();
        }
        this.redoStack = [];
    }

    public undo(): PaintHistoryEntry | null {
        const entry = this.undoStack.pop();
        if (!entry) return null;
        this.redoStack.push(entry);
        return entry;
    }

    public redo(): PaintHistoryEntry | null {
        const entry = this.redoStack.pop();
        if (!entry) return null;
        this.undoStack.push(entry);
        return entry;
    }
}

export class TexturePainter {
    public readonly canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private buffer: PaintBuffer;
    private history = new PaintUndoHistory();
    private strokeBefore: { width: number; height: number; data: Uint8ClampedArray } | null = null;
    private strokeDirty = false;
    private lastStrokePoint: [number, number] | null = null;

    constructor(width = 64, height = 64) {
        this.canvas = document.createElement("canvas");
        this.canvas.width = width;
        this.canvas.height = height;
        const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Canvas 2D context tidak tersedia");
        this.ctx = ctx;
        this.ctx.imageSmoothingEnabled = false;
        this.buffer = {
            width,
            height,
            data: new Uint8ClampedArray(width * height * 4),
        };
    }

    public get width(): number {
        return this.buffer.width;
    }

    public get height(): number {
        return this.buffer.height;
    }

    public get undoCount(): number {
        return this.history.undoCount;
    }

    public get redoCount(): number {
        return this.history.redoCount;
    }

    private flushBufferToCanvas(): void {
        if (this.canvas.width !== this.buffer.width || this.canvas.height !== this.buffer.height) {
            this.canvas.width = this.buffer.width;
            this.canvas.height = this.buffer.height;
            this.ctx.imageSmoothingEnabled = false;
        }
        const imgData = new ImageData(
            new Uint8ClampedArray(this.buffer.data),
            this.buffer.width,
            this.buffer.height
        );
        this.ctx.putImageData(imgData, 0, 0);
    }

    public async loadFromUrl(url: string, clearHistory = true): Promise<{ width: number; height: number }> {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.crossOrigin = "anonymous";
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error("Gagal decode gambar tekstur"));
            el.src = url;
        });
        const w = Math.max(1, img.naturalWidth || 64);
        const h = Math.max(1, img.naturalHeight || 64);
        this.canvas.width = w;
        this.canvas.height = h;
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.clearRect(0, 0, w, h);
        this.ctx.drawImage(img, 0, 0, w, h);
        const raw = this.ctx.getImageData(0, 0, w, h);
        this.buffer = {
            width: w,
            height: h,
            data: new Uint8ClampedArray(raw.data),
        };
        if (clearHistory) {
            this.history.clear();
        }
        this.strokeBefore = null;
        this.strokeDirty = false;
        this.lastStrokePoint = null;
        return { width: w, height: h };
    }

    public beginStroke(): void {
        this.strokeBefore = {
            width: this.buffer.width,
            height: this.buffer.height,
            data: new Uint8ClampedArray(this.buffer.data),
        };
        this.strokeDirty = false;
        this.lastStrokePoint = null;
    }

    public paintPoint(px: number, py: number, opts: PaintDabOptions): boolean {
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        let changed = false;
        if (this.lastStrokePoint) {
            changed = drawLineBuffer(
                this.buffer,
                this.lastStrokePoint[0],
                this.lastStrokePoint[1],
                ix,
                iy,
                opts
            );
        } else {
            changed = drawSquareDabBuffer(this.buffer, ix, iy, opts);
        }
        this.lastStrokePoint = [ix, iy];
        if (changed) {
            this.strokeDirty = true;
            this.flushBufferToCanvas();
        }
        return changed;
    }

    public paintLineSegment(
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        opts: PaintDabOptions
    ): boolean {
        const changed = drawLineBuffer(this.buffer, x0, y0, x1, y1, opts);
        if (changed) {
            this.strokeDirty = true;
            this.flushBufferToCanvas();
        }
        return changed;
    }

    public paintRectangle(
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        opts: PaintDabOptions & { filled?: boolean }
    ): boolean {
        const changed = drawRectBuffer(this.buffer, x0, y0, x1, y1, opts);
        if (changed) {
            this.strokeDirty = true;
            this.flushBufferToCanvas();
        }
        return changed;
    }

    public floodFill(
        px: number,
        py: number,
        colorHex: string,
        opacity: number,
        tolerance: number,
        mirrorX: boolean
    ): boolean {
        this.beginStroke();
        const changed = floodFillBuffer(this.buffer, px, py, colorHex, opacity, tolerance, mirrorX);
        if (changed) {
            this.strokeDirty = true;
            this.flushBufferToCanvas();
            return this.commitStroke("Flood fill");
        }
        this.strokeBefore = null;
        return false;
    }

    public sampleColor(px: number, py: number): { hex: string; alpha: number } | null {
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        if (ix < 0 || iy < 0 || ix >= this.buffer.width || iy >= this.buffer.height) return null;
        const idx = (iy * this.buffer.width + ix) * 4;
        return {
            hex: rgbaToHex(this.buffer.data[idx], this.buffer.data[idx + 1], this.buffer.data[idx + 2]),
            alpha: this.buffer.data[idx + 3] / 255,
        };
    }

    public commitStroke(label: string): boolean {
        this.lastStrokePoint = null;
        if (!this.strokeBefore || !this.strokeDirty) {
            this.strokeBefore = null;
            this.strokeDirty = false;
            return false;
        }
        this.history.push({
            label,
            beforeWidth: this.strokeBefore.width,
            beforeHeight: this.strokeBefore.height,
            beforeData: this.strokeBefore.data,
            afterWidth: this.buffer.width,
            afterHeight: this.buffer.height,
            afterData: new Uint8ClampedArray(this.buffer.data),
        });
        this.strokeBefore = null;
        this.strokeDirty = false;
        return true;
    }

    public stampUvTemplate(rects: UvFaceRect[], uvWidth: number, uvHeight: number): boolean {
        if (rects.length === 0) return false;
        this.beginStroke();
        const scaleX = this.buffer.width / Math.max(1, uvWidth);
        const scaleY = this.buffer.height / Math.max(1, uvHeight);
        let changed = false;

        for (const r of rects) {
            const x0 = Math.floor(r.x * scaleX);
            const y0 = Math.floor(r.y * scaleY);
            const x1 = Math.max(x0, Math.ceil((r.x + r.w) * scaleX) - 1);
            const y1 = Math.max(y0, Math.ceil((r.y + r.h) * scaleY) - 1);
            // isi dasar tipis sama pinggiran tegas warna tiap face biar gampang dicat ulang
            if (
                drawRectBuffer(this.buffer, x0, y0, x1, y1, {
                    colorHex: r.color,
                    size: 1,
                    opacity: 0.32,
                    filled: true,
                })
            ) {
                changed = true;
            }
            if (
                drawRectBuffer(this.buffer, x0, y0, x1, y1, {
                    colorHex: r.color,
                    size: 1,
                    opacity: 0.9,
                    filled: false,
                })
            ) {
                changed = true;
            }
        }
        if (changed) {
            this.strokeDirty = true;
            this.flushBufferToCanvas();
            return this.commitStroke("Generate UV template");
        }
        this.strokeBefore = null;
        return false;
    }

    public resize(nextWidth: number, nextHeight: number, mode: "scale" | "clear" | "checker"): boolean {
        this.beginStroke();
        this.buffer = resizeBufferNearest(this.buffer, nextWidth, nextHeight, mode);
        this.strokeDirty = true;
        this.flushBufferToCanvas();
        return this.commitStroke(`Resize texture ${this.buffer.width}x${this.buffer.height}`);
    }

    public undo(): boolean {
        const entry = this.history.undo();
        if (!entry) return false;
        this.buffer = {
            width: entry.beforeWidth,
            height: entry.beforeHeight,
            data: new Uint8ClampedArray(entry.beforeData),
        };
        this.flushBufferToCanvas();
        return true;
    }

    public redo(): boolean {
        const entry = this.history.redo();
        if (!entry) return false;
        this.buffer = {
            width: entry.afterWidth,
            height: entry.afterHeight,
            data: new Uint8ClampedArray(entry.afterData),
        };
        this.flushBufferToCanvas();
        return true;
    }

    public clearHistory(): void {
        this.history.clear();
    }

    public toDataUrl(): string {
        return this.canvas.toDataURL("image/png");
    }

    public downloadPng(fileName: string): void {
        const link = document.createElement("a");
        link.download = fileName;
        link.href = this.toDataUrl();
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}

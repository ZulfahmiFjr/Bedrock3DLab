<script lang="ts">
    import { onMount } from "svelte";
    import Brush from "@lucide/svelte/icons/brush";
    import Download from "@lucide/svelte/icons/download";
    import Eraser from "@lucide/svelte/icons/eraser";
    import FlipHorizontal2 from "@lucide/svelte/icons/flip-horizontal-2";
    import Grid3x3 from "@lucide/svelte/icons/grid-3x3";
    import Hand from "@lucide/svelte/icons/hand";
    import LayoutGrid from "@lucide/svelte/icons/layout-grid";
    import Minus from "@lucide/svelte/icons/minus";
    import PaintBucket from "@lucide/svelte/icons/paint-bucket";
    import Paintbrush from "@lucide/svelte/icons/paintbrush";
    import Pipette from "@lucide/svelte/icons/pipette";
    import Redo2 from "@lucide/svelte/icons/redo-2";
    import Square from "@lucide/svelte/icons/square";
    import Undo2 from "@lucide/svelte/icons/undo-2";
    import ZoomIn from "@lucide/svelte/icons/zoom-in";
    import ZoomOut from "@lucide/svelte/icons/zoom-out";
    import type { FaceDirection } from "../lib/types/bedrock";
    import type { PaintTool } from "../lib/types/workbench";
    import type { DocumentSnapshot } from "../lib/engine/undo";
    import { cleanNumber } from "../lib/bedrock/exporter";
    import { ensurePerFaceEntry } from "../lib/bedrock/modeling";
    import { bresenhamLine, MINECRAFT_PALETTE } from "../lib/paint/canvas";
    import { hitTestUvRects, type UvFaceRect } from "../lib/paint/uvLayout";
    import { workbench } from "../lib/state/workbench.svelte";

    type CornerHandle = "nw" | "ne" | "sw" | "se";

    const PAINT_TOOLS: { id: PaintTool; label: string }[] = [
        { id: "brush", label: "Brush" },
        { id: "eraser", label: "Eraser" },
        { id: "fill", label: "Fill" },
        { id: "eyedropper", label: "Picker" },
        { id: "line", label: "Line" },
        { id: "rect", label: "Rect" },
    ];

    const RESIZE_PRESETS = [16, 32, 64, 128];

    let stageWrapEl = $state<HTMLDivElement | null>(null);
    let stageCanvasEl = $state<HTMLCanvasElement | null>(null);
    let stageW = $state(260);
    let stageH = $state(240);

    let zoom = $state(1);
    let panX = $state(0);
    let panY = $state(0);
    let panMode = $state(false);
    let spaceHeld = $state(false);
    let hoverPx = $state<[number, number] | null>(null);
    let hoverUv = $state<[number, number] | null>(null);
    let colorHexDraft = $state(workbench.paintColor);
    let shapePreview = $state<{
        kind: "line" | "rect";
        x0: number;
        y0: number;
        x1: number;
        y1: number;
    } | null>(null);

    // state drag aktif di kanvas 2D (pan, paint stroke, atau geser/resize UV)
    let activeMode:
        | { kind: "pan"; startX: number; startY: number; origPanX: number; origPanY: number }
        | { kind: "paint-free" }
        | { kind: "paint-shape"; shape: "line" | "rect"; x0: number; y0: number }
        | {
              kind: "uv-box";
              startU: number;
              startV: number;
              origU: number;
              origV: number;
              before: DocumentSnapshot | null;
          }
        | {
              kind: "uv-face-move";
              face: FaceDirection;
              startU: number;
              startV: number;
              origU: number;
              origV: number;
              before: DocumentSnapshot | null;
          }
        | {
              kind: "uv-face-resize";
              face: FaceDirection;
              handle: CornerHandle;
              startU: number;
              startV: number;
              origX: number;
              origY: number;
              origW: number;
              origH: number;
              signW: number;
              signH: number;
              before: DocumentSnapshot | null;
          }
        | null = null;

    $effect(() => {
        colorHexDraft = workbench.paintColor;
    });

    function getDrawBox() {
        const texW = Math.max(1, workbench.paintTexWidth);
        const texH = Math.max(1, workbench.paintTexHeight);
        const uvDim = workbench.getUvDimensions();
        const pad = 12;
        const availW = Math.max(40, stageW - pad * 2);
        const availH = Math.max(40, stageH - pad * 2);
        const baseScale = Math.min(availW / texW, availH / texH);
        const drawW = texW * baseScale * zoom;
        const drawH = texH * baseScale * zoom;
        const originX = (stageW - drawW) * 0.5 + panX;
        const originY = (stageH - drawH) * 0.5 + panY;
        return {
            originX,
            originY,
            drawW,
            drawH,
            texW,
            texH,
            uvW: uvDim.width,
            uvH: uvDim.height,
        };
    }

    function clientToStageCoords(clientX: number, clientY: number) {
        if (!stageCanvasEl) {
            return { lx: 0, ly: 0, px: 0, py: 0, u: 0, v: 0, inBounds: false };
        }
        const rect = stageCanvasEl.getBoundingClientRect();
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        const box = getDrawBox();
        const nx = (lx - box.originX) / box.drawW;
        const ny = (ly - box.originY) / box.drawH;
        const px = Math.floor(nx * box.texW);
        const py = Math.floor(ny * box.texH);
        const u = nx * box.uvW;
        const v = ny * box.uvH;
        const inBounds = px >= 0 && py >= 0 && px < box.texW && py < box.texH;
        return { lx, ly, px, py, u, v, inBounds };
    }

    function getCornerHandlesScreen(r: UvFaceRect, box: ReturnType<typeof getDrawBox>) {
        const sx = box.drawW / box.uvW;
        const sy = box.drawH / box.uvH;
        const x0 = box.originX + r.x * sx;
        const y0 = box.originY + r.y * sy;
        const x1 = box.originX + (r.x + r.w) * sx;
        const y1 = box.originY + (r.y + r.h) * sy;
        return [
            { id: "nw" as CornerHandle, x: x0, y: y0 },
            { id: "ne" as CornerHandle, x: x1, y: y0 },
            { id: "sw" as CornerHandle, x: x0, y: y1 },
            { id: "se" as CornerHandle, x: x1, y: y1 },
        ];
    }

    function resetView() {
        zoom = 1;
        panX = 0;
        panY = 0;
    }

    function adjustZoom(factor: number, pivotLx?: number, pivotLy?: number) {
        const prevZoom = zoom;
        const nextZoom = Math.max(0.75, Math.min(16, Number((zoom * factor).toFixed(3))));
        if (nextZoom === prevZoom) return;
        if (pivotLx !== undefined && pivotLy !== undefined) {
            const ratio = nextZoom / prevZoom;
            const cx = stageW * 0.5;
            const cy = stageH * 0.5;
            panX = pivotLx - cx - (pivotLx - cx - panX) * ratio;
            panY = pivotLy - cy - (pivotLy - cy - panY) * ratio;
        }
        zoom = nextZoom;
    }

    function redrawStage() {
        const canvas = stageCanvasEl;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cw = Math.max(1, Math.round(stageW * dpr));
        const ch = Math.max(1, Math.round(stageH * dpr));
        if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.save();
        ctx.scale(dpr, dpr);

        // latar gelap netral
        ctx.fillStyle = "#101217";
        ctx.fillRect(0, 0, stageW, stageH);

        const box = getDrawBox();
        const { originX, originY, drawW, drawH, texW, texH, uvW, uvH } = box;

        // papan catur transparan di belakang kanvas tekstur
        ctx.save();
        ctx.beginPath();
        ctx.rect(originX, originY, drawW, drawH);
        ctx.clip();
        const checkSize = Math.max(6, Math.min(16, drawW / 16));
        for (let y = originY; y < originY + drawH; y += checkSize) {
            const row = Math.floor((y - originY) / checkSize);
            for (let x = originX; x < originX + drawW; x += checkSize) {
                const col = Math.floor((x - originX) / checkSize);
                ctx.fillStyle = (row + col) % 2 === 0 ? "#1b1f27" : "#242934";
                ctx.fillRect(x, y, checkSize + 0.5, checkSize + 0.5);
            }
        }

        // gambar tekstur aktif dgan nearest-neighbor tajam
        const paintCanvas = workbench.getPaintCanvas();
        if (paintCanvas) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(paintCanvas, originX, originY, drawW, drawH);
        }

        // grid piksel halus pas zoom cukup dekat
        const pxScaleX = drawW / texW;
        const pxScaleY = drawH / texH;
        if (workbench.paintShowGrid && pxScaleX >= 4) {
            ctx.beginPath();
            ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
            ctx.lineWidth = 1;
            for (let x = 1; x < texW; x += 1) {
                const sx = Math.round(originX + x * pxScaleX) + 0.5;
                ctx.moveTo(sx, originY);
                ctx.lineTo(sx, originY + drawH);
            }
            for (let y = 1; y < texH; y += 1) {
                const sy = Math.round(originY + y * pxScaleY) + 0.5;
                ctx.moveTo(originX, sy);
                ctx.lineTo(originX + drawW, sy);
            }
            ctx.stroke();
        }

        // garis tengah simetri X pas mirror aktif
        if (workbench.uvCanvasMode === "paint" && workbench.paintMirrorX) {
            ctx.save();
            ctx.strokeStyle = "rgba(74, 198, 198, 0.75)";
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 3]);
            const midX = Math.round(originX + drawW * 0.5) + 0.5;
            ctx.beginPath();
            ctx.moveTo(midX, originY);
            ctx.lineTo(midX, originY + drawH);
            ctx.stroke();
            ctx.restore();
        }

        // pratinjau sementara alat Line atau Rect sebelum dilepas
        if (workbench.uvCanvasMode === "paint" && shapePreview) {
            ctx.fillStyle = workbench.paintColor;
            ctx.globalAlpha = Math.max(0.35, workbench.paintOpacity * 0.8);
            if (shapePreview.kind === "line") {
                const pts = bresenhamLine(
                    shapePreview.x0,
                    shapePreview.y0,
                    shapePreview.x1,
                    shapePreview.y1
                );
                const sz = Math.max(1, workbench.paintSize);
                const half = Math.floor((sz - 1) / 2);
                for (const [gx, gy] of pts) {
                    ctx.fillRect(
                        originX + (gx - half) * pxScaleX,
                        originY + (gy - half) * pxScaleY,
                        sz * pxScaleX,
                        sz * pxScaleY
                    );
                }
            } else {
                const minX = Math.min(shapePreview.x0, shapePreview.x1);
                const maxX = Math.max(shapePreview.x0, shapePreview.x1);
                const minY = Math.min(shapePreview.y0, shapePreview.y1);
                const maxY = Math.max(shapePreview.y0, shapePreview.y1);
                const rx = originX + minX * pxScaleX;
                const ry = originY + minY * pxScaleY;
                const rw = (maxX - minX + 1) * pxScaleX;
                const rh = (maxY - minY + 1) * pxScaleY;
                if (workbench.paintRectFilled) {
                    ctx.fillRect(rx, ry, rw, rh);
                } else {
                    ctx.strokeStyle = workbench.paintColor;
                    ctx.lineWidth = Math.max(1, pxScaleX);
                    ctx.strokeRect(rx + pxScaleX * 0.5, ry + pxScaleY * 0.5, Math.max(0, rw - pxScaleX), Math.max(0, rh - pxScaleY));
                }
            }
            ctx.globalAlpha = 1;
        }
        ctx.restore();

        // bingkai luar kanvas tekstur
        ctx.strokeStyle = "#3a4152";
        ctx.lineWidth = 1;
        ctx.strokeRect(originX - 0.5, originY - 0.5, drawW + 1, drawH + 1);

        // overlay UV cube terpilih sama seluruh model
        const showUv = workbench.uvCanvasMode === "uv" || workbench.paintShowUvOverlay;
        if (showUv) {
            const uvScaleX = drawW / uvW;
            const uvScaleY = drawH / uvH;
            const selectedRects = workbench.getSelectedCubeUvRects();

            if (workbench.paintShowAllUvs || (workbench.uvCanvasMode === "uv" && selectedRects.length === 0)) {
                const allRects = workbench.getAllGeometryUvRects();
                ctx.strokeStyle = "rgba(170, 185, 212, 0.28)";
                ctx.lineWidth = 1;
                for (const r of allRects) {
                    ctx.strokeRect(
                        originX + r.x * uvScaleX,
                        originY + r.y * uvScaleY,
                        r.w * uvScaleX,
                        r.h * uvScaleY
                    );
                }
            }

            if (selectedRects.length > 0) {
                const isUvEdit = workbench.uvCanvasMode === "uv";
                const boxBounds = workbench.getSelectedBoxUvBounds();
                if (boxBounds && isUvEdit) {
                    ctx.save();
                    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
                    ctx.lineWidth = 1;
                    ctx.setLineDash([4, 3]);
                    ctx.strokeRect(
                        originX + boxBounds.x * uvScaleX,
                        originY + boxBounds.y * uvScaleY,
                        boxBounds.w * uvScaleX,
                        boxBounds.h * uvScaleY
                    );
                    ctx.restore();
                }

                for (const r of selectedRects) {
                    const rx = originX + r.x * uvScaleX;
                    const ry = originY + r.y * uvScaleY;
                    const rw = r.w * uvScaleX;
                    const rh = r.h * uvScaleY;
                    const isActiveFace = !r.isBoxUv && r.face === workbench.activeUvFace;

                    if (isUvEdit) {
                        ctx.fillStyle = `${r.color}${isActiveFace ? "48" : "29"}`;
                        ctx.fillRect(rx, ry, rw, rh);
                    }
                    ctx.strokeStyle = isActiveFace ? "#ffffff" : r.color;
                    ctx.lineWidth = isActiveFace ? 1.8 : isUvEdit ? 1.25 : 1;
                    ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));

                    if (isUvEdit && rw >= 14 && rh >= 12) {
                        ctx.fillStyle = "#ffffff";
                        ctx.font = "600 10px ui-monospace, monospace";
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(r.shortLabel, rx + rw * 0.5, ry + rh * 0.5);
                    }
                }

                // gagang resize pojok buat face aktif di mode Per-Face UV
                if (isUvEdit) {
                    const activeRect = selectedRects.find(
                        (r) => !r.isBoxUv && r.face === workbench.activeUvFace
                    );
                    if (activeRect) {
                        const handles = getCornerHandlesScreen(activeRect, box);
                        for (const h of handles) {
                            ctx.fillStyle = "#ffffff";
                            ctx.strokeStyle = "#111318";
                            ctx.lineWidth = 1.2;
                            ctx.fillRect(h.x - 3.5, h.y - 3.5, 7, 7);
                            ctx.strokeRect(h.x - 3.5, h.y - 3.5, 7, 7);
                        }
                    }
                }
            }
        }

        // kursor kuas piksel waktu hover di mode Paint
        if (
            workbench.uvCanvasMode === "paint" &&
            !panMode &&
            !spaceHeld &&
            hoverPx &&
            (workbench.paintTool === "brush" || workbench.paintTool === "eraser")
        ) {
            const [hx, hy] = hoverPx;
            const sz = Math.max(1, workbench.paintSize);
            const half = Math.floor((sz - 1) / 2);
            const drawFootprint = (cx: number, cy: number, color: string) => {
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.2;
                ctx.strokeRect(
                    originX + (cx - half) * pxScaleX + 0.5,
                    originY + (cy - half) * pxScaleY + 0.5,
                    sz * pxScaleX - 1,
                    sz * pxScaleY - 1
                );
            };
            drawFootprint(hx, hy, "#ffffff");
            if (workbench.paintMirrorX) {
                const mx = texW - 1 - hx;
                if (mx !== hx) drawFootprint(mx, hy, "rgba(74, 198, 198, 0.9)");
            }
        }

        ctx.restore();
    }

    // gambar ulang tiap kali tekstur, seleksi, UV, zoom, atau hover berubah
    $effect(() => {
        void workbench.textureVersion;
        void workbench.selection;
        void workbench.selectedCubeTransform;
        void workbench.uvCanvasMode;
        void workbench.paintTool;
        void workbench.paintSize;
        void workbench.paintColor;
        void workbench.paintOpacity;
        void workbench.paintMirrorX;
        void workbench.paintRectFilled;
        void workbench.paintShowGrid;
        void workbench.paintShowUvOverlay;
        void workbench.paintShowAllUvs;
        void workbench.activeUvFace;
        void workbench.paintTexWidth;
        void workbench.paintTexHeight;
        void stageW;
        void stageH;
        void zoom;
        void panX;
        void panY;
        void hoverPx;
        void shapePreview;
        redrawStage();
    });

    onMount(() => {
        if (!stageWrapEl) return;
        const ro = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            stageW = Math.max(120, Math.floor(entry.contentRect.width));
            stageH = Math.max(140, Math.floor(entry.contentRect.height));
        });
        ro.observe(stageWrapEl);

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code === "Space") spaceHeld = true;
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.code === "Space") spaceHeld = false;
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);

        return () => {
            ro.disconnect();
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
        };
    });

    function onWheel(event: WheelEvent) {
        event.preventDefault();
        const pos = clientToStageCoords(event.clientX, event.clientY);
        const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18;
        adjustZoom(factor, pos.lx, pos.ly);
    }

    function onPointerDown(event: PointerEvent) {
        if (!stageCanvasEl) return;
        stageCanvasEl.setPointerCapture(event.pointerId);
        const pos = clientToStageCoords(event.clientX, event.clientY);

        // tombol tengah, klik kanan, Space, atau tombol Hand selalu geser kamera 2D
        if (event.button === 1 || event.button === 2 || panMode || spaceHeld) {
            event.preventDefault();
            activeMode = {
                kind: "pan",
                startX: event.clientX,
                startY: event.clientY,
                origPanX: panX,
                origPanY: panY,
            };
            return;
        }
        if (event.button !== 0) return;

        if (workbench.uvCanvasMode === "uv") {
            const selectedRects = workbench.getSelectedCubeUvRects();
            if (selectedRects.length === 0) return;
            const box = getDrawBox();
            const isBoxUv = selectedRects[0].isBoxUv;

            if (isBoxUv) {
                const bounds = workbench.getSelectedBoxUvBounds();
                const hitFace = hitTestUvRects(selectedRects, pos.u, pos.v);
                const insideBounds =
                    bounds &&
                    pos.u >= bounds.x &&
                    pos.u <= bounds.x + bounds.w &&
                    pos.v >= bounds.y &&
                    pos.v <= bounds.y + bounds.h;
                if (hitFace || insideBounds) {
                    const cur = workbench.selectedCubeTransform?.boxUv ?? [0, 0];
                    activeMode = {
                        kind: "uv-box",
                        startU: pos.u,
                        startV: pos.v,
                        origU: cur[0],
                        origV: cur[1],
                        before: workbench.beginNumericEdit(),
                    };
                }
                return;
            }

            // cek dulu apakah kena gagang pojok face aktif buat resize UV
            const activeRect = selectedRects.find((r) => r.face === workbench.activeUvFace);
            if (activeRect) {
                const handles = getCornerHandlesScreen(activeRect, box);
                const hitHandle = handles.find(
                    (h) => Math.hypot(pos.lx - h.x, pos.ly - h.y) <= 10
                );
                if (hitHandle) {
                    activeMode = {
                        kind: "uv-face-resize",
                        face: activeRect.face,
                        handle: hitHandle.id,
                        startU: pos.u,
                        startV: pos.v,
                        origX: activeRect.x,
                        origY: activeRect.y,
                        origW: activeRect.w,
                        origH: activeRect.h,
                        signW: activeRect.rawW < 0 ? -1 : 1,
                        signH: activeRect.rawH < 0 ? -1 : 1,
                        before: workbench.beginNumericEdit(),
                    };
                    return;
                }
            }

            const hitFace = hitTestUvRects(selectedRects, pos.u, pos.v, workbench.activeUvFace);
            if (hitFace) {
                workbench.activeUvFace = hitFace.face;
                activeMode = {
                    kind: "uv-face-move",
                    face: hitFace.face,
                    startU: pos.u,
                    startV: pos.v,
                    origU: hitFace.rawU,
                    origV: hitFace.rawV,
                    before: workbench.beginNumericEdit(),
                };
            }
            return;
        }

        // mode Pixel Paint 2D
        if (!pos.inBounds) return;
        if (workbench.paintTool === "eyedropper") {
            const hex = workbench.pickColorAt(pos.px, pos.py);
            if (hex) {
                workbench.paintTool = "brush";
                workbench.pushToast("info", `Warna dipilih: ${hex}`);
            }
            return;
        }
        if (workbench.paintTool === "fill") {
            workbench.paintFloodFill(pos.px, pos.py);
            return;
        }
        if (workbench.paintTool === "line" || workbench.paintTool === "rect") {
            activeMode = {
                kind: "paint-shape",
                shape: workbench.paintTool,
                x0: pos.px,
                y0: pos.py,
            };
            shapePreview = {
                kind: workbench.paintTool,
                x0: pos.px,
                y0: pos.py,
                x1: pos.px,
                y1: pos.py,
            };
            return;
        }

        activeMode = { kind: "paint-free" };
        workbench.startPaintStroke();
        workbench.paintPixel(pos.px, pos.py);
    }

    function onPointerMove(event: PointerEvent) {
        const pos = clientToStageCoords(event.clientX, event.clientY);
        hoverPx = pos.inBounds ? [pos.px, pos.py] : null;
        hoverUv = [cleanNumber(pos.u, 1), cleanNumber(pos.v, 1)];

        if (!activeMode) return;
        if (activeMode.kind === "pan") {
            panX = activeMode.origPanX + (event.clientX - activeMode.startX);
            panY = activeMode.origPanY + (event.clientY - activeMode.startY);
            return;
        }

        if (activeMode.kind === "paint-free") {
            workbench.paintPixel(pos.px, pos.py);
            return;
        }

        if (activeMode.kind === "paint-shape") {
            const clampedX = Math.max(0, Math.min(workbench.paintTexWidth - 1, pos.px));
            const clampedY = Math.max(0, Math.min(workbench.paintTexHeight - 1, pos.py));
            shapePreview = {
                kind: activeMode.shape,
                x0: activeMode.x0,
                y0: activeMode.y0,
                x1: clampedX,
                y1: clampedY,
            };
            return;
        }

        const snap = (v: number) => (workbench.uvSnapPixel ? Math.round(v) : cleanNumber(v, 2));

        if (activeMode.kind === "uv-box") {
            const du = pos.u - activeMode.startU;
            const dv = pos.v - activeMode.startV;
            const nextU = snap(activeMode.origU + du);
            const nextV = snap(activeMode.origV + dv);
            workbench.updateCubeField((c) => {
                c.uv = [nextU, nextV];
            });
            return;
        }

        if (activeMode.kind === "uv-face-move") {
            const face = activeMode.face;
            const nextU = snap(activeMode.origU + (pos.u - activeMode.startU));
            const nextV = snap(activeMode.origV + (pos.v - activeMode.startV));
            workbench.updateCubeField((c) => {
                const entry = ensurePerFaceEntry(c, face);
                entry.uv = [nextU, nextV];
            });
            return;
        }

        if (activeMode.kind === "uv-face-resize") {
            const { face, handle, origX, origY, origW, origH, signW, signH } = activeMode;
            const du = pos.u - activeMode.startU;
            const dv = pos.v - activeMode.startV;
            let x0 = origX;
            let y0 = origY;
            let x1 = origX + origW;
            let y1 = origY + origH;

            if (handle === "nw" || handle === "sw") x0 = snap(origX + du);
            if (handle === "ne" || handle === "se") x1 = snap(origX + origW + du);
            if (handle === "nw" || handle === "ne") y0 = snap(origY + dv);
            if (handle === "sw" || handle === "se") y1 = snap(origY + origH + dv);

            const minX = Math.min(x0, x1);
            const minY = Math.min(y0, y1);
            const absW = Math.max(0.5, Math.abs(x1 - x0));
            const absH = Math.max(0.5, Math.abs(y1 - y0));

            const nextU = signW < 0 ? cleanNumber(minX + absW, 2) : cleanNumber(minX, 2);
            const nextV = signH < 0 ? cleanNumber(minY + absH, 2) : cleanNumber(minY, 2);
            const nextW = cleanNumber(absW * signW, 2);
            const nextH = cleanNumber(absH * signH, 2);

            workbench.updateCubeField((c) => {
                const entry = ensurePerFaceEntry(c, face);
                entry.uv = [nextU, nextV];
                entry.uv_size = [nextW, nextH];
            });
        }
    }

    function onPointerUp(event: PointerEvent) {
        if (stageCanvasEl?.hasPointerCapture(event.pointerId)) {
            stageCanvasEl.releasePointerCapture(event.pointerId);
        }
        if (!activeMode) return;
        const mode = activeMode;
        activeMode = null;

        if (mode.kind === "paint-free") {
            workbench.endPaintStroke(workbench.paintTool === "eraser" ? "Erase 2D" : "Paint 2D");
        } else if (mode.kind === "paint-shape" && shapePreview) {
            const p = shapePreview;
            shapePreview = null;
            if (p.kind === "line") {
                workbench.paintLineSegment(p.x0, p.y0, p.x1, p.y1);
            } else {
                workbench.paintRectangleShape(p.x0, p.y0, p.x1, p.y1);
            }
        } else if (mode.kind === "uv-box") {
            workbench.commitCubeNumeric(mode.before, "Drag Box UV");
        } else if (mode.kind === "uv-face-move") {
            workbench.commitCubeNumeric(mode.before, `Move UV ${mode.face}`);
        } else if (mode.kind === "uv-face-resize") {
            workbench.commitCubeNumeric(mode.before, `Resize UV ${mode.face}`);
        }
    }

    function onPointerLeave() {
        hoverPx = null;
        hoverUv = null;
    }

    function commitHexInput() {
        const clean = colorHexDraft.trim();
        if (/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(clean)) {
            workbench.setPaintColor(clean);
        } else {
            colorHexDraft = workbench.paintColor;
        }
    }
</script>

<div class="uv-paint-panel">
    <!-- bar mode UV / Paint + tombol 3D Paint + Undo/Redo kanvas -->
    <div class="uv-toolbar">
        <div class="mode-seg">
            <button
                type="button"
                class={["mode-btn", { "is-active": workbench.uvCanvasMode === "uv" }]}
                onclick={() => (workbench.uvCanvasMode = "uv")}
            >
                UV Edit
            </button>
            <button
                type="button"
                class={["mode-btn", { "is-active": workbench.uvCanvasMode === "paint" }]}
                onclick={() => (workbench.uvCanvasMode = "paint")}
            >
                Paint
            </button>
        </div>

        <button
            type="button"
            class={["wb-btn paint3d-btn", { "wb-btn-primary": workbench.tool === "paint" }]}
            onclick={() => workbench.toggle3DPaintMode()}
            title="Cat langsung di model 3D viewport (P)"
        >
            <Brush size={12} />
            <span>3D</span>
        </button>

        <div class="tb-spacer"></div>

        <button
            type="button"
            class="ico-btn"
            disabled={workbench.paintUndoCount === 0}
            onclick={() => workbench.undoPaint()}
            title={`Undo Kanvas (${workbench.paintUndoCount})`}
        >
            <Undo2 size={13} />
        </button>
        <button
            type="button"
            class="ico-btn"
            disabled={workbench.paintRedoCount === 0}
            onclick={() => workbench.redoPaint()}
            title={`Redo Kanvas (${workbench.paintRedoCount})`}
        >
            <Redo2 size={13} />
        </button>
        <button
            type="button"
            class="ico-btn"
            onclick={() => workbench.exportPaintedTexturePng()}
            title="Export Tekstur PNG"
        >
            <Download size={13} />
        </button>
    </div>

    <!-- kanvas interaktif 2D UV & Pixel Art -->
    <div class="uv-stage" bind:this={stageWrapEl}>
        <canvas
            bind:this={stageCanvasEl}
            class={["stage-canvas", { "is-panning": panMode || spaceHeld }]}
            onwheel={onWheel}
            onpointerdown={onPointerDown}
            onpointermove={onPointerMove}
            onpointerup={onPointerUp}
            onpointercancel={onPointerUp}
            onpointerleave={onPointerLeave}
            oncontextmenu={(e) => e.preventDefault()}
        ></canvas>

        <div class="stage-hud-bl mono">
            {#if hoverPx}
                <span>PX {hoverPx[0]},{hoverPx[1]}</span>
            {:else if hoverUv}
                <span>UV {hoverUv[0]},{hoverUv[1]}</span>
            {:else}
                <span>{workbench.paintTexWidth}×{workbench.paintTexHeight}</span>
            {/if}
        </div>

        <div class="stage-zoom-br">
            <button
                type="button"
                class={["zoom-btn", { "is-active": panMode }]}
                onclick={() => (panMode = !panMode)}
                title="Geser kanvas (Pan / Space)"
            >
                <Hand size={11} />
            </button>
            <button type="button" class="zoom-btn" onclick={() => adjustZoom(1 / 1.3)} title="Zoom Out">
                <ZoomOut size={11} />
            </button>
            <button type="button" class="zoom-btn mono" onclick={resetView} title="Reset Zoom">
                {Math.round(zoom * 100)}%
            </button>
            <button type="button" class="zoom-btn" onclick={() => adjustZoom(1.3)} title="Zoom In">
                <ZoomIn size={11} />
            </button>
        </div>
    </div>

    {#if workbench.uvCanvasMode === "paint"}
        <!-- alat lukis piksel -->
        <section class="wb-section">
            <div class="paint-tools-grid">
                {#each PAINT_TOOLS as t (t.id)}
                    <button
                        type="button"
                        class={["pt-btn", { "is-active": workbench.paintTool === t.id && !panMode }]}
                        onclick={() => {
                            panMode = false;
                            workbench.paintTool = t.id;
                        }}
                        title={t.label}
                    >
                        {#if t.id === "brush"}
                            <Paintbrush size={13} />
                        {:else if t.id === "eraser"}
                            <Eraser size={13} />
                        {:else if t.id === "fill"}
                            <PaintBucket size={13} />
                        {:else if t.id === "eyedropper"}
                            <Pipette size={13} />
                        {:else if t.id === "line"}
                            <Minus size={13} />
                        {:else}
                            <Square size={13} />
                        {/if}
                        <span>{t.label}</span>
                    </button>
                {/each}
            </div>

            <!-- pilih warna + hex + palet Minecraft -->
            <div class="color-bar">
                <input
                    type="color"
                    class="color-well"
                    value={workbench.paintColor}
                    oninput={(e) => workbench.setPaintColor((e.currentTarget as HTMLInputElement).value)}
                    title="Pilih warna aktif"
                />
                <input
                    type="text"
                    class="wb-input mono hex-input"
                    bind:value={colorHexDraft}
                    onblur={commitHexInput}
                    onkeydown={(e) => {
                        if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                    }}
                    aria-label="Hex color"
                />
                <button
                    type="button"
                    class={["wb-btn toggle-mini", { "is-on": workbench.paintMirrorX }]}
                    onclick={() => (workbench.paintMirrorX = !workbench.paintMirrorX)}
                    title="Simetri Mirror X"
                >
                    <FlipHorizontal2 size={12} />
                    <span>Mirror</span>
                </button>
            </div>

            <div class="palette-grid">
                {#each MINECRAFT_PALETTE as swatch (swatch)}
                    <button
                        type="button"
                        class={["swatch-btn", { "is-active": workbench.paintColor.toLowerCase() === swatch }]}
                        style={`background: ${swatch}`}
                        onclick={() => workbench.setPaintColor(swatch)}
                        title={swatch}
                        aria-label={`Color ${swatch}`}
                    ></button>
                {/each}
            </div>

            {#if workbench.recentColors.length > 0}
                <div class="recent-row">
                    <span class="mini-label">Recent</span>
                    <div class="recent-swatches">
                        {#each workbench.recentColors.slice(0, 8) as col (col)}
                            <button
                                type="button"
                                class="recent-dot"
                                style={`background: ${col}`}
                                onclick={() => workbench.setPaintColor(col)}
                                title={col}
                                aria-label={`Recent color ${col}`}
                            ></button>
                        {/each}
                    </div>
                </div>
            {/if}

            <!-- slider ukuran kuas & opasitas -->
            <div class="sliders-grid">
                <label class="slider-field">
                    <div class="slider-head">
                        <span>Size</span>
                        <strong class="mono">{workbench.paintSize}px</strong>
                    </div>
                    <input type="range" min="1" max="16" step="1" bind:value={workbench.paintSize} />
                </label>

                <label class="slider-field">
                    <div class="slider-head">
                        <span>Opacity</span>
                        <strong class="mono">{Math.round(workbench.paintOpacity * 100)}%</strong>
                    </div>
                    <input type="range" min="0.1" max="1" step="0.05" bind:value={workbench.paintOpacity} />
                </label>
            </div>

            {#if workbench.paintTool === "fill"}
                <label class="slider-field">
                    <div class="slider-head">
                        <span>Fill Tolerance</span>
                        <strong class="mono">{workbench.paintFillTolerance}</strong>
                    </div>
                    <input type="range" min="0" max="64" step="2" bind:value={workbench.paintFillTolerance} />
                </label>
            {:else if workbench.paintTool === "rect"}
                <label class="check-row">
                    <input type="checkbox" bind:checked={workbench.paintRectFilled} />
                    <span>Isi penuh persegi (matikan untuk garis tepi saja)</span>
                </label>
            {/if}

            <div class="toggle-row">
                <button
                    type="button"
                    class={["chip-toggle", { "is-on": workbench.paintShowGrid }]}
                    onclick={() => (workbench.paintShowGrid = !workbench.paintShowGrid)}
                >
                    <Grid3x3 size={11} />
                    <span>Pixel Grid</span>
                </button>
                <button
                    type="button"
                    class={["chip-toggle", { "is-on": workbench.paintShowUvOverlay }]}
                    onclick={() => (workbench.paintShowUvOverlay = !workbench.paintShowUvOverlay)}
                >
                    <LayoutGrid size={11} />
                    <span>UV Guide</span>
                </button>
            </div>
        </section>

        <!-- utilitas template & ukuran kanvas -->
        <section class="wb-section no-border">
            <div class="wb-section-head">
                <span class="wb-section-title">Kanvas &amp; Template</span>
                <span class="mono dim-txt">{workbench.paintTexWidth}×{workbench.paintTexHeight}</span>
            </div>

            <div class="btn-row-2">
                <button
                    type="button"
                    class="wb-btn"
                    onclick={() => workbench.generateUvTemplateOnCanvas(false)}
                    title="Lukis panduan UV cube terpilih ke kanvas"
                >
                    <span>Template Cube</span>
                </button>
                <button
                    type="button"
                    class="wb-btn"
                    onclick={() => workbench.generateUvTemplateOnCanvas(true)}
                    title="Lukis panduan UV seluruh model ke kanvas"
                >
                    <span>Template All</span>
                </button>
            </div>

            <div class="resize-row">
                <span class="mini-label">Resize</span>
                <div class="resize-btns">
                    {#each RESIZE_PRESETS as sz (sz)}
                        <button
                            type="button"
                            class={["sz-btn mono", { "is-active": workbench.paintTexWidth === sz }]}
                            onclick={() => workbench.resizeTextureCanvas(sz, "scale")}
                            title={`Ubah resolusi kanvas ke ${sz}x${sz}`}
                        >
                            {sz}
                        </button>
                    {/each}
                </div>
            </div>
        </section>
    {:else}
        <!-- kontrol mode UV Edit 2D -->
        <section class="wb-section no-border">
            {#if workbench.selectedCubeTransform}
                <div class="wb-section-head">
                    <span class="wb-section-title">Cube: {workbench.selectedCubeTransform.name}</span>
                    <div class="mode-seg">
                        <button
                            type="button"
                            class={[
                                "mode-btn",
                                { "is-active": workbench.selectedCubeTransform.uvMode === "box" },
                            ]}
                            onclick={() => workbench.setSelectedCubeUvMode("box")}
                        >
                            Box
                        </button>
                        <button
                            type="button"
                            class={[
                                "mode-btn",
                                { "is-active": workbench.selectedCubeTransform.uvMode === "per-face" },
                            ]}
                            onclick={() => workbench.setSelectedCubeUvMode("per-face")}
                        >
                            Per-Face
                        </button>
                    </div>
                </div>

                <p class="hint-txt">
                    {#if workbench.selectedCubeTransform.uvMode === "box"}
                        Seret kotak UV di kanvas untuk menggeser offset Box UV ({workbench.selectedCubeTransform.boxUv[0]}, {workbench.selectedCubeTransform.boxUv[1]}).
                    {:else}
                        Klik face lalu seret untuk pindah posisi, atau tarik 4 titik putih di pojok untuk mengubah ukuran UV face <strong>{workbench.activeUvFace}</strong>.
                    {/if}
                </p>
            {:else}
                <p class="hint-txt">
                    Pilih salah satu cube di Viewport 3D atau Outliner untuk menggeser dan mengatur UV-nya secara langsung.
                </p>
            {/if}

            <div class="toggle-row">
                <label class="check-row">
                    <input type="checkbox" bind:checked={workbench.uvSnapPixel} />
                    <span>Snap ke piksel</span>
                </label>
                <label class="check-row">
                    <input type="checkbox" bind:checked={workbench.paintShowAllUvs} />
                    <span>Semua UV</span>
                </label>
            </div>

            <div class="btn-row-2">
                <button
                    type="button"
                    class="wb-btn"
                    onclick={() => workbench.generateUvTemplateOnCanvas(true)}
                >
                    <span>Generate UV Template</span>
                </button>
                <button
                    type="button"
                    class="wb-btn wb-btn-primary"
                    onclick={() => workbench.exportPaintedTexturePng()}
                >
                    <Download size={12} />
                    <span>Export PNG</span>
                </button>
            </div>
        </section>
    {/if}
</div>

<style>
    .uv-paint-panel {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
    }

    .uv-toolbar {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 6px 8px;
        border-bottom: 1px solid var(--border);
        background: var(--bg-bar);
        flex-shrink: 0;
    }

    .mode-seg {
        display: inline-flex;
        padding: 2px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        gap: 2px;
    }

    .mode-btn {
        height: 22px;
        padding: 0 8px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        font-size: 10.5px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
    }

    .mode-btn.is-active {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .paint3d-btn {
        height: 24px;
        padding: 0 7px;
        font-size: 10.5px;
    }

    .tb-spacer {
        flex: 1;
    }

    .ico-btn {
        width: 24px;
        height: 24px;
        border-radius: 4px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .ico-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--text);
    }

    .ico-btn:disabled {
        opacity: 0.3;
        cursor: not-allowed;
    }

    .uv-stage {
        position: relative;
        width: 100%;
        height: 248px;
        min-height: 200px;
        background: #101217;
        border-bottom: 1px solid var(--border);
        overflow: hidden;
        flex-shrink: 0;
    }

    .stage-canvas {
        display: block;
        width: 100%;
        height: 100%;
        cursor: crosshair;
        touch-action: none;
    }

    .stage-canvas.is-panning {
        cursor: grab;
    }

    .stage-hud-bl {
        position: absolute;
        left: 6px;
        bottom: 6px;
        padding: 2px 6px;
        border-radius: 3px;
        background: rgba(15, 16, 19, 0.82);
        border: 1px solid var(--border);
        font-size: 10px;
        color: var(--text-muted);
        pointer-events: none;
    }

    .stage-zoom-br {
        position: absolute;
        right: 6px;
        bottom: 6px;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 2px;
        border-radius: 4px;
        background: rgba(15, 16, 19, 0.86);
        border: 1px solid var(--border);
    }

    .zoom-btn {
        height: 20px;
        min-width: 22px;
        padding: 0 5px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        font-size: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .zoom-btn:hover {
        background: var(--bg-hover);
        color: var(--text);
    }

    .zoom-btn.is-active {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .paint-tools-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 4px;
    }

    .pt-btn {
        height: 28px;
        padding: 0 6px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        cursor: pointer;
    }

    .pt-btn:hover {
        background: var(--bg-elevated);
        color: var(--text);
    }

    .pt-btn.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.55);
        color: #ffffff;
    }

    .color-bar {
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .color-well {
        width: 30px;
        height: 28px;
        padding: 2px;
        border-radius: 4px;
        border: 1px solid var(--border-strong);
        background: var(--bg-input);
        cursor: pointer;
        flex-shrink: 0;
    }

    .hex-input {
        flex: 1;
        min-width: 0;
        text-transform: uppercase;
    }

    .toggle-mini {
        height: 28px;
        padding: 0 8px;
        font-size: 11px;
    }

    .toggle-mini.is-on {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.55);
        color: #ffffff;
    }

    .palette-grid {
        display: grid;
        grid-template-columns: repeat(8, minmax(0, 1fr));
        gap: 4px;
    }

    .swatch-btn {
        height: 20px;
        border-radius: 3px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        cursor: pointer;
        padding: 0;
    }

    .swatch-btn.is-active {
        outline: 2px solid #ffffff;
        outline-offset: -1px;
    }

    .recent-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }

    .mini-label {
        font-size: 10.5px;
        color: var(--text-dim);
        flex-shrink: 0;
    }

    .recent-swatches {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
        justify-content: flex-end;
    }

    .recent-dot {
        width: 16px;
        height: 16px;
        border-radius: 3px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        cursor: pointer;
        padding: 0;
    }

    .sliders-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
    }

    .slider-field {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 10.5px;
        color: var(--text-muted);
    }

    .slider-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }

    .slider-head strong {
        color: var(--text);
        font-weight: 500;
    }

    .slider-field input[type="range"] {
        width: 100%;
        margin: 0;
        accent-color: var(--accent);
        cursor: pointer;
    }

    .toggle-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
    }

    .chip-toggle {
        flex: 1;
        height: 25px;
        padding: 0 8px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10.5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        cursor: pointer;
    }

    .chip-toggle.is-on {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.5);
        color: #ffffff;
    }

    .btn-row-2 {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 6px;
    }

    .resize-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }

    .resize-btns {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 4px;
        flex: 1;
    }

    .sz-btn {
        height: 24px;
        border-radius: 3px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10.5px;
        cursor: pointer;
    }

    .sz-btn:hover {
        background: var(--bg-hover);
        color: var(--text);
    }

    .sz-btn.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.55);
        color: #ffffff;
    }

    .check-row {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        color: var(--text-muted);
        cursor: pointer;
        accent-color: var(--accent);
    }

    .hint-txt {
        margin: 0;
        font-size: 11px;
        color: var(--text-muted);
        line-height: 1.45;
    }

    .dim-txt {
        font-size: 10px;
        color: var(--text-dim);
    }

    .no-border {
        border-bottom: none;
    }

    @media (max-width: 860px) {
        .uv-stage {
            height: 210px;
            min-height: 170px;
        }
    }
</style>

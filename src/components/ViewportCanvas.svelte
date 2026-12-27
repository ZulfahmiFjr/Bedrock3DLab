<script lang="ts">
    import { onMount } from "svelte";
    import Upload from "@lucide/svelte/icons/upload";
    import { ViewportEngine } from "../lib/engine/viewport";
    import { workbench } from "../lib/state/workbench.svelte";

    let canvasEl = $state<HTMLCanvasElement | null>(null);
    let draggingFiles = $state(false);
    let dragCounter = 0;

    // state drag orbit langsung dari gizmo SVG pojok kanan atas
    let gizmoDragging = false;
    let gizmoMoved = false;
    let gizmoLastX = 0;
    let gizmoLastY = 0;

    onMount(() => {
        if (!canvasEl) return;
        const engine = new ViewportEngine(canvasEl, {
            onSelectTarget: (target) => workbench.handleViewportSelectTarget(target),
            onBoneTransformStart: () => workbench.handleViewportBoneTransformStart(),
            onBoneTransformChange: (name, immediate) =>
                workbench.handleViewportBoneTransformChange(name, immediate),
            onCubeTransformStart: () => workbench.handleViewportCubeTransformStart(),
            onCubeTransformChange: (delta) => workbench.handleViewportCubeTransformChange(delta),
            onCameraProjections: (axes) => workbench.handleCameraProjections(axes),
            onPaint3DStart: (u, v) => workbench.handleViewportPaint3DStart(u, v),
            onPaint3DMove: (u, v) => workbench.handleViewportPaint3DMove(u, v),
            onPaint3DEnd: () => workbench.handleViewportPaint3DEnd(),
        });
        workbench.attachViewport(engine);
        return () => {
            workbench.detachViewport();
            engine.dispose();
        };
    });

    function onDragEnter(event: DragEvent) {
        event.preventDefault();
        dragCounter += 1;
        draggingFiles = true;
    }

    function onDragOver(event: DragEvent) {
        event.preventDefault();
    }

    function onDragLeave(event: DragEvent) {
        event.preventDefault();
        dragCounter = Math.max(0, dragCounter - 1);
        if (dragCounter === 0) draggingFiles = false;
    }

    function onDrop(event: DragEvent) {
        event.preventDefault();
        dragCounter = 0;
        draggingFiles = false;
        if (event.dataTransfer?.files?.length) {
            void workbench.handleDroppedFiles(event.dataTransfer.files);
        }
    }

    function onGizmoPointerDown(event: PointerEvent) {
        if (event.button !== 0) return;
        const target = event.currentTarget as Element;
        target.setPointerCapture(event.pointerId);
        gizmoDragging = true;
        gizmoMoved = false;
        gizmoLastX = event.clientX;
        gizmoLastY = event.clientY;
    }

    function onGizmoPointerMove(event: PointerEvent) {
        if (!gizmoDragging) return;
        const dx = event.clientX - gizmoLastX;
        const dy = event.clientY - gizmoLastY;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            gizmoMoved = true;
            workbench.orbitGizmo(dx, dy);
            gizmoLastX = event.clientX;
            gizmoLastY = event.clientY;
        }
    }

    function onGizmoPointerUp(event: PointerEvent) {
        if (!gizmoDragging) return;
        const target = event.currentTarget as Element;
        if (target.hasPointerCapture(event.pointerId)) {
            target.releasePointerCapture(event.pointerId);
        }
        gizmoDragging = false;
    }
</script>

<div
    class="viewport-stage"
    ondragenter={onDragEnter}
    ondragover={onDragOver}
    ondragleave={onDragLeave}
    ondrop={onDrop}
    role="region"
    aria-label="3D Viewport"
>
    <canvas bind:this={canvasEl} class="viewport-canvas"></canvas>

    <!-- info minimal di pojok kiri atas tanpa ganggu area model -->
    <div class="vp-hud-tl">
        {#if workbench.timelineOpen}
            <button
                type="button"
                class={["anim-badge mono", { "is-playing": workbench.isPlaying }]}
                onclick={() => workbench.togglePlayAnimation()}
                title="Klik atau tekan Space untuk Play / Pause"
            >
                <span class="anim-dot"></span>
                <span>{workbench.isPlaying ? "PLAYING" : "ANIMATE"} · {workbench.animTime.toFixed(2)}s</span>
            </button>
        {/if}
        {#if workbench.tool === "paint"}
            <button
                type="button"
                class="paint-badge mono"
                onclick={() => workbench.toggle3DPaintMode()}
                title="Klik atau tekan P untuk keluar dari mode 3D Paint"
            >
                <span class="paint-dot" style={`background: ${workbench.paintColor}`}></span>
                <span>3D PAINT · {workbench.paintTool.toUpperCase()}</span>
            </button>
        {/if}
        <span class="hud-geo mono">{workbench.activeGeometryIdentifier}</span>
        {#if workbench.selectedBoneName}
            <span class="hud-sep">›</span>
            <span class="hud-bone mono">{workbench.selectedBoneName}</span>
        {/if}
        {#if workbench.selectedCubeTransform}
            <span class="hud-sep">›</span>
            <span class="hud-cube mono">{workbench.selectedCubeTransform.name}</span>
        {/if}
    </div>

    <!-- gizmo sumbu SVG interaktif ala Blender / Blockbench di pojok kanan atas -->
    <div class="gizmo-widget">
        <svg
            class="gizmo-svg"
            viewBox="-48 -48 96 96"
            onpointerdown={onGizmoPointerDown}
            onpointermove={onGizmoPointerMove}
            onpointerup={onGizmoPointerUp}
            onpointercancel={onGizmoPointerUp}
            role="application"
            aria-label="Interactive axis gizmo"
        >
            <circle cx="0" cy="0" r="42" class="gizmo-ring" />
            {#each workbench.axisProjections as axis (axis.id)}
                {#if axis.positive}
                    <line
                        x1="0"
                        y1="0"
                        x2={axis.x * 29}
                        y2={axis.y * 29}
                        stroke={axis.color}
                        stroke-width="2"
                        stroke-opacity={axis.z < -0.2 ? 0.45 : 0.9}
                    />
                {/if}
                <g
                    class="gizmo-node"
                    transform={`translate(${axis.x * 29}, ${axis.y * 29})`}
                    role="button"
                    tabindex="0"
                    onclick={(e) => {
                        e.stopPropagation();
                        if (!gizmoMoved) workbench.snapCamera(axis.id);
                    }}
                    onkeydown={(e) => {
                        if (e.key === "Enter") workbench.snapCamera(axis.id);
                    }}
                >
                    <circle
                        r={axis.positive ? 9 : 6.5}
                        fill={axis.positive ? axis.color : "#181a20"}
                        stroke={axis.color}
                        stroke-width={axis.positive ? 0 : 1.5}
                        opacity={axis.z < -0.25 ? 0.55 : 1}
                    />
                    {#if axis.positive}
                        <text y="3.5" text-anchor="middle" class="gizmo-label">{axis.label}</text>
                    {/if}
                </g>
            {/each}
        </svg>
        <div class="gizmo-controls">
            <button
                type="button"
                class="gizmo-pill mono"
                onclick={() => workbench.toggleProjection()}
                title="Ganti Perspective / Orthographic (Numpad 5)"
            >
                {workbench.projection === "perspective" ? "Persp" : "Ortho"}
            </button>
            <button
                type="button"
                class="gizmo-pill mono"
                onclick={() => workbench.snapCamera("home")}
                title="Reset sudut kamera (Home)"
            >
                3/4
            </button>
        </div>
    </div>

    {#if draggingFiles}
        <div class="drop-overlay">
            <div class="drop-box">
                <Upload size={20} />
                <span>Lepas file .bbmodel, .json, atau .png untuk memuat ke viewport</span>
            </div>
        </div>
    {/if}
</div>

<style>
    .viewport-stage {
        position: relative;
        flex: 1;
        min-width: 0;
        height: 100%;
        background: var(--bg-void);
        overflow: hidden;
    }

    .viewport-canvas {
        display: block;
        width: 100%;
        height: 100%;
        outline: none;
    }

    .vp-hud-tl {
        position: absolute;
        top: 10px;
        left: 10px;
        right: 102px;
        pointer-events: none;
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        color: var(--text-muted);
        overflow: hidden;
        white-space: nowrap;
    }

    .hud-geo {
        color: var(--text-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
    }

    .hud-sep {
        color: var(--text-dim);
        flex-shrink: 0;
    }

    .hud-bone {
        color: var(--accent-hover);
        font-weight: 600;
        flex-shrink: 0;
    }

    .hud-cube {
        color: #8fd9a8;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
    }

    .paint-badge {
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 20px;
        padding: 0 7px;
        border-radius: 3px;
        border: 1px solid rgba(76, 139, 245, 0.6);
        background: rgba(33, 52, 82, 0.9);
        color: #ffffff;
        font-size: 10px;
        font-weight: 600;
        flex-shrink: 0;
        cursor: pointer;
    }

    .paint-dot {
        width: 8px;
        height: 8px;
        border-radius: 2px;
        border: 1px solid rgba(255, 255, 255, 0.65);
        flex-shrink: 0;
    }

    .anim-badge {
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 20px;
        padding: 0 7px;
        border-radius: 3px;
        border: 1px solid rgba(217, 155, 56, 0.55);
        background: rgba(45, 34, 18, 0.9);
        color: #f6d08a;
        font-size: 10px;
        font-weight: 600;
        flex-shrink: 0;
        cursor: pointer;
    }

    .anim-badge.is-playing {
        border-color: rgba(63, 185, 104, 0.65);
        background: rgba(18, 42, 27, 0.9);
        color: #8ee5ac;
    }

    .anim-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        flex-shrink: 0;
    }

    .gizmo-widget {
        position: absolute;
        top: 8px;
        right: 8px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        z-index: 5;
    }

    .gizmo-svg {
        width: 84px;
        height: 84px;
        cursor: grab;
        touch-action: none;
    }

    .gizmo-svg:active {
        cursor: grabbing;
    }

    .gizmo-ring {
        fill: rgba(20, 22, 27, 0.45);
        stroke: rgba(255, 255, 255, 0.06);
        stroke-width: 1;
        transition: fill 0.12s ease;
    }

    .gizmo-svg:hover .gizmo-ring {
        fill: rgba(24, 27, 34, 0.78);
        stroke: rgba(255, 255, 255, 0.12);
    }

    .gizmo-node {
        cursor: pointer;
    }

    .gizmo-label {
        fill: #0f1013;
        font-family: var(--font-mono);
        font-size: 9.5px;
        font-weight: 700;
        pointer-events: none;
    }

    .gizmo-controls {
        display: flex;
        gap: 4px;
    }

    .gizmo-pill {
        height: 20px;
        padding: 0 7px;
        border-radius: 3px;
        border: 1px solid var(--border);
        background: rgba(22, 24, 29, 0.88);
        color: var(--text-muted);
        font-size: 10px;
        cursor: pointer;
    }

    .gizmo-pill:hover {
        border-color: var(--border-strong);
        color: var(--text);
    }

    .drop-overlay {
        position: absolute;
        inset: 0;
        background: rgba(15, 16, 19, 0.78);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 15;
        pointer-events: none;
    }

    .drop-box {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 14px 20px;
        border-radius: 6px;
        border: 1px dashed var(--accent);
        background: var(--bg-panel);
        color: var(--text);
        font-size: 12px;
        font-weight: 500;
    }

    @media (max-width: 860px) {
        .gizmo-svg {
            width: 72px;
            height: 72px;
        }

        .vp-hud-tl {
            right: 88px;
            font-size: 10.5px;
        }
    }
</style>

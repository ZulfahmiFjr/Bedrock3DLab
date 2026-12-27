<script lang="ts">
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import ChevronUp from "@lucide/svelte/icons/chevron-up";
    import Copy from "@lucide/svelte/icons/copy";
    import Crosshair from "@lucide/svelte/icons/crosshair";
    import FilePlus from "@lucide/svelte/icons/file-plus";
    import FlipHorizontal2 from "@lucide/svelte/icons/flip-horizontal-2";
    import FolderOpen from "@lucide/svelte/icons/folder-open";
    import FolderPlus from "@lucide/svelte/icons/folder-plus";
    import Image from "@lucide/svelte/icons/image";
    import Layers from "@lucide/svelte/icons/layers";
    import PackagePlus from "@lucide/svelte/icons/package-plus";
    import Plug from "@lucide/svelte/icons/plug";
    import PlugZap from "@lucide/svelte/icons/plug-zap";
    import RefreshCw from "@lucide/svelte/icons/refresh-cw";
    import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
    import RotateCw from "@lucide/svelte/icons/rotate-cw";
    import Send from "@lucide/svelte/icons/send";
    import Trash from "@lucide/svelte/icons/trash";
    import Undo2 from "@lucide/svelte/icons/undo-2";
    import X from "@lucide/svelte/icons/x";
    import type { CubeTransformValues, FaceDirection } from "../lib/types/bedrock";
    import type { ShadingMode } from "../lib/types/workbench";
    import type { DocumentSnapshot } from "../lib/engine/undo";
    import { getGeometryIdentifier } from "../lib/bedrock/parser";
    import { getRelayPlayerKey } from "../lib/relay/client";
    import { workbench } from "../lib/state/workbench.svelte";
    import ScrubNumber from "./ScrubNumber.svelte";
    import UvPaintPanel from "./UvPaintPanel.svelte";

    const FACE_TABS: { id: FaceDirection; short: string }[] = [
        { id: "north", short: "N" },
        { id: "east", short: "E" },
        { id: "south", short: "S" },
        { id: "west", short: "W" },
        { id: "up", short: "U" },
        { id: "down", short: "D" },
    ];

    const SHADING_MODES: { mode: ShadingMode; label: string }[] = [
        { mode: "minecraft", label: "Shaded" },
        { mode: "flat", label: "Flat" },
        { mode: "solid", label: "Clay" },
        { mode: "uv", label: "UV" },
        { mode: "wireframe", label: "Wire" },
    ];

    let scrubBefore: DocumentSnapshot | null = null;
    let modelInputEl = $state<HTMLInputElement | null>(null);
    let pngInputEl = $state<HTMLInputElement | null>(null);
    let boneNameDraft = $state("");
    let cubeNameDraft = $state("");
    let activeFace = $state<FaceDirection>("north");

    $effect(() => {
        if (workbench.selection?.kind === "bone") {
            boneNameDraft = workbench.selection.boneName;
        }
    });

    $effect(() => {
        if (workbench.selectedCubeTransform) {
            cubeNameDraft = workbench.selectedCubeTransform.name;
        }
    });

    function startScrub() {
        scrubBefore = workbench.beginNumericEdit();
    }

    function endBoneScrub() {
        workbench.commitBoneNumeric(scrubBefore);
        scrubBefore = null;
    }

    function endBonePivotScrub() {
        workbench.commitBonePivot(scrubBefore);
        scrubBefore = null;
    }

    function endCubeScrub(label: string) {
        workbench.commitCubeNumeric(scrubBefore, label);
        scrubBefore = null;
    }

    function commitBoneRename() {
        if (workbench.selection?.kind !== "bone") return;
        const oldName = workbench.selection.boneName;
        const clean = boneNameDraft.trim();
        if (!clean || clean === oldName) {
            boneNameDraft = oldName;
            return;
        }
        void workbench.renameBone(oldName, clean);
    }

    function commitCubeRename() {
        if (!workbench.selectedCubeTransform) return;
        const clean = cubeNameDraft.trim();
        if (!clean || clean === workbench.selectedCubeTransform.name) {
            cubeNameDraft = workbench.selectedCubeTransform.name;
            return;
        }
        workbench.renameSelectedCube(clean);
    }

    function getFaceUvValues(cube: CubeTransformValues, face: FaceDirection) {
        const entry = cube.perFaceUv[face];
        const fallbackW = face === "east" || face === "west" ? cube.size[2] : cube.size[0];
        const fallbackH = face === "up" || face === "down" ? cube.size[2] : cube.size[1];
        return {
            u: entry?.uv?.[0] ?? 0,
            v: entry?.uv?.[1] ?? 0,
            w: entry?.uv_size?.[0] ?? fallbackW,
            h: entry?.uv_size?.[1] ?? fallbackH,
            rot: entry?.uv_rotation ?? 0,
        };
    }

    function onGeometryChange(event: Event) {
        const select = event.currentTarget as HTMLSelectElement;
        const idx = Number(select.value);
        if (Number.isInteger(idx)) {
            void workbench.selectGeometry(idx);
        }
    }

    function onModelSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.loadLocalModelFile(file);
        input.value = "";
    }

    function onPngSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.loadLocalTextureFile(file);
        input.value = "";
    }
</script>

<aside class="inspector-panel" aria-label="Inspector and Live Relay">
    <div class="tab-bar">
        <div class="tab-group">
            <button
                type="button"
                class={["tab-btn", { "is-active": workbench.rightTab === "inspector" }]}
                onclick={() => (workbench.rightTab = "inspector")}
            >
                Inspector
            </button>
            <button
                type="button"
                class={["tab-btn", { "is-active": workbench.rightTab === "uv" }]}
                onclick={() => (workbench.rightTab = "uv")}
            >
                UV &amp; Paint
            </button>
            <button
                type="button"
                class={["tab-btn", { "is-active": workbench.rightTab === "relay" }]}
                onclick={() => (workbench.rightTab = "relay")}
            >
                <span
                    class={[
                        "tab-dot",
                        {
                            "is-online": workbench.canRelayControl,
                            "is-warn": workbench.relayState === "connecting",
                        },
                    ]}
                ></span>
                <span>Relay</span>
            </button>
        </div>

        <!-- tombol tinggi sama tutup panel khusus hp biar ga pernah nyangkut -->
        <div class="mobile-sheet-controls">
            <button
                type="button"
                class="sheet-ico-btn"
                onclick={() => workbench.toggleMobileSheetExpand()}
                title={workbench.mobileSheetExpanded ? "Kecilkan panel" : "Perluas panel"}
            >
                {#if workbench.mobileSheetExpanded}
                    <ChevronDown size={15} />
                {:else}
                    <ChevronUp size={15} />
                {/if}
            </button>
            <button
                type="button"
                class="sheet-ico-btn"
                onclick={() => workbench.closeMobileDrawers()}
                title="Tutup panel"
                aria-label="Tutup panel"
            >
                <X size={15} />
            </button>
        </div>
    </div>

    <div class="panel-body">
        {#if workbench.rightTab === "inspector"}
            {#if workbench.selection?.kind === "cube" && workbench.selectedCubeTransform}
                <!-- editor penuh buat cube terpilih -->
                <section class="wb-section">
                    <div class="wb-section-head">
                        <span class="wb-section-title">Cube Editor</span>
                        <button
                            type="button"
                            class="link-btn"
                            onclick={() => workbench.selectBone(workbench.selectedCubeTransform!.boneName)}
                            title="Pilih parent bone cube ini"
                        >
                            <span>Bone: {workbench.selectedCubeTransform.boneName}</span>
                        </button>
                    </div>

                    <div class="btn-row-2">
                        <label class="wb-field">
                            <span class="wb-field-label">Nama Cube</span>
                            <input
                                class="wb-input mono"
                                type="text"
                                bind:value={cubeNameDraft}
                                onblur={commitCubeRename}
                                onkeydown={(e) => {
                                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                                }}
                            />
                        </label>
                        <label class="wb-field">
                            <span class="wb-field-label">Parent Bone</span>
                            <select
                                class="wb-select mono"
                                value={workbench.selectedCubeTransform.boneName}
                                onchange={(e) => {
                                    const nextBone = (e.currentTarget as HTMLSelectElement).value;
                                    void workbench.moveCube(
                                        workbench.selectedCubeTransform!.boneName,
                                        workbench.selectedCubeTransform!.uid,
                                        nextBone
                                    );
                                }}
                            >
                                {#each workbench.allBoneNames as bName (bName)}
                                    <option value={bName}>{bName}</option>
                                {/each}
                            </select>
                        </label>
                    </div>

                    <div class="action-strip">
                        <button
                            type="button"
                            class="wb-btn"
                            onclick={() => void workbench.duplicateSelected()}
                            title="Duplikat cube (Ctrl+D)"
                        >
                            <Copy size={12} />
                            <span>Dup</span>
                        </button>
                        <button
                            type="button"
                            class="wb-btn"
                            onclick={() => void workbench.flipSelectedX()}
                            title="Mirror X cube (Shift+X)"
                        >
                            <FlipHorizontal2 size={12} />
                            <span>Flip X</span>
                        </button>
                        <button
                            type="button"
                            class="wb-btn wb-btn-danger"
                            onclick={() => void workbench.deleteSelected()}
                            title="Hapus cube (Del)"
                        >
                            <Trash size={12} />
                            <span>Del</span>
                        </button>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Origin (Bedrock)</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedCubeTransform.origin[0]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        c.origin[0] = v;
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube origin")}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedCubeTransform.origin[1]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        c.origin[1] = v;
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube origin")}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedCubeTransform.origin[2]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        c.origin[2] = v;
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube origin")}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Size (W / H / D)</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="W"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedCubeTransform.size[0]}
                                min={0}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        c.size[0] = Math.max(0, v);
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube size")}
                            />
                            <ScrubNumber
                                label="H"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedCubeTransform.size[1]}
                                min={0}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        c.size[1] = Math.max(0, v);
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube size")}
                            />
                            <ScrubNumber
                                label="D"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedCubeTransform.size[2]}
                                min={0}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        c.size[2] = Math.max(0, v);
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube size")}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <div class="vec-head">
                            <span class="vec-label">Pivot</span>
                            <button
                                type="button"
                                class="link-btn"
                                onclick={() => workbench.centerSelectedCubePivot()}
                                title="Pusatkan pivot ke tengah cube"
                            >
                                <Crosshair size={11} />
                                <span>Center</span>
                            </button>
                        </div>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedCubeTransform.pivot[0]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        const cur = workbench.selectedCubeTransform!.pivot;
                                        c.pivot = [v, cur[1], cur[2]];
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube pivot")}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedCubeTransform.pivot[1]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        const cur = workbench.selectedCubeTransform!.pivot;
                                        c.pivot = [cur[0], v, cur[2]];
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube pivot")}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedCubeTransform.pivot[2]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        const cur = workbench.selectedCubeTransform!.pivot;
                                        c.pivot = [cur[0], cur[1], v];
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube pivot")}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Rotation</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedCubeTransform.rotation[0]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        const cur = c.rotation ?? [0, 0, 0];
                                        c.rotation = [v, cur[1], cur[2]];
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube rotation")}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedCubeTransform.rotation[1]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        const cur = c.rotation ?? [0, 0, 0];
                                        c.rotation = [cur[0], v, cur[2]];
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube rotation")}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedCubeTransform.rotation[2]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) =>
                                    workbench.updateCubeField((c) => {
                                        const cur = c.rotation ?? [0, 0, 0];
                                        c.rotation = [cur[0], cur[1], v];
                                    })}
                                onScrubEnd={() => endCubeScrub("Edit cube rotation")}
                            />
                        </div>
                    </div>

                    <div class="inflate-row">
                        <ScrubNumber
                            label="Inf"
                            value={workbench.selectedCubeTransform.inflate}
                            step={0.1}
                            fineStep={0.05}
                            precision={2}
                            onScrubStart={startScrub}
                            onChange={(v) =>
                                workbench.updateCubeField((c) => {
                                    if (Math.abs(v) < 1e-4) delete c.inflate;
                                    else c.inflate = v;
                                })}
                            onScrubEnd={() => endCubeScrub("Edit cube inflate")}
                        />
                        <label class="check-row compact-check">
                            <input
                                type="checkbox"
                                checked={workbench.selectedCubeTransform.mirror}
                                onchange={(e) => {
                                    const checked = (e.currentTarget as HTMLInputElement).checked;
                                    const before = workbench.beginNumericEdit();
                                    workbench.updateCubeField(
                                        (c) => {
                                            if (checked) c.mirror = true;
                                            else delete c.mirror;
                                        },
                                        true,
                                        before,
                                        "Toggle cube mirror"
                                    );
                                }}
                            />
                            <span>Mirror UV</span>
                        </label>
                    </div>

                    <!-- editor UV box atau per-face -->
                    <div class="uv-card">
                        <div class="vec-head">
                            <span class="vec-label">UV Mapping</span>
                            <div class="mini-seg">
                                <button
                                    type="button"
                                    class={[
                                        "mini-seg-btn",
                                        { "is-active": workbench.selectedCubeTransform.uvMode === "box" },
                                    ]}
                                    onclick={() => workbench.setSelectedCubeUvMode("box")}
                                >
                                    Box
                                </button>
                                <button
                                    type="button"
                                    class={[
                                        "mini-seg-btn",
                                        { "is-active": workbench.selectedCubeTransform.uvMode === "per-face" },
                                    ]}
                                    onclick={() => workbench.setSelectedCubeUvMode("per-face")}
                                >
                                    Per-Face
                                </button>
                            </div>
                        </div>

                        {#if workbench.selectedCubeTransform.uvMode === "box"}
                            <div class="btn-row-2">
                                <ScrubNumber
                                    label="U"
                                    value={workbench.selectedCubeTransform.boxUv[0]}
                                    step={1}
                                    fineStep={0.5}
                                    onScrubStart={startScrub}
                                    onChange={(v) =>
                                        workbench.updateCubeField((c) => {
                                            const cur = Array.isArray(c.uv) ? c.uv : [0, 0];
                                            c.uv = [v, cur[1]];
                                        })}
                                    onScrubEnd={() => endCubeScrub("Edit box UV")}
                                />
                                <ScrubNumber
                                    label="V"
                                    value={workbench.selectedCubeTransform.boxUv[1]}
                                    step={1}
                                    fineStep={0.5}
                                    onScrubStart={startScrub}
                                    onChange={(v) =>
                                        workbench.updateCubeField((c) => {
                                            const cur = Array.isArray(c.uv) ? c.uv : [0, 0];
                                            c.uv = [cur[0], v];
                                        })}
                                    onScrubEnd={() => endCubeScrub("Edit box UV")}
                                />
                            </div>
                        {:else}
                            <div class="face-tabs">
                                {#each FACE_TABS as f (f.id)}
                                    <button
                                        type="button"
                                        class={["face-btn mono", { "is-active": activeFace === f.id }]}
                                        onclick={() => (activeFace = f.id)}
                                    >
                                        {f.short}
                                    </button>
                                {/each}
                            </div>

                            <div class="btn-row-2">
                                <ScrubNumber
                                    label="U"
                                    value={getFaceUvValues(workbench.selectedCubeTransform, activeFace).u}
                                    step={1}
                                    fineStep={0.5}
                                    onScrubStart={startScrub}
                                    onChange={(v) => workbench.updateCubeFaceUv(activeFace, "u", v)}
                                    onScrubEnd={() => endCubeScrub(`Edit UV ${activeFace}`)}
                                />
                                <ScrubNumber
                                    label="V"
                                    value={getFaceUvValues(workbench.selectedCubeTransform, activeFace).v}
                                    step={1}
                                    fineStep={0.5}
                                    onScrubStart={startScrub}
                                    onChange={(v) => workbench.updateCubeFaceUv(activeFace, "v", v)}
                                    onScrubEnd={() => endCubeScrub(`Edit UV ${activeFace}`)}
                                />
                                <ScrubNumber
                                    label="W"
                                    value={getFaceUvValues(workbench.selectedCubeTransform, activeFace).w}
                                    step={1}
                                    fineStep={0.5}
                                    onScrubStart={startScrub}
                                    onChange={(v) => workbench.updateCubeFaceUv(activeFace, "w", v)}
                                    onScrubEnd={() => endCubeScrub(`Edit UV ${activeFace}`)}
                                />
                                <ScrubNumber
                                    label="H"
                                    value={getFaceUvValues(workbench.selectedCubeTransform, activeFace).h}
                                    step={1}
                                    fineStep={0.5}
                                    onScrubStart={startScrub}
                                    onChange={(v) => workbench.updateCubeFaceUv(activeFace, "h", v)}
                                    onScrubEnd={() => endCubeScrub(`Edit UV ${activeFace}`)}
                                />
                            </div>

                            <button
                                type="button"
                                class="wb-btn uv-rot-btn"
                                onclick={() => {
                                    const before = workbench.beginNumericEdit();
                                    const curRot = getFaceUvValues(workbench.selectedCubeTransform!, activeFace).rot;
                                    workbench.updateCubeFaceUv(activeFace, "rot", (curRot + 90) % 360, true, before);
                                }}
                            >
                                <RotateCw size={11} />
                                <span>
                                    Rotasi UV ({activeFace}): {getFaceUvValues(workbench.selectedCubeTransform, activeFace).rot}°
                                </span>
                            </button>
                        {/if}
                    </div>
                </section>
            {:else if workbench.selection?.kind === "bone" && workbench.selectedBoneName && workbench.selectedBoneTransform}
                <!-- editor penuh buat bone terpilih -->
                <section class="wb-section">
                    <div class="wb-section-head">
                        <span class="wb-section-title">Bone Editor</span>
                        <button
                            type="button"
                            class="link-btn"
                            onclick={() => workbench.resetSelectedBone()}
                            title="Kembalikan transform bone ke posisi awal"
                        >
                            <RotateCcw size={11} />
                            <span>Reset</span>
                        </button>
                    </div>

                    <div class="btn-row-2">
                        <label class="wb-field">
                            <span class="wb-field-label">Nama Bone</span>
                            <input
                                class="wb-input mono"
                                type="text"
                                bind:value={boneNameDraft}
                                onblur={commitBoneRename}
                                onkeydown={(e) => {
                                    if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                                }}
                            />
                        </label>

                        <label class="wb-field">
                            <span class="wb-field-label">Parent</span>
                            <select
                                class="wb-select mono"
                                value={workbench.selectedBoneTransform.parent || ""}
                                onchange={(e) => {
                                    const val = (e.currentTarget as HTMLSelectElement).value;
                                    void workbench.reparentBone(workbench.selectedBoneName!, val || null);
                                }}
                            >
                                <option value="">Root (tanpa parent)</option>
                                {#each workbench.allBoneNames as bName (bName)}
                                    {#if bName !== workbench.selectedBoneName}
                                        <option value={bName}>{bName}</option>
                                    {/if}
                                {/each}
                            </select>
                        </label>
                    </div>

                    <div class="action-strip-5">
                        <button
                            type="button"
                            class="wb-btn compact-act"
                            onclick={() => void workbench.addCube(workbench.selectedBoneName)}
                            title="Tambah Cube ke bone ini"
                        >
                            <PackagePlus size={12} />
                            <span>+Cube</span>
                        </button>
                        <button
                            type="button"
                            class="wb-btn compact-act"
                            onclick={() => void workbench.addBone(workbench.selectedBoneName)}
                            title="Tambah Child Bone"
                        >
                            <FolderPlus size={12} />
                            <span>+Child</span>
                        </button>
                        <button
                            type="button"
                            class="wb-btn compact-act"
                            onclick={() => void workbench.duplicateSelected()}
                            title="Duplikat Bone (Ctrl+D)"
                        >
                            <Copy size={12} />
                        </button>
                        <button
                            type="button"
                            class="wb-btn compact-act"
                            onclick={() => void workbench.flipSelectedX()}
                            title="Flip X Bone (Shift+X)"
                        >
                            <FlipHorizontal2 size={12} />
                        </button>
                        <button
                            type="button"
                            class="wb-btn wb-btn-danger compact-act"
                            onclick={() => void workbench.deleteSelected()}
                            title="Hapus Bone (Del)"
                        >
                            <Trash size={12} />
                        </button>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Bedrock Pivot</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.bedrockPivot[0]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => void workbench.updateBonePivot(0, v)}
                                onScrubEnd={endBonePivotScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.bedrockPivot[1]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => void workbench.updateBonePivot(1, v)}
                                onScrubEnd={endBonePivotScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.bedrockPivot[2]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => void workbench.updateBonePivot(2, v)}
                                onScrubEnd={endBonePivotScrub}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Position</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.position[0]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("position", 0, v)}
                                onScrubEnd={endBoneScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.position[1]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("position", 1, v)}
                                onScrubEnd={endBoneScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.position[2]}
                                step={1}
                                fineStep={0.1}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("position", 2, v)}
                                onScrubEnd={endBoneScrub}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <span class="vec-label">Rotation</span>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.rotationDeg[0]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("rotationDeg", 0, v)}
                                onScrubEnd={endBoneScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.rotationDeg[1]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("rotationDeg", 1, v)}
                                onScrubEnd={endBoneScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.rotationDeg[2]}
                                step={1}
                                fineStep={0.5}
                                precision={1}
                                suffix="°"
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("rotationDeg", 2, v)}
                                onScrubEnd={endBoneScrub}
                            />
                        </div>
                    </div>

                    <div class="vec-group">
                        <div class="vec-head">
                            <span class="vec-label">Scale</span>
                            <button
                                type="button"
                                class="link-btn"
                                onclick={() => void workbench.bakeSelectedBoneScale()}
                                title="Bake skala bone langsung ke ukuran cube Bedrock"
                            >
                                <Layers size={11} />
                                <span>Bake Scale</span>
                            </button>
                        </div>
                        <div class="vec-grid">
                            <ScrubNumber
                                label="X"
                                axisColor="var(--axis-x)"
                                value={workbench.selectedBoneTransform.scale[0]}
                                step={0.05}
                                fineStep={0.01}
                                min={0.05}
                                max={20}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("scale", 0, v)}
                                onScrubEnd={endBoneScrub}
                            />
                            <ScrubNumber
                                label="Y"
                                axisColor="var(--axis-y)"
                                value={workbench.selectedBoneTransform.scale[1]}
                                step={0.05}
                                fineStep={0.01}
                                min={0.05}
                                max={20}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("scale", 1, v)}
                                onScrubEnd={endBoneScrub}
                            />
                            <ScrubNumber
                                label="Z"
                                axisColor="var(--axis-z)"
                                value={workbench.selectedBoneTransform.scale[2]}
                                step={0.05}
                                fineStep={0.01}
                                min={0.05}
                                max={20}
                                onScrubStart={startScrub}
                                onChange={(v) => workbench.updateBoneNumeric("scale", 2, v)}
                                onScrubEnd={endBoneScrub}
                            />
                        </div>
                    </div>

                    <label class="check-row">
                        <input
                            type="checkbox"
                            checked={workbench.selectedBoneTransform.mirror}
                            onchange={(e) =>
                                void workbench.setBoneMirror((e.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>Mirror UV default bone ({workbench.selectedBoneTransform.cubeCount} cubes)</span>
                    </label>
                </section>
            {:else}
                <section class="wb-section">
                    <div class="wb-section-head">
                        <span class="wb-section-title">Modeling &amp; Transform</span>
                    </div>
                    <p class="muted-note">
                        Klik cube atau bone di viewport / Outliner untuk mengedit geometri, UV, atau parenting.
                    </p>
                    <div class="btn-row-2">
                        <button type="button" class="wb-btn" onclick={() => void workbench.addCube()}>
                            <PackagePlus size={12} />
                            <span>+ Cube</span>
                        </button>
                        <button type="button" class="wb-btn" onclick={() => void workbench.addBone()}>
                            <FolderPlus size={12} />
                            <span>+ Bone</span>
                        </button>
                    </div>
                </section>
            {/if}

            <!-- bagian shading khusus hp biar gampang ganti shading tanpa topbar penuh -->
            <section class="wb-section mobile-shading-section">
                <div class="wb-section-head">
                    <span class="wb-section-title">Viewport Shading</span>
                </div>
                <div class="shading-row">
                    {#each SHADING_MODES as item (item.mode)}
                        <button
                            type="button"
                            class={["shading-chip", { "is-active": workbench.shadingMode === item.mode }]}
                            onclick={() => workbench.setShadingMode(item.mode)}
                        >
                            {item.label}
                        </button>
                    {/each}
                </div>
            </section>

            <!-- bagian file, bbmodel, sama geometry -->
            <section class="wb-section">
                <div class="wb-section-head">
                    <span class="wb-section-title">Model &amp; Geometry</span>
                    <button
                        type="button"
                        class="link-btn"
                        onclick={() => void workbench.newBlankModel()}
                        title="Buat proyek kosong baru"
                    >
                        <FilePlus size={11} />
                        <span>Baru</span>
                    </button>
                </div>

                <div class="btn-row-2">
                    <button type="button" class="wb-btn" onclick={() => modelInputEl?.click()}>
                        <FolderOpen size={12} />
                        <span>JSON / BBModel</span>
                    </button>
                    <button type="button" class="wb-btn" onclick={() => pngInputEl?.click()}>
                        <Image size={12} />
                        <span>Muat PNG</span>
                    </button>
                    <input
                        bind:this={modelInputEl}
                        type="file"
                        accept=".json,.bbmodel"
                        class="sr-file"
                        onchange={onModelSelected}
                    />
                    <input bind:this={pngInputEl} type="file" accept=".png" class="sr-file" onchange={onPngSelected} />
                </div>

                {#if workbench.geometries.length > 1}
                    <label class="wb-field">
                        <span class="wb-field-label">Geometry Aktif ({workbench.geometries.length})</span>
                        <select
                            class="wb-select mono"
                            value={workbench.activeGeometryIndex ?? 0}
                            onchange={onGeometryChange}
                        >
                            {#each workbench.geometries as geo, idx}
                                <option value={idx}>{idx + 1}. {getGeometryIdentifier(geo, idx)}</option>
                            {/each}
                        </select>
                    </label>
                {/if}

                {#if workbench.modelStats}
                    <div class="kv-grid">
                        <span>Identifier</span>
                        <strong class="mono scroll-val" title={workbench.activeGeometryIdentifier}>
                            {workbench.activeGeometryIdentifier}
                        </strong>
                        <span>Format</span>
                        <strong class="mono">{workbench.modelStats.formatVersion}</strong>
                        <span>Texture</span>
                        <strong class="mono">
                            {workbench.modelStats.textureWidth}×{workbench.modelStats.textureHeight}
                        </strong>
                        <span>UV Mode</span>
                        <strong class="mono">{workbench.modelStats.uvMode}</strong>
                        <span>Topology</span>
                        <strong class="mono">
                            {workbench.modelStats.boneCount}B · {workbench.modelStats.cubeCount}C
                        </strong>
                    </div>
                {/if}

                <label class="check-row">
                    <input type="checkbox" bind:checked={workbench.bakeScaleOnExport} />
                    <span>Bake bone scale ke cube saat Export JSON</span>
                </label>
            </section>
        {:else if workbench.rightTab === "uv"}
            <UvPaintPanel />
        {:else}
            <!-- tab live skin relay -->
            <section class="wb-section">
                <div class="wb-section-head">
                    <span class="wb-section-title">Koneksi Server Relay</span>
                    <span class="peer-tag mono">
                        {workbench.relayPeersCount} {workbench.relayPeersCount === 1 ? "device" : "devices"}
                    </span>
                </div>

                <label class="wb-field">
                    <span class="wb-field-label">Relay WS URL</span>
                    <input
                        class="wb-input mono"
                        type="text"
                        bind:value={workbench.relayUrl}
                        placeholder="wss://bedrock3dlab-relay.zulfahmifjr.workers.dev/ws"
                        autocomplete="off"
                    />
                </label>

                <div class="btn-row-2">
                    <label class="wb-field">
                        <span class="wb-field-label">Server ID</span>
                        <input
                            class="wb-input mono"
                            type="text"
                            bind:value={workbench.relayServerId}
                            placeholder="srv_..."
                            autocomplete="off"
                        />
                    </label>
                    <label class="wb-field">
                        <span class="wb-field-label">Pair Code</span>
                        <input
                            class="wb-input mono"
                            type="text"
                            bind:value={workbench.relayPairCode}
                            placeholder="XXXX-XXXX"
                            autocomplete="off"
                        />
                    </label>
                </div>

                <div class="btn-row-2">
                    <button
                        type="button"
                        class="wb-btn wb-btn-primary"
                        disabled={workbench.relayState === "connected" || workbench.relayState === "connecting"}
                        onclick={() => workbench.connectRelay()}
                    >
                        <PlugZap size={12} />
                        <span>Connect</span>
                    </button>
                    <button
                        type="button"
                        class="wb-btn"
                        disabled={workbench.relayState === "disconnected"}
                        onclick={() => workbench.disconnectRelay()}
                    >
                        <Plug size={12} />
                        <span>Disconnect</span>
                    </button>
                </div>

                <div class="relay-status-line">
                    <span
                        class={[
                            "tab-dot",
                            {
                                "is-online": workbench.canRelayControl,
                                "is-warn": workbench.relayState === "connecting",
                                "is-err": workbench.relayState === "error",
                            },
                        ]}
                    ></span>
                    <span class="mono status-text">{workbench.relayStatus}</span>
                </div>
            </section>

            {#if workbench.activeRelaySkin}
                <section class="wb-section">
                    <div class="wb-section-head">
                        <span class="wb-section-title">Skin Player Aktif</span>
                    </div>

                    <div class="kv-grid">
                        <span>Player</span>
                        <strong class="mono scroll-val" title={workbench.activeRelaySkin.playerName}>
                            {workbench.activeRelaySkin.playerName || "-"}
                        </strong>
                        <span>Skin ID</span>
                        <strong class="mono scroll-val" title={workbench.activeRelaySkin.skinId}>
                            {workbench.activeRelaySkin.skinId || "-"}
                        </strong>
                        <span>Texture</span>
                        <strong class="mono">
                            {workbench.activeRelaySkin.textureWidth}×{workbench.activeRelaySkin.textureHeight}
                        </strong>
                        <span>Geometry</span>
                        <strong class="mono scroll-val" title={workbench.activeRelaySkin.geometryLabel}>
                            {workbench.activeRelaySkin.geometryLabel}
                        </strong>
                    </div>

                    <label class="check-row">
                        <input
                            type="checkbox"
                            checked={workbench.relayLiveSyncEnabled}
                            onchange={(e) => workbench.toggleRelayLiveSync((e.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>Live Sync 2-Arah antar device &amp; server</span>
                    </label>

                    <div class="btn-row-2">
                        <button
                            type="button"
                            class="wb-btn wb-btn-primary"
                            disabled={!workbench.canRelayApply}
                            onclick={() =>
                                void workbench.applyRelaySkin({ live: false, includeSkinData: true, fullSync: true })}
                        >
                            <Send size={12} />
                            <span>Apply</span>
                        </button>
                        <button
                            type="button"
                            class="wb-btn"
                            disabled={!workbench.canRelayRevert}
                            onclick={() => workbench.revertRelaySkin()}
                        >
                            <Undo2 size={12} />
                            <span>Revert</span>
                        </button>
                    </div>
                </section>
            {/if}

            <section class="wb-section flex-grow">
                <div class="wb-section-head">
                    <span class="wb-section-title">Player Online ({workbench.relayPlayers.length})</span>
                    <button
                        type="button"
                        class="link-btn"
                        disabled={!workbench.canRelayControl}
                        onclick={() => workbench.refreshRelayPlayers()}
                    >
                        <RefreshCw size={11} />
                        <span>Refresh</span>
                    </button>
                </div>

                {#if workbench.relayPlayers.length === 0}
                    <p class="muted-note">
                        {workbench.canRelayControl
                            ? "Belum ada player online di server."
                            : "Hubungkan server via /b3dlab link untuk memuat daftar player."}
                    </p>
                {:else}
                    <div class="player-list">
                        {#each workbench.relayPlayers as player (getRelayPlayerKey(player))}
                            <button
                                type="button"
                                class={[
                                    "player-row",
                                    {
                                        "is-active": workbench.selectedRelayPlayerKey === getRelayPlayerKey(player),
                                        "is-offline": !player.online,
                                    },
                                ]}
                                disabled={!player.online}
                                onclick={() => workbench.requestRelayPlayerSkin(player)}
                            >
                                <div class="player-main">
                                    <strong class="player-name">{player.name}</strong>
                                    <span class="player-uuid mono">{player.uuid || "UUID tidak tersedia"}</span>
                                </div>
                                <span class={["player-state mono", { "is-online": player.online }]}>
                                    {player.online ? "online" : "offline"}
                                </span>
                            </button>
                        {/each}
                    </div>
                {/if}
            </section>
        {/if}
    </div>
</aside>

<style>
    .inspector-panel {
        width: 100%;
        max-width: 100%;
        height: 100%;
        background: var(--bg-panel);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .tab-bar {
        height: 34px;
        display: flex;
        align-items: stretch;
        border-bottom: 1px solid var(--border);
        background: var(--bg-bar);
        flex-shrink: 0;
        min-width: 0;
    }

    .tab-group {
        flex: 1;
        min-width: 0;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .tab-btn {
        border: none;
        border-bottom: 2px solid transparent;
        background: transparent;
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        min-width: 0;
    }

    .tab-btn:hover {
        color: var(--text);
    }

    .tab-btn.is-active {
        color: #ffffff;
        background: var(--bg-panel);
        border-bottom-color: var(--accent);
    }

    .mobile-sheet-controls {
        display: none;
        align-items: center;
        gap: 2px;
        padding: 0 6px;
        border-left: 1px solid var(--border);
        flex-shrink: 0;
    }

    .sheet-ico-btn {
        width: 28px;
        height: 28px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .sheet-ico-btn:hover {
        background: var(--bg-hover);
        color: var(--text);
    }

    .tab-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--text-dim);
        flex-shrink: 0;
    }

    .tab-dot.is-online {
        background: var(--ok);
    }

    .tab-dot.is-warn {
        background: var(--warn);
    }

    .tab-dot.is-err {
        background: var(--err);
    }

    .panel-body {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
        overflow-x: hidden;
        display: flex;
        flex-direction: column;
    }

    .vec-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
    }

    .vec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
    }

    .vec-label {
        font-size: 10.5px;
        color: var(--text-muted);
    }

    .vec-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 5px;
    }

    .action-strip {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 5px;
    }

    .action-strip-5 {
        display: grid;
        grid-template-columns: 1fr 1fr auto auto auto;
        gap: 4px;
    }

    .compact-act {
        padding: 0 7px;
        font-size: 11px;
    }

    .inflate-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
    }

    .compact-check {
        white-space: nowrap;
    }

    .uv-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        border-radius: 4px;
        background: rgba(12, 14, 18, 0.55);
        border: 1px solid var(--border);
    }

    .mini-seg {
        display: inline-flex;
        padding: 2px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        gap: 2px;
    }

    .mini-seg-btn {
        height: 20px;
        padding: 0 7px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
    }

    .mini-seg-btn.is-active {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .face-tabs {
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 3px;
    }

    .face-btn {
        height: 22px;
        border-radius: 3px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
    }

    .face-btn.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.55);
        color: #ffffff;
    }

    .uv-rot-btn {
        width: 100%;
        font-size: 11px;
    }

    .kv-grid {
        display: grid;
        grid-template-columns: minmax(64px, auto) minmax(0, 1fr);
        gap: 4px 10px;
        align-items: center;
        padding: 8px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        font-size: 11px;
        overflow: hidden;
    }

    .kv-grid span {
        color: var(--text-muted);
        white-space: nowrap;
    }

    .kv-grid strong {
        color: var(--text);
        font-weight: 500;
        text-align: right;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .scroll-val {
        display: block;
        overflow-x: auto;
        overflow-y: hidden;
        white-space: nowrap;
        scrollbar-width: none;
    }

    .scroll-val::-webkit-scrollbar {
        display: none;
    }

    .btn-row-2 {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 6px;
    }

    .link-btn {
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-size: 11px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        padding: 2px 4px;
        border-radius: 3px;
        white-space: nowrap;
        flex-shrink: 0;
    }

    .link-btn:hover:not(:disabled) {
        color: var(--text);
        background: var(--bg-hover);
    }

    .link-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
    }

    .check-row {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 11px;
        color: var(--text-muted);
        cursor: pointer;
        accent-color: var(--accent);
        min-width: 0;
    }

    .muted-note {
        margin: 0;
        font-size: 11px;
        color: var(--text-dim);
        line-height: 1.45;
    }

    .peer-tag {
        font-size: 10px;
        color: var(--text-dim);
    }

    .relay-status-line {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 8px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        font-size: 11px;
        color: var(--text-muted);
        min-width: 0;
    }

    .status-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }

    .player-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .player-row {
        width: 100%;
        text-align: left;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        padding: 7px 8px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        cursor: pointer;
        transition: border-color 0.12s ease, background 0.12s ease;
    }

    .player-row:hover:not(:disabled) {
        background: var(--bg-elevated);
        border-color: var(--border-strong);
    }

    .player-row.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.55);
    }

    .player-row.is-offline {
        opacity: 0.5;
        cursor: default;
    }

    .player-main {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .player-name {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .player-uuid {
        font-size: 10px;
        color: var(--text-dim);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .player-state {
        font-size: 10px;
        color: var(--text-dim);
    }

    .player-state.is-online {
        color: var(--ok);
    }

    .mobile-shading-section {
        display: none;
    }

    .shading-row {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 4px;
    }

    .shading-chip {
        height: 26px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10.5px;
        font-weight: 500;
        cursor: pointer;
    }

    .shading-chip.is-active {
        background: var(--bg-selected);
        border-color: rgba(76, 139, 245, 0.5);
        color: #ffffff;
    }

    .flex-grow {
        flex: 1;
        border-bottom: none;
    }

    .sr-file {
        display: none;
    }

    @media (max-width: 860px) {
        .mobile-sheet-controls {
            display: flex;
        }

        .mobile-shading-section {
            display: flex;
        }
    }
</style>

<script lang="ts">
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import ChevronUp from "@lucide/svelte/icons/chevron-up";
    import CircleDot from "@lucide/svelte/icons/circle-dot";
    import Diamond from "@lucide/svelte/icons/diamond";
    import Download from "@lucide/svelte/icons/download";
    import Pause from "@lucide/svelte/icons/pause";
    import Play from "@lucide/svelte/icons/play";
    import Plus from "@lucide/svelte/icons/plus";
    import Repeat from "@lucide/svelte/icons/repeat";
    import SkipBack from "@lucide/svelte/icons/skip-back";
    import SkipForward from "@lucide/svelte/icons/skip-forward";
    import Trash from "@lucide/svelte/icons/trash";
    import Upload from "@lucide/svelte/icons/upload";
    import X from "@lucide/svelte/icons/x";
    import type { AnimChannel, AnimInterpolation, AnimKeyframe, AnimLoopMode } from "../lib/types/animation";
    import { workbench } from "../lib/state/workbench.svelte";
    import ScrubNumber from "./ScrubNumber.svelte";

    const LOOP_CYCLE: AnimLoopMode[] = ["loop", "once", "hold"];
    const LOOP_LABELS: Record<AnimLoopMode, string> = {
        loop: "Loop",
        once: "Once",
        hold: "Hold",
    };
    const SPEED_STEPS = [0.25, 0.5, 1, 1.5, 2];

    let animInputEl = $state<HTMLInputElement | null>(null);
    let rulerEl = $state<HTMLDivElement | null>(null);
    let scrubbingRuler = false;
    let draggingKf: {
        boneName: string;
        channel: AnimChannel;
        keyframeId: string;
        laneEl: HTMLElement;
    } | null = null;

    let clip = $derived(workbench.activeAnimation);
    let selectedKfObj = $derived(workbench.getSelectedKeyframeObject());

    let displayBones = $derived.by(() => {
        const names: string[] = [];
        const seen = new Set<string>();
        if (workbench.selectedBoneName) {
            names.push(workbench.selectedBoneName);
            seen.add(workbench.selectedBoneName);
        }
        if (clip) {
            for (const bName of Object.keys(clip.bones)) {
                if (!seen.has(bName)) {
                    names.push(bName);
                    seen.add(bName);
                }
            }
        }
        if (names.length === 0 && workbench.allBoneNames.length > 0) {
            names.push(workbench.allBoneNames[0]);
        }
        return names;
    });

    let rulerTicks = $derived.by(() => {
        const len = clip?.length ?? 2;
        const step = len <= 1 ? 0.25 : len <= 4 ? 0.5 : len <= 10 ? 1 : 2;
        const ticks: { time: number; pct: number; label: string }[] = [];
        for (let t = 0; t <= len + 1e-5; t += step) {
            const cleanT = Math.min(len, Math.round(t * 100) / 100);
            ticks.push({
                time: cleanT,
                pct: len > 0 ? (cleanT / len) * 100 : 0,
                label: `${cleanT.toFixed(step < 1 ? 2 : 1).replace(/\.00$/, "")}s`,
            });
        }
        return ticks;
    });

    let playheadPct = $derived(
        clip && clip.length > 0 ? Math.max(0, Math.min(100, (workbench.animTime / clip.length) * 100)) : 0
    );

    function cycleLoopMode() {
        if (!clip) return;
        const idx = LOOP_CYCLE.indexOf(clip.loop);
        workbench.setActiveAnimationLoop(LOOP_CYCLE[(idx + 1) % LOOP_CYCLE.length]);
    }

    function cycleSpeed() {
        const idx = SPEED_STEPS.indexOf(workbench.animSpeed);
        workbench.animSpeed = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    }

    function onImportAnimSelected(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) void workbench.importAnimationFile(file);
        input.value = "";
    }

    function onPresetSelect(event: Event) {
        const select = event.currentTarget as HTMLSelectElement;
        const val = select.value as "idle" | "walk" | "wave" | "";
        if (val) {
            workbench.loadPresetAnimation(val);
            select.value = "";
        }
    }

    function clientXToAnimTime(clientX: number, el: HTMLElement): number {
        const len = clip?.length ?? 1;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return 0;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        return ratio * len;
    }

    function onRulerPointerDown(event: PointerEvent) {
        if (event.button !== 0 || !rulerEl) return;
        rulerEl.setPointerCapture(event.pointerId);
        scrubbingRuler = true;
        workbench.pauseAnimation();
        workbench.setAnimTime(clientXToAnimTime(event.clientX, rulerEl));
    }

    function onRulerPointerMove(event: PointerEvent) {
        if (!scrubbingRuler || !rulerEl) return;
        workbench.setAnimTime(clientXToAnimTime(event.clientX, rulerEl));
    }

    function onRulerPointerUp(event: PointerEvent) {
        if (!scrubbingRuler) return;
        if (rulerEl?.hasPointerCapture(event.pointerId)) {
            rulerEl.releasePointerCapture(event.pointerId);
        }
        scrubbingRuler = false;
    }

    function onKfPointerDown(
        event: PointerEvent,
        boneName: string,
        channel: AnimChannel,
        kf: AnimKeyframe
    ) {
        event.stopPropagation();
        if (event.button !== 0) return;
        const btn = event.currentTarget as HTMLElement;
        const laneEl = btn.closest(".lane-area") as HTMLElement | null;
        btn.setPointerCapture(event.pointerId);
        workbench.selectKeyframe({ boneName, channel, keyframeId: kf.id });
        if (laneEl) {
            draggingKf = { boneName, channel, keyframeId: kf.id, laneEl };
        }
    }

    function onKfPointerMove(event: PointerEvent) {
        if (!draggingKf) return;
        const nextTime = clientXToAnimTime(event.clientX, draggingKf.laneEl);
        workbench.moveKeyframeTime(
            draggingKf.boneName,
            draggingKf.channel,
            draggingKf.keyframeId,
            nextTime
        );
    }

    function onKfPointerUp(event: PointerEvent) {
        const btn = event.currentTarget as HTMLElement;
        if (btn.hasPointerCapture(event.pointerId)) {
            btn.releasePointerCapture(event.pointerId);
        }
        draggingKf = null;
    }

    function getChannelKeyframes(boneName: string, channel: AnimChannel): AnimKeyframe[] {
        return clip?.bones[boneName]?.[channel] ?? [];
    }

    function kfPct(time: number): number {
        const len = clip?.length ?? 1;
        return len > 0 ? Math.max(0, Math.min(100, (time / len) * 100)) : 0;
    }
</script>

<section class="timeline-dock" aria-label="Animation Timeline">
    <!-- bar transport & manajemen clip animasi -->
    <div class="tl-bar">
        <div class="tl-group clip-group">
            <select
                class="wb-select mono clip-select"
                value={workbench.activeAnimationId || ""}
                onchange={(e) => workbench.selectAnimation((e.currentTarget as HTMLSelectElement).value)}
                aria-label="Active animation clip"
            >
                {#if workbench.animations.length === 0}
                    <option value="">(Tidak ada clip)</option>
                {:else}
                    {#each workbench.animations as item (item.id)}
                        <option value={item.id}>{item.name}</option>
                    {/each}
                {/if}
            </select>

            <button
                type="button"
                class="tl-ico-btn"
                onclick={() => workbench.createNewAnimation()}
                title="Buat clip animasi kosong baru"
            >
                <Plus size={13} />
            </button>

            <select
                class="wb-select preset-select"
                onchange={onPresetSelect}
                aria-label="Muat preset animasi"
                title="Muat preset animasi siap pakai"
            >
                <option value="">Preset...</option>
                <option value="idle">Idle Breathe</option>
                <option value="walk">Walk Cycle</option>
                <option value="wave">Wave Hello</option>
            </select>

            <button
                type="button"
                class="tl-ico-btn"
                onclick={() => animInputEl?.click()}
                title="Import Bedrock .animation.json"
            >
                <Upload size={13} />
            </button>
            <button
                type="button"
                class="tl-ico-btn"
                disabled={workbench.animations.length === 0}
                onclick={() => workbench.exportAnimationsJson()}
                title="Export Bedrock .animation.json"
            >
                <Download size={13} />
            </button>
            <button
                type="button"
                class="tl-ico-btn is-danger"
                disabled={!clip}
                onclick={() => workbench.deleteActiveAnimation()}
                title="Hapus clip aktif"
            >
                <Trash size={12} />
            </button>
            <input
                bind:this={animInputEl}
                type="file"
                accept=".json"
                class="sr-file"
                onchange={onImportAnimSelected}
            />
        </div>

        <div class="tl-group transport-group">
            <button
                type="button"
                class="tl-ico-btn"
                disabled={!clip}
                onclick={() => workbench.stopAnimation()}
                title="Ke awal (0.00s)"
            >
                <SkipBack size={13} />
            </button>
            <button
                type="button"
                class={["wb-btn play-btn", { "wb-btn-primary": workbench.isPlaying }]}
                disabled={!clip}
                onclick={() => workbench.togglePlayAnimation()}
                title="Play / Pause (Space)"
            >
                {#if workbench.isPlaying}
                    <Pause size={13} />
                {:else}
                    <Play size={13} />
                {/if}
            </button>
            <button
                type="button"
                class="tl-ico-btn"
                disabled={!clip}
                onclick={() => {
                    workbench.pauseAnimation();
                    if (clip) workbench.setAnimTime(clip.length);
                }}
                title="Ke akhir clip"
            >
                <SkipForward size={13} />
            </button>

            <span class="timecode mono">
                {workbench.animTime.toFixed(2)}s / {(clip?.length ?? 0).toFixed(2)}s
            </span>

            <button
                type="button"
                class="tl-pill mono"
                disabled={!clip}
                onclick={cycleLoopMode}
                title="Ganti mode Loop / Once / Hold"
            >
                <Repeat size={11} />
                <span>{clip ? LOOP_LABELS[clip.loop] : "Loop"}</span>
            </button>

            <button
                type="button"
                class="tl-pill mono"
                onclick={cycleSpeed}
                title="Ganti kecepatan playback"
            >
                {workbench.animSpeed}×
            </button>

            {#if clip}
                <label class="len-field" title="Durasi animasi (detik)">
                    <span class="mono">Len</span>
                    <input
                        class="len-input mono"
                        type="number"
                        min="0.1"
                        max="60"
                        step="0.25"
                        value={clip.length}
                        onchange={(e) =>
                            workbench.setActiveAnimationLength(
                                Number((e.currentTarget as HTMLInputElement).value)
                            )}
                    />
                </label>
            {/if}
        </div>

        <div class="tl-group right-group">
            <button
                type="button"
                class={["tl-pill", { "is-rec": workbench.autoKeyEnabled }]}
                onclick={() => (workbench.autoKeyEnabled = !workbench.autoKeyEnabled)}
                title="Auto-Key: otomatis rekam keyframe saat menggeser/memutar bone"
            >
                <CircleDot size={11} />
                <span class="hide-xs">Auto</span>
            </button>

            <button
                type="button"
                class="wb-btn key-btn"
                onclick={() => workbench.addKeyframeForSelectedBone("all")}
                title="Rekam keyframe R/P/S bone terpilih di waktu aktif (K)"
            >
                <Diamond size={11} />
                <span>+ Key</span>
            </button>

            <button
                type="button"
                class="tl-ico-btn mobile-only"
                onclick={() => workbench.toggleMobileSheetExpand()}
                title={workbench.mobileSheetExpanded ? "Kecilkan panel" : "Perluas panel"}
            >
                {#if workbench.mobileSheetExpanded}
                    <ChevronDown size={14} />
                {:else}
                    <ChevronUp size={14} />
                {/if}
            </button>
            <button
                type="button"
                class="tl-ico-btn"
                onclick={() => workbench.setTimelineOpen(false)}
                title="Tutup Timeline & kembali ke Bind Pose (T)"
                aria-label="Tutup Timeline"
            >
                <X size={14} />
            </button>
        </div>
    </div>

    <!-- bar edit cepat keyframe yang sedang dipilih -->
    {#if workbench.selectedKeyframe && selectedKfObj}
        <div class="kf-editor-bar">
            <span class="kf-tag mono">
                {workbench.selectedKeyframe.boneName} · {workbench.selectedKeyframe.channel} @ {selectedKfObj.time.toFixed(2)}s
            </span>
            <div class="kf-scrubs">
                <ScrubNumber
                    label="X"
                    axisColor="var(--axis-x)"
                    value={selectedKfObj.value[0]}
                    step={workbench.selectedKeyframe.channel === "scale" ? 0.05 : 1}
                    fineStep={0.1}
                    onChange={(v) => workbench.updateSelectedKeyframeValue(0, v)}
                />
                <ScrubNumber
                    label="Y"
                    axisColor="var(--axis-y)"
                    value={selectedKfObj.value[1]}
                    step={workbench.selectedKeyframe.channel === "scale" ? 0.05 : 1}
                    fineStep={0.1}
                    onChange={(v) => workbench.updateSelectedKeyframeValue(1, v)}
                />
                <ScrubNumber
                    label="Z"
                    axisColor="var(--axis-z)"
                    value={selectedKfObj.value[2]}
                    step={workbench.selectedKeyframe.channel === "scale" ? 0.05 : 1}
                    fineStep={0.1}
                    onChange={(v) => workbench.updateSelectedKeyframeValue(2, v)}
                />
            </div>
            <div class="kf-interp">
                {#each ["linear", "catmullrom", "step"] as mode (mode)}
                    <button
                        type="button"
                        class={[
                            "interp-btn",
                            { "is-active": selectedKfObj.interpolation === mode },
                        ]}
                        onclick={() =>
                            workbench.setSelectedKeyframeInterpolation(mode as AnimInterpolation)}
                    >
                        {mode === "catmullrom" ? "Smooth" : mode === "step" ? "Step" : "Linear"}
                    </button>
                {/each}
            </div>
            <button
                type="button"
                class="tl-ico-btn is-danger"
                onclick={() => workbench.deleteSelectedKeyframe()}
                title="Hapus keyframe terpilih"
            >
                <Trash size={12} />
            </button>
        </div>
    {/if}

    <!-- area dope sheet timeline -->
    <div class="dope-sheet">
        <div class="ruler-row">
            <div class="track-head-corner">
                <span>Bone Tracks</span>
                <span class="mono">{displayBones.length}</span>
            </div>
            <div
                bind:this={rulerEl}
                class="ruler-track"
                role="slider"
                tabindex="0"
                aria-label="Animation scrubber"
                aria-valuemin={0}
                aria-valuemax={clip?.length ?? 2}
                aria-valuenow={workbench.animTime}
                onpointerdown={onRulerPointerDown}
                onpointermove={onRulerPointerMove}
                onpointerup={onRulerPointerUp}
                onpointercancel={onRulerPointerUp}
            >
                {#each rulerTicks as tick (tick.time)}
                    <div class="ruler-tick" style={`left: ${tick.pct}%`}>
                        <span class="mono">{tick.label}</span>
                    </div>
                {/each}
                <div class="playhead-cap" style={`left: ${playheadPct}%`}></div>
            </div>
        </div>

        <div class="tracks-scroll">
            {#if !clip}
                <div class="empty-tl">
                    Klik <strong>+</strong> atau pilih <strong>Preset</strong> untuk mulai membuat animasi.
                </div>
            {:else}
                {#each displayBones as bName (bName)}
                    <div
                        class={[
                            "track-row",
                            { "is-selected": workbench.selectedBoneName === bName },
                        ]}
                    >
                        <div class="track-label-cell">
                            <button
                                type="button"
                                class="bone-select-btn mono"
                                onclick={() => workbench.selectBone(bName)}
                                title={`Pilih bone ${bName}`}
                            >
                                {bName}
                            </button>
                            <div class="ch-quick-btns">
                                <button
                                    type="button"
                                    class="ch-dot ch-r mono"
                                    onclick={() => {
                                        workbench.selectBone(bName);
                                        workbench.addKeyframeForSelectedBone("rotation");
                                    }}
                                    title="Tambah Keyframe Rotation"
                                >
                                    R
                                </button>
                                <button
                                    type="button"
                                    class="ch-dot ch-p mono"
                                    onclick={() => {
                                        workbench.selectBone(bName);
                                        workbench.addKeyframeForSelectedBone("position");
                                    }}
                                    title="Tambah Keyframe Position"
                                >
                                    P
                                </button>
                                <button
                                    type="button"
                                    class="ch-dot ch-s mono"
                                    onclick={() => {
                                        workbench.selectBone(bName);
                                        workbench.addKeyframeForSelectedBone("scale");
                                    }}
                                    title="Tambah Keyframe Scale"
                                >
                                    S
                                </button>
                            </div>
                        </div>

                        <div
                            class="lane-area"
                            role="presentation"
                            onpointerdown={(e) => {
                                if (e.target === e.currentTarget) {
                                    workbench.pauseAnimation();
                                    workbench.setAnimTime(
                                        clientXToAnimTime(e.clientX, e.currentTarget as HTMLElement)
                                    );
                                }
                            }}
                        >
                            <div class="playhead-line" style={`left: ${playheadPct}%`}></div>

                            {#each getChannelKeyframes(bName, "rotation") as kf (kf.id)}
                                <button
                                    type="button"
                                    class={[
                                        "kf-marker kf-rot",
                                        {
                                            "is-smooth": kf.interpolation === "catmullrom",
                                            "is-step": kf.interpolation === "step",
                                            "is-active": workbench.selectedKeyframe?.keyframeId === kf.id,
                                        },
                                    ]}
                                    style={`left: ${kfPct(kf.time)}%`}
                                    onpointerdown={(e) => onKfPointerDown(e, bName, "rotation", kf)}
                                    onpointermove={onKfPointerMove}
                                    onpointerup={onKfPointerUp}
                                    onpointercancel={onKfPointerUp}
                                    title={`Rot @ ${kf.time.toFixed(2)}s [${kf.value.join(", ")}]`}
                                    aria-label={`Rotation keyframe at ${kf.time}s`}
                                ></button>
                            {/each}

                            {#each getChannelKeyframes(bName, "position") as kf (kf.id)}
                                <button
                                    type="button"
                                    class={[
                                        "kf-marker kf-pos",
                                        {
                                            "is-smooth": kf.interpolation === "catmullrom",
                                            "is-step": kf.interpolation === "step",
                                            "is-active": workbench.selectedKeyframe?.keyframeId === kf.id,
                                        },
                                    ]}
                                    style={`left: ${kfPct(kf.time)}%`}
                                    onpointerdown={(e) => onKfPointerDown(e, bName, "position", kf)}
                                    onpointermove={onKfPointerMove}
                                    onpointerup={onKfPointerUp}
                                    onpointercancel={onKfPointerUp}
                                    title={`Pos @ ${kf.time.toFixed(2)}s [${kf.value.join(", ")}]`}
                                    aria-label={`Position keyframe at ${kf.time}s`}
                                ></button>
                            {/each}

                            {#each getChannelKeyframes(bName, "scale") as kf (kf.id)}
                                <button
                                    type="button"
                                    class={[
                                        "kf-marker kf-scl",
                                        {
                                            "is-smooth": kf.interpolation === "catmullrom",
                                            "is-step": kf.interpolation === "step",
                                            "is-active": workbench.selectedKeyframe?.keyframeId === kf.id,
                                        },
                                    ]}
                                    style={`left: ${kfPct(kf.time)}%`}
                                    onpointerdown={(e) => onKfPointerDown(e, bName, "scale", kf)}
                                    onpointermove={onKfPointerMove}
                                    onpointerup={onKfPointerUp}
                                    onpointercancel={onKfPointerUp}
                                    title={`Scale @ ${kf.time.toFixed(2)}s [${kf.value.join(", ")}]`}
                                    aria-label={`Scale keyframe at ${kf.time}s`}
                                ></button>
                            {/each}
                        </div>
                    </div>
                {/each}
            {/if}
        </div>
    </div>
</section>

<style>
    .timeline-dock {
        width: 100%;
        height: 100%;
        background: var(--bg-panel);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .tl-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 8px;
        min-height: 34px;
        background: var(--bg-bar);
        border-bottom: 1px solid var(--border);
        flex-shrink: 0;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .tl-bar::-webkit-scrollbar {
        display: none;
    }

    .tl-group {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
    }

    .clip-select {
        width: 146px;
        height: 24px;
        font-size: 11px;
        padding: 0 6px;
    }

    .preset-select {
        width: 82px;
        height: 24px;
        font-size: 10.5px;
        padding: 0 5px;
        color: var(--text-muted);
    }

    .tl-ico-btn {
        width: 24px;
        height: 24px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
    }

    .tl-ico-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        color: var(--text);
    }

    .tl-ico-btn.is-danger:hover:not(:disabled) {
        background: rgba(224, 85, 85, 0.2);
        color: #f28a8a;
    }

    .tl-ico-btn:disabled {
        opacity: 0.3;
        cursor: not-allowed;
    }

    .play-btn {
        width: 28px;
        height: 24px;
        padding: 0;
    }

    .key-btn {
        height: 24px;
        padding: 0 8px;
        font-size: 10.5px;
    }

    .timecode {
        font-size: 10.5px;
        color: var(--text);
        padding: 0 4px;
        white-space: nowrap;
    }

    .tl-pill {
        height: 24px;
        padding: 0 7px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text-muted);
        font-size: 10.5px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        white-space: nowrap;
    }

    .tl-pill:hover:not(:disabled) {
        border-color: var(--border-strong);
        color: var(--text);
    }

    .tl-pill.is-rec {
        border-color: rgba(224, 85, 85, 0.55);
        background: rgba(224, 85, 85, 0.14);
        color: #f59595;
    }

    .len-field {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 10px;
        color: var(--text-dim);
    }

    .len-input {
        width: 48px;
        height: 24px;
        padding: 0 5px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        color: var(--text);
        font-size: 10.5px;
        outline: none;
    }

    .len-input:focus {
        border-color: var(--accent);
    }

    .kf-editor-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 8px;
        background: #141821;
        border-bottom: 1px solid var(--border);
        flex-shrink: 0;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .kf-tag {
        font-size: 10.5px;
        color: var(--accent-hover);
        white-space: nowrap;
        flex-shrink: 0;
    }

    .kf-scrubs {
        display: grid;
        grid-template-columns: repeat(3, 76px);
        gap: 4px;
        flex-shrink: 0;
    }

    .kf-interp {
        display: inline-flex;
        padding: 2px;
        border-radius: 4px;
        background: var(--bg-input);
        border: 1px solid var(--border);
        gap: 2px;
        flex-shrink: 0;
    }

    .interp-btn {
        height: 20px;
        padding: 0 6px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        font-size: 10px;
        cursor: pointer;
    }

    .interp-btn.is-active {
        background: var(--bg-selected);
        color: #ffffff;
    }

    .dope-sheet {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .ruler-row {
        height: 24px;
        display: grid;
        grid-template-columns: 164px minmax(0, 1fr);
        border-bottom: 1px solid var(--border);
        background: var(--bg-input);
        flex-shrink: 0;
    }

    .track-head-corner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 8px;
        border-right: 1px solid var(--border);
        font-size: 10px;
        font-weight: 600;
        text-transform: uppercase;
        color: var(--text-dim);
    }

    .ruler-track {
        position: relative;
        height: 100%;
        cursor: ew-resize;
        touch-action: none;
        margin: 0 10px;
    }

    .ruler-tick {
        position: absolute;
        top: 0;
        bottom: 0;
        border-left: 1px solid var(--border);
        padding-left: 3px;
        display: flex;
        align-items: center;
        pointer-events: none;
    }

    .ruler-tick span {
        font-size: 9.5px;
        color: var(--text-dim);
    }

    .playhead-cap {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 2px;
        background: var(--accent);
        transform: translateX(-1px);
        pointer-events: none;
    }

    .playhead-cap::before {
        content: "";
        position: absolute;
        top: 0;
        left: -4px;
        width: 10px;
        height: 8px;
        background: var(--accent);
        clip-path: polygon(0 0, 100% 0, 50% 100%);
    }

    .tracks-scroll {
        flex: 1;
        overflow-y: auto;
        overflow-x: hidden;
    }

    .track-row {
        height: 30px;
        display: grid;
        grid-template-columns: 164px minmax(0, 1fr);
        border-bottom: 1px solid rgba(38, 42, 52, 0.55);
    }

    .track-row.is-selected {
        background: rgba(33, 52, 82, 0.24);
    }

    .track-label-cell {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
        padding: 0 6px 0 8px;
        border-right: 1px solid var(--border);
        min-width: 0;
    }

    .bone-select-btn {
        flex: 1;
        min-width: 0;
        border: none;
        background: transparent;
        color: var(--text);
        font-size: 11px;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
        padding: 0;
    }

    .bone-select-btn:hover {
        color: var(--accent-hover);
    }

    .ch-quick-btns {
        display: inline-flex;
        gap: 2px;
        flex-shrink: 0;
    }

    .ch-dot {
        width: 17px;
        height: 17px;
        padding: 0;
        border-radius: 3px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        font-size: 9px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }

    .ch-r { color: #6fa3ff; }
    .ch-p { color: #6ad47b; }
    .ch-s { color: #ebb152; }

    .ch-dot:hover {
        background: var(--bg-hover);
        border-color: var(--border-strong);
    }

    .lane-area {
        position: relative;
        height: 100%;
        margin: 0 10px;
        cursor: pointer;
    }

    .playhead-line {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 1.5px;
        background: rgba(76, 139, 245, 0.72);
        transform: translateX(-0.75px);
        pointer-events: none;
    }

    .kf-marker {
        position: absolute;
        width: 9px;
        height: 9px;
        padding: 0;
        border: 1.5px solid #0f1013;
        transform: translate(-50%, -50%) rotate(45deg);
        cursor: ew-resize;
        touch-action: none;
        z-index: 2;
    }

    .kf-marker.is-smooth {
        border-radius: 50%;
        transform: translate(-50%, -50%);
    }

    .kf-marker.is-step {
        transform: translate(-50%, -50%);
    }

    .kf-rot {
        top: 28%;
        background: #4c8bf5;
    }

    .kf-pos {
        top: 52%;
        background: #55b864;
    }

    .kf-scl {
        top: 76%;
        background: #d99b38;
    }

    .kf-marker.is-active {
        border-color: #ffffff;
        box-shadow: 0 0 0 1.5px var(--accent);
        z-index: 4;
    }

    .empty-tl {
        padding: 20px;
        text-align: center;
        color: var(--text-dim);
        font-size: 11.5px;
    }

    .mobile-only {
        display: none;
    }

    .sr-file {
        display: none;
    }

    @media (max-width: 860px) {
        .mobile-only {
            display: inline-flex;
        }

        .ruler-row,
        .track-row {
            grid-template-columns: 126px minmax(0, 1fr);
        }

        .clip-select {
            width: 112px;
        }

        .hide-xs {
            display: none;
        }
    }
</style>

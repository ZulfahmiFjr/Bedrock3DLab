<script lang="ts">
    interface Props {
        label: string;
        value: number;
        step?: number;
        fineStep?: number;
        precision?: number;
        min?: number;
        max?: number;
        suffix?: string;
        axisColor?: string;
        onScrubStart?: () => void;
        onChange: (nextValue: number) => void;
        onScrubEnd?: () => void;
    }

    let {
        label,
        value,
        step = 1,
        fineStep = 0.1,
        precision = 2,
        min = -10000,
        max = 10000,
        suffix = "",
        axisColor = "",
        onScrubStart,
        onChange,
        onScrubEnd,
    }: Props = $props();

    let editing = $state(false);
    let draftText = $state("");
    let scrubbing = $state(false);
    let inputEl = $state<HTMLInputElement | null>(null);

    let startX = 0;
    let startVal = 0;
    let hasDragged = $state(false);

    function clampAndRound(raw: number): number {
        const clamped = Math.max(min, Math.min(max, raw));
        const factor = Math.pow(10, precision);
        const rounded = Math.round(clamped * factor) / factor;
        return Object.is(rounded, -0) ? 0 : rounded;
    }

    function formatDisplay(v: number): string {
        const clean = clampAndRound(v);
        return Number.isInteger(clean) ? String(clean) : clean.toFixed(precision).replace(/\.?0+$/, "");
    }

    function handlePointerDown(event: PointerEvent) {
        if (editing || event.button !== 0) return;
        const target = event.currentTarget as HTMLElement;
        target.setPointerCapture(event.pointerId);
        startX = event.clientX;
        startVal = value;
        hasDragged = false;
        scrubbing = true;
    }

    function handlePointerMove(event: PointerEvent) {
        if (!scrubbing) return;
        const dx = event.clientX - startX;
        if (!hasDragged && Math.abs(dx) < 3) return;
        if (!hasDragged) {
            hasDragged = true;
            onScrubStart?.();
        }
        const activeStep = event.shiftKey ? fineStep : step;
        const pixelsPerStep = event.shiftKey ? 8 : 5;
        const nextVal = clampAndRound(startVal + Math.round(dx / pixelsPerStep) * activeStep);
        if (nextVal !== value) {
            onChange(nextVal);
        }
    }

    function handlePointerUp(event: PointerEvent) {
        if (!scrubbing) return;
        const target = event.currentTarget as HTMLElement;
        if (target.hasPointerCapture(event.pointerId)) {
            target.releasePointerCapture(event.pointerId);
        }
        scrubbing = false;
        if (hasDragged) {
            onScrubEnd?.();
            hasDragged = false;
            return;
        }
        // klik singkat langsung masuk mode ketik angka presisi
        startEditing();
    }

    function startEditing() {
        draftText = formatDisplay(value);
        editing = true;
        requestAnimationFrame(() => {
            inputEl?.focus();
            inputEl?.select();
        });
    }

    function commitDraft() {
        if (!editing) return;
        editing = false;
        const parsed = Number(draftText.replace(",", "."));
        if (!Number.isFinite(parsed)) return;
        const nextVal = clampAndRound(parsed);
        if (nextVal !== value) {
            onScrubStart?.();
            onChange(nextVal);
            onScrubEnd?.();
        }
    }

    function handleKeyDown(event: KeyboardEvent) {
        if (event.key === "Enter") {
            event.preventDefault();
            commitDraft();
        } else if (event.key === "Escape") {
            event.preventDefault();
            editing = false;
        }
    }
</script>

<div
    class={["scrub-box", { "is-scrubbing": scrubbing && hasDragged, "is-editing": editing }]}
    style={axisColor ? `--axis-tint: ${axisColor}` : ""}
    role="spinbutton"
    tabindex="0"
    aria-label={label}
    aria-valuenow={value}
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    onpointercancel={handlePointerUp}
    onkeydown={(e) => {
        if (!editing && e.key === "Enter") {
            e.preventDefault();
            startEditing();
        }
    }}
    title="Drag kiri/kanan untuk scrub (Shift = halus) atau klik untuk ketik angka"
>
    <span class="scrub-axis">{label}</span>
    {#if editing}
        <input
            bind:this={inputEl}
            class="scrub-input mono"
            type="text"
            inputmode="decimal"
            bind:value={draftText}
            onblur={commitDraft}
            onkeydown={handleKeyDown}
        />
    {:else}
        <span class="scrub-val mono">{formatDisplay(value)}{suffix}</span>
    {/if}
</div>

<style>
    .scrub-box {
        display: flex;
        align-items: center;
        height: 26px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: var(--bg-input);
        overflow: hidden;
        cursor: ew-resize;
        touch-action: pan-y;
        min-width: 0;
        transition: border-color 0.12s ease, background 0.12s ease;
    }

    .scrub-box:hover {
        border-color: var(--border-strong);
        background: #151820;
    }

    .scrub-box.is-scrubbing,
    .scrub-box.is-editing {
        border-color: var(--accent);
        background: #141925;
    }

    .scrub-box.is-editing {
        cursor: text;
    }

    .scrub-axis {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 19px;
        height: 100%;
        flex-shrink: 0;
        font-size: 10px;
        font-weight: 700;
        color: var(--axis-tint, var(--text-muted));
        background: rgba(255, 255, 255, 0.025);
        border-right: 1px solid var(--border);
    }

    .scrub-val {
        flex: 1;
        min-width: 0;
        padding: 0 6px;
        font-size: 11px;
        color: var(--text);
        text-align: right;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .scrub-input {
        flex: 1;
        min-width: 0;
        width: 100%;
        height: 100%;
        padding: 0 6px;
        border: none;
        outline: none;
        background: transparent;
        color: #ffffff;
        font-size: 11px;
        text-align: right;
    }
</style>

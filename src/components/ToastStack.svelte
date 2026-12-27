<script lang="ts">
    import X from "@lucide/svelte/icons/x";
    import { workbench } from "../lib/state/workbench.svelte";
</script>

{#if workbench.toasts.length > 0}
    <div class="toast-stack" aria-live="polite">
        {#each workbench.toasts as toast (toast.id)}
            <div class={`toast-item toast-${toast.kind}`}>
                <span class="toast-bar"></span>
                <span class="toast-msg">{toast.message}</span>
                <button
                    type="button"
                    class="toast-close"
                    onclick={() => workbench.dismissToast(toast.id)}
                    aria-label="Tutup notifikasi"
                >
                    <X size={12} />
                </button>
            </div>
        {/each}
    </div>
{/if}

<style>
    .toast-stack {
        position: fixed;
        right: 12px;
        bottom: 34px;
        z-index: 50;
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-width: 320px;
    }

    .toast-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 8px 7px 0;
        border-radius: 4px;
        border: 1px solid var(--border-strong);
        background: var(--bg-panel);
        color: var(--text);
        font-size: 11.5px;
        box-shadow: 0 8px 22px rgba(0, 0, 0, 0.4);
        overflow: hidden;
    }

    .toast-bar {
        width: 3px;
        align-self: stretch;
        background: var(--accent);
        flex-shrink: 0;
    }

    .toast-success .toast-bar { background: var(--ok); }
    .toast-warning .toast-bar { background: var(--warn); }
    .toast-error .toast-bar { background: var(--err); }

    .toast-msg {
        flex: 1;
        line-height: 1.35;
    }

    .toast-close {
        width: 20px;
        height: 20px;
        border: none;
        border-radius: 3px;
        background: transparent;
        color: var(--text-muted);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
    }

    .toast-close:hover {
        background: var(--bg-hover);
        color: var(--text);
    }

    @media (max-width: 860px) {
        .toast-stack {
            top: 44px;
            bottom: auto;
            left: 8px;
            right: 8px;
            max-width: none;
        }
    }
</style>

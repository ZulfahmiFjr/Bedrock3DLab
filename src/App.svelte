<script lang="ts">
    import { onMount } from "svelte";
    import CommandPalette from "./components/CommandPalette.svelte";
    import InspectorPanel from "./components/InspectorPanel.svelte";
    import OutlinerPanel from "./components/OutlinerPanel.svelte";
    import StatusBar from "./components/StatusBar.svelte";
    import ToastStack from "./components/ToastStack.svelte";
    import ToolRail from "./components/ToolRail.svelte";
    import TopBar from "./components/TopBar.svelte";
    import ViewportCanvas from "./components/ViewportCanvas.svelte";
    import { workbench } from "./lib/state/workbench.svelte";

    let resizingSide = $state<"left" | "right" | null>(null);

    function startResize(side: "left" | "right", event: PointerEvent) {
        if (event.button !== 0) return;
        const target = event.currentTarget as HTMLElement;
        target.setPointerCapture(event.pointerId);
        resizingSide = side;
    }

    function moveResize(event: PointerEvent) {
        if (!resizingSide) return;
        if (resizingSide === "left") {
            workbench.leftWidth = Math.max(180, Math.min(380, event.clientX));
        } else {
            workbench.rightWidth = Math.max(240, Math.min(440, window.innerWidth - event.clientX));
        }
    }

    function endResize(event: PointerEvent) {
        if (!resizingSide) return;
        const target = event.currentTarget as HTMLElement;
        if (target.hasPointerCapture(event.pointerId)) {
            target.releasePointerCapture(event.pointerId);
        }
        resizingSide = null;
    }

    onMount(() => {
        if (window.innerWidth < 900) {
            workbench.leftPanelOpen = false;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            const key = event.key.toLowerCase();
            if ((event.ctrlKey || event.metaKey) && key === "k") {
                event.preventDefault();
                workbench.commandPaletteOpen = !workbench.commandPaletteOpen;
                return;
            }
            const target = event.target as HTMLElement | null;
            const tag = target?.tagName?.toLowerCase();
            if (tag === "input" || tag === "select" || tag === "textarea" || target?.isContentEditable) {
                return;
            }
            if ((event.ctrlKey || event.metaKey) && key === "z") {
                event.preventDefault();
                if (event.shiftKey) {
                    workbench.redo();
                } else {
                    workbench.undo();
                }
                return;
            }
            if ((event.ctrlKey || event.metaKey) && key === "y") {
                event.preventDefault();
                workbench.redo();
                return;
            }
            if (key === "v") {
                event.preventDefault();
                workbench.setTool("select");
            } else if (key === "w") {
                event.preventDefault();
                workbench.setTool("translate");
            } else if (key === "e") {
                event.preventDefault();
                workbench.setTool("rotate");
            } else if (key === "r") {
                event.preventDefault();
                workbench.setTool("scale");
            } else if (key === "q") {
                event.preventDefault();
                workbench.toggleSpace();
            } else if (key === "s" && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                workbench.toggleSnap();
            } else if (key === "g") {
                event.preventDefault();
                workbench.toggleGrid();
            } else if (key === "f") {
                event.preventDefault();
                workbench.frameModel();
            } else if (key === "escape") {
                event.preventDefault();
                workbench.selectBone(null);
            } else if (key === "5") {
                event.preventDefault();
                workbench.toggleProjection();
            } else if (key === "1") {
                event.preventDefault();
                workbench.snapCamera(event.ctrlKey ? "+z" : "-z");
            } else if (key === "3") {
                event.preventDefault();
                workbench.snapCamera(event.ctrlKey ? "-x" : "+x");
            } else if (key === "7") {
                event.preventDefault();
                workbench.snapCamera(event.ctrlKey ? "-y" : "+y");
            } else if (key === "home") {
                event.preventDefault();
                workbench.snapCamera("home");
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    });
</script>

<div class={["workbench-shell", { "is-resizing": resizingSide !== null }]}>
    <TopBar />

    <main class="workbench-main">
        {#if workbench.leftPanelOpen}
            <div class="dock-left" style={`width: ${workbench.leftWidth}px`}>
                <OutlinerPanel />
            </div>
            <div
                class={["splitter", { "is-active": resizingSide === "left" }]}
                onpointerdown={(e) => startResize("left", e)}
                onpointermove={moveResize}
                onpointerup={endResize}
                onpointercancel={endResize}
                role="separator"
                aria-orientation="vertical"
            ></div>
        {/if}

        <div class="center-pane">
            <ToolRail />
            <ViewportCanvas />
        </div>

        {#if workbench.rightPanelOpen}
            <div
                class={["splitter", { "is-active": resizingSide === "right" }]}
                onpointerdown={(e) => startResize("right", e)}
                onpointermove={moveResize}
                onpointerup={endResize}
                onpointercancel={endResize}
                role="separator"
                aria-orientation="vertical"
            ></div>
            <div class="dock-right" style={`width: ${workbench.rightWidth}px`}>
                <InspectorPanel />
            </div>
        {/if}
    </main>

    <StatusBar />
    <CommandPalette />
    <ToastStack />
</div>

<style>
    .workbench-shell {
        width: 100vw;
        height: 100dvh;
        display: grid;
        grid-template-rows: 38px minmax(0, 1fr) 24px;
        background: var(--bg-void);
        overflow: hidden;
    }

    .workbench-shell.is-resizing {
        cursor: col-resize;
    }

    .workbench-main {
        display: flex;
        min-height: 0;
        min-width: 0;
        position: relative;
        overflow: hidden;
    }

    .dock-left,
    .dock-right {
        height: 100%;
        flex-shrink: 0;
        overflow: hidden;
    }

    .center-pane {
        flex: 1;
        min-width: 0;
        height: 100%;
        display: flex;
        overflow: hidden;
    }

    .splitter {
        width: 4px;
        flex-shrink: 0;
        background: var(--border);
        cursor: col-resize;
        position: relative;
        transition: background 0.12s ease;
    }

    .splitter:hover,
    .splitter.is-active {
        background: var(--accent);
    }

    @media (max-width: 860px) {
        .splitter {
            display: none;
        }
        .dock-left {
            position: absolute;
            top: 0;
            bottom: 0;
            left: 0;
            z-index: 30;
            width: min(260px, 82vw) !important;
            border-right: 1px solid var(--border-strong);
        }
        .dock-right {
            position: absolute;
            top: 0;
            bottom: 0;
            right: 0;
            z-index: 30;
            width: min(300px, 86vw) !important;
            border-left: 1px solid var(--border-strong);
        }
    }
</style>

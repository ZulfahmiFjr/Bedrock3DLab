<script lang="ts">
    import { onMount } from "svelte";
    import CommandPalette from "./components/CommandPalette.svelte";
    import InspectorPanel from "./components/InspectorPanel.svelte";
    import MobileBottomBar from "./components/MobileBottomBar.svelte";
    import OutlinerPanel from "./components/OutlinerPanel.svelte";
    import StatusBar from "./components/StatusBar.svelte";
    import TimelineDock from "./components/TimelineDock.svelte";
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
            workbench.rightWidth = Math.max(260, Math.min(560, window.innerWidth - event.clientX));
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
        // pas dibuka di hp, tutup kedua panel dulu biar viewport 3D langsung lega
        if (window.innerWidth <= 860) {
            workbench.leftPanelOpen = false;
            workbench.rightPanelOpen = false;
            workbench.mobileSheetExpanded = false;
        }

        const mobileMedia = window.matchMedia("(max-width: 860px)");
        const onMediaChange = (e: MediaQueryListEvent) => {
            if (e.matches && workbench.leftPanelOpen && workbench.rightPanelOpen) {
                workbench.leftPanelOpen = false;
                workbench.rightPanelOpen = false;
            }
        };
        mobileMedia.addEventListener("change", onMediaChange);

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
                    void workbench.redo();
                } else {
                    void workbench.undo();
                }
                return;
            }
            if ((event.ctrlKey || event.metaKey) && key === "y") {
                event.preventDefault();
                void workbench.redo();
                return;
            }
            if ((event.ctrlKey || event.metaKey) && key === "d") {
                event.preventDefault();
                void workbench.duplicateSelected();
                return;
            }
            if (event.shiftKey && key === "a") {
                event.preventDefault();
                void workbench.addCube();
                return;
            }
            if (event.shiftKey && key === "b") {
                event.preventDefault();
                void workbench.addBone();
                return;
            }
            if (event.shiftKey && key === "x") {
                event.preventDefault();
                void workbench.flipSelectedX();
                return;
            }
            if (key === "delete" || key === "backspace") {
                if (workbench.selection) {
                    event.preventDefault();
                    void workbench.deleteSelected();
                }
                return;
            }
            if (key === "c" && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                workbench.setPickMode("cube");
            } else if (key === "b" && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                workbench.setPickMode("bone");
            } else if (key === "v") {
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
            } else if (key === "p") {
                event.preventDefault();
                workbench.toggle3DPaintMode();
            } else if (key === "u") {
                event.preventDefault();
                workbench.toggleRightPanel("uv");
            } else if (key === "t") {
                event.preventDefault();
                workbench.toggleTimeline();
            } else if (key === " " && workbench.timelineOpen) {
                event.preventDefault();
                workbench.togglePlayAnimation();
            } else if (key === "k" && workbench.timelineOpen) {
                event.preventDefault();
                workbench.addKeyframeForSelectedBone("all");
            } else if (key === "arrowleft" && workbench.timelineOpen) {
                event.preventDefault();
                workbench.stepAnimFrame(-1);
            } else if (key === "arrowright" && workbench.timelineOpen) {
                event.preventDefault();
                workbench.stepAnimFrame(1);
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
                if (workbench.selection) {
                    workbench.selectTarget(null);
                } else {
                    workbench.closeMobileDrawers();
                }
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
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            mobileMedia.removeEventListener("change", onMediaChange);
        };
    });
</script>

<div class={["workbench-shell", { "is-resizing": resizingSide !== null }]}>
    <TopBar />

    <main class="workbench-main">
        {#if workbench.leftPanelOpen}
            <div
                class={["dock-left", { "is-expanded": workbench.mobileSheetExpanded }]}
                style={`width: ${workbench.leftWidth}px`}
            >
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
            <div class="viewport-column">
                <div class="viewport-slot">
                    <ViewportCanvas />
                </div>
                {#if workbench.timelineOpen}
                    <div class={["dock-timeline", { "is-expanded": workbench.mobileSheetExpanded }]}>
                        <TimelineDock />
                    </div>
                {/if}
            </div>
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
            <div
                class={["dock-right", { "is-expanded": workbench.mobileSheetExpanded }]}
                style={`width: ${workbench.rightWidth}px`}
            >
                <InspectorPanel />
            </div>
        {/if}
    </main>

    <div class="desktop-status-slot">
        <StatusBar />
    </div>
    <MobileBottomBar />

    <CommandPalette />
    <ToastStack />
</div>

<style>
    .workbench-shell {
        width: 100%;
        max-width: 100%;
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
        width: 100%;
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

    .viewport-column {
        flex: 1;
        min-width: 0;
        height: 100%;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .viewport-slot {
        flex: 1;
        min-height: 0;
        min-width: 0;
        display: flex;
        overflow: hidden;
    }

    .dock-timeline {
        height: 224px;
        flex-shrink: 0;
        border-top: 1px solid var(--border-strong);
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

    .desktop-status-slot {
        display: block;
        min-width: 0;
    }

    @media (max-width: 860px) {
        .workbench-shell {
            grid-template-rows: 38px minmax(0, 1fr) auto;
        }

        .desktop-status-slot,
        .splitter {
            display: none;
        }

        /* di hp panel jadi bottom sheet lebar penuh di bawah biar model di atas tetap keliatan dan ga pernah kepotong */
        .dock-left,
        .dock-right,
        .dock-timeline {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 0;
            top: auto;
            z-index: 30;
            width: 100% !important;
            max-width: 100%;
            height: min(44dvh, 360px);
            border-top: 1px solid var(--border-strong);
            box-shadow: 0 -10px 28px rgba(0, 0, 0, 0.48);
            transition: height 0.16s ease;
        }

        .dock-left.is-expanded,
        .dock-right.is-expanded,
        .dock-timeline.is-expanded {
            height: min(74dvh, 580px);
        }
    }
</style>

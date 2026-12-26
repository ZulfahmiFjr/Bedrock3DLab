import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
// import { DragControls } from "three/addons/controls/DragControls.js";

const workspaceNav = document.getElementById("workspaceNav");
const wsPanelTitle = document.getElementById("wsPanelTitle");
const wsPanelSubtitle = document.getElementById("wsPanelSubtitle");
const boneMenuContainer = document.getElementById("bone-menu-container");
const boneList = document.getElementById("bone-list");
const boneMenuToggle = document.getElementById("bone-menu-toggle");
const closeBonePanelBtn = document.getElementById("close-bone-panel");
const relayPanel = document.getElementById("relayPanel");
const relayUrlInput = document.getElementById("relayUrlInput");
const relayServerIdInput = document.getElementById("relayServerIdInput");
const relayPairCodeInput = document.getElementById("relayPairCodeInput");
const relayConnectBtn = document.getElementById("relayConnectBtn");
const relayDisconnectBtn = document.getElementById("relayDisconnectBtn");
const relayStatusText = document.getElementById("relayStatusText");
const relayPayloadInfo = document.getElementById("relayPayloadInfo");
const relayPayloadPlayer = document.getElementById("relayPayloadPlayer");
const relayPayloadSkinId = document.getElementById("relayPayloadSkinId");
const relayPayloadTextureSize = document.getElementById("relayPayloadTextureSize");
const relayPayloadGeometry = document.getElementById("relayPayloadGeometry");
const relayApplyBtn = document.getElementById("relayApplyBtn");
const relayRevertBtn = document.getElementById("relayRevertBtn");
const relayLiveSyncToggle = document.getElementById("relayLiveSyncToggle");
const relayPeersBadge = document.getElementById("relayPeersBadge");
const relayPlayersInfo = document.getElementById("relayPlayersInfo");
const relayPlayersCount = document.getElementById("relayPlayersCount");
const relayRefreshPlayersBtn = document.getElementById("relayRefreshPlayersBtn");
const relayPlayersList = document.getElementById("relayPlayersList");

const DEFAULT_PUBLIC_RELAY_URL = "wss://bedrock3dlab-relay.zulfahmifjr.workers.dev/ws";
const DEFAULT_LOCAL_RELAY_URL = "ws://127.0.0.1:8787/ws";

let bedrock3dRelaySocket = null;
let relayPluginOnline = false;
let relayClientId = null;
let relayPlayersSnapshot = [];
let selectedRelayPlayerKey = "";
let activeRelaySkinContext = null;
let relayLiveSyncEnabled = Boolean(relayLiveSyncToggle ? relayLiveSyncToggle.checked : true);
let relayTextureDirty = false;
let isApplyingRemoteSync = false;
let liveBoneSyncTimer = null;
let liveSkinApplyTimer = null;
let lastBoneSyncSentAt = 0;
let lastSkinApplySentAt = 0;
let liveSyncSeq = 0;
let lastTransformFingerprint = "";
const pendingBoneSyncNames = new Set();
let pendingFullSkinSync = false;
let boneMap = new Map();
const undoStack = [];
const redoStack = [];
let actionInProgress = null;

function main() {
    const canvas = document.querySelector("#c");
    const renderer = new THREE.WebGLRenderer({
        antialias: true,
        canvas,
        preserveDrawingBuffer: true,
        alpha: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.autoClear = false;
    renderer.setPixelRatio(window.devicePixelRatio);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x333333);

    const axesScene = new THREE.Scene();
    const axesCamera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    axesCamera.position.set(0, 0, 10);
    axesCamera.lookAt(0, 0, 0);
    const axesHelperObject = createCustomGizmo();
    axesScene.add(axesHelperObject);

    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 16, 40);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.update();

    const ambientLight = new THREE.AmbientLight(0xffffff, 2.0);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 2.5);
    directionalLight.position.set(10, 20, 15);
    scene.add(directionalLight);
    const gridHelper = new THREE.GridHelper(32, 32, 0x888888, 0x444444);
    scene.add(gridHelper);

    const largeGridHelper = new THREE.GridHelper(160, 10, 0x555555, 0x333333);
    scene.add(largeGridHelper);

    const modelContainer = new THREE.Group();
    modelContainer.scale.set(1, 1, 1);
    //modelContainer.rotation.z = Math.PI;
    scene.add(modelContainer);

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let draggableObjects = [];
    let selectionBoxHelper = null;
    let selectedBoneName = null;
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode("translate");
    transformControls.setSpace("local");
    transformControls.setTranslationSnap(1);
    transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
    transformControls.setScaleSnap(0.1);
    scene.add(transformControls);
    let currentTransformMode = "translate";
    let currentTransformSpace = "local";

    transformControls.addEventListener("dragging-changed", function (event) {
        controls.enabled = !event.value;
    });

    transformControls.addEventListener("objectChange", function () {
        if (!transformControls.object) return;
        if (currentTransformMode === "translate") {
            transformControls.object.position.x = Math.round(transformControls.object.position.x);
            transformControls.object.position.y = Math.round(transformControls.object.position.y);
            transformControls.object.position.z = Math.round(transformControls.object.position.z);
        }
        const obj = transformControls.object;
        const fp = `${obj.name}|${cleanNumber(obj.position.x)},${cleanNumber(obj.position.y)},${cleanNumber(obj.position.z)}|${cleanNumber(obj.quaternion.x)},${cleanNumber(obj.quaternion.y)},${cleanNumber(obj.quaternion.z)},${cleanNumber(obj.quaternion.w)}|${cleanNumber(obj.scale.x)},${cleanNumber(obj.scale.y)},${cleanNumber(obj.scale.z)}`;
        if (fp !== lastTransformFingerprint) {
            lastTransformFingerprint = fp;
            scheduleLiveSync({ changedBoneName: obj.name, immediate: false });
        }
    });

    transformControls.addEventListener("mouseDown", function () {
        const object = transformControls.object;
        if (object) {
            actionInProgress = {
                boneName: object.name,
                oldState: {
                    position: object.position.clone(),
                    quaternion: object.quaternion.clone(),
                    scale: object.scale.clone(),
                },
            };
        }
    });

    transformControls.addEventListener("mouseUp", function () {
        if (actionInProgress) {
            const object = boneMap.get(actionInProgress.boneName);
            if (object) {
                const oldState = actionInProgress.oldState;
                const changed =
                    !object.position.equals(oldState.position) ||
                    !object.quaternion.equals(oldState.quaternion) ||
                    !object.scale.equals(oldState.scale);
                if (changed) {
                    undoStack.push(actionInProgress);
                    redoStack.length = 0;
                    lastTransformFingerprint = "";
                    scheduleLiveSync({ changedBoneName: actionInProgress.boneName, immediate: true });
                }
            }
            actionInProgress = null;
        }
    });

    function setTransformMode(mode) {
        if (!["translate", "rotate", "scale"].includes(mode)) return;
        currentTransformMode = mode;
        transformControls.setMode(mode);
        console.log(`Transform mode: ${mode}`);
    }

    function toggleTransformSpace() {
        currentTransformSpace = currentTransformSpace === "local" ? "world" : "local";
        transformControls.setSpace(currentTransformSpace);
        console.log(`Transform space: ${currentTransformSpace}`);
    }

    function deselectBone() {
        transformControls.detach();
        selectedBoneName = null;
        if (selectionBoxHelper) {
            scene.remove(selectionBoxHelper);
            selectionBoxHelper.dispose();
            selectionBoxHelper = null;
        }
        document.querySelectorAll(".bone-item.active").forEach((item) => item.classList.remove("active"));
    }

    window.addEventListener("pointerdown", function (event) {
        if (transformControls.dragging === true) return;
        if (event.target !== renderer.domElement) return;
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(modelContainer.children, true);
        if (intersects.length > 0) {
            let object = intersects[0].object;
            let targetBone = null;
            while (object.parent) {
                if (draggableObjects.includes(object)) {
                    targetBone = object;
                    break;
                }
                object = object.parent;
            }
            if (targetBone) {
                // recenterPivot(targetBone);
                // transformControls.attach(targetBone);
                // if (selectionBoxHelper) scene.remove(selectionBoxHelper);
                // selectionBoxHelper = new THREE.BoxHelper(targetBone, 0xffff00);
                // scene.add(selectionBoxHelper);
                selectBoneByName(targetBone.name);
            }
        } else {
            if (transformControls.object) {
                deselectBone();
            }
        }
    });

    window.addEventListener("keydown", function (event) {
        const key = event.key.toLowerCase();
        // hindari shortcut aktif saat user sedang mengetik di input/select/button
        const tagName = event.target.tagName?.toLowerCase();
        const isTypingTarget =
            tagName === "input" ||
            tagName === "select" ||
            tagName === "textarea" ||
            event.target.isContentEditable;
        if (isTypingTarget) return;
        if (event.ctrlKey && key === "z") {
            event.preventDefault();
            const mutatedBone = undo();
            if (mutatedBone) {
                scheduleLiveSync({ changedBoneName: mutatedBone, immediate: true });
            }
            return;
        }
        if (event.ctrlKey && key === "y") {
            event.preventDefault();
            const mutatedBone = redo();
            if (mutatedBone) {
                scheduleLiveSync({ changedBoneName: mutatedBone, immediate: true });
            }
            return;
        }
        if (key === "w") {
            event.preventDefault();
            setTransformMode("translate");
            return;
        }
        if (key === "e") {
            event.preventDefault();
            setTransformMode("rotate");
            return;
        }
        if (key === "r") {
            event.preventDefault();
            setTransformMode("scale");
            return;
        }
        if (key === "q") {
            event.preventDefault();
            toggleTransformSpace();
            return;
        }
        if (key === "escape") {
            event.preventDefault();
            deselectBone();
            return;
        }
    });

    // let selectionBoxHelper = null;
    // let dragControls;
    // function initDragControls(draggableObjects) {
    //     if (dragControls) {
    //         dragControls.deactivate();
    //         dragControls.dispose();
    //     }
    //     dragControls = new DragControls(draggableObjects, camera, renderer.domElement);
    //     dragControls.addEventListener("dragstart", function (event) {
    //         controls.enabled = false;
    //         if (selectionBoxHelper) {
    //             scene.remove(selectionBoxHelper);
    //             selectionBoxHelper.dispose();
    //         }
    //         selectionBoxHelper = new THREE.BoxHelper(event.object, 0xffff00); // warna kuning
    //         scene.add(selectionBoxHelper);
    //     });
    //     dragControls.addEventListener("dragend", function (event) {
    //         controls.enabled = true;
    //         if (selectionBoxHelper) {
    //             scene.remove(selectionBoxHelper);
    //             selectionBoxHelper.dispose();
    //             selectionBoxHelper = null;
    //         }
    //     });

    //     dragControls.addEventListener("drag", function (event) {
    //         event.object.position.x = Math.round(event.object.position.x);
    //         event.object.position.y = Math.round(event.object.position.y);
    //         event.object.position.z = Math.round(event.object.position.z);
    //         if (selectionBoxHelper) {
    //             selectionBoxHelper.update();
    //         }
    //     });
    // }

    const jsonInput = document.getElementById("jsonFile");
    const textureInput = document.getElementById("textureFile");
    const loadBtn = document.getElementById("loadBtn");
    const exportJsonBtn = document.getElementById("exportJsonBtn");
    const jsonFileLabel = document.getElementById("jsonFile-label");
    const textureFileLabel = document.getElementById("textureFile-label");
    const controlsPanel = document.getElementById("controls-panel");
    const menuToggleBtn = document.getElementById("menu-toggle");
    const closeControlsBtn = document.getElementById("close-controls");
    const geometrySelectorGroup = document.getElementById("geometry-selector-group");
    const geometrySelector = document.getElementById("geometrySelector");

    let modelData = null;
    let textureDataURL = null;
    let loadedJsonFileName = "model.json";
    let activeGeometryIndex = null;
    let activeGeometryIdentifier = "geometry";

    const SAMPLE_MODELS = {
        boat: {
            json: "assets/boat.json",
            texture: "assets/boat.png",
            displayName: "Boat",
        },
        player: {
            json: "assets/player.json",
            texture: "assets/player.png",
            displayName: "Player",
        },
        sniffer: {
            json: "assets/sniffer.json",
            texture: "assets/sniffer.png",
            displayName: "Sniffer",
        },
    };
    const DEFAULT_PLAYER_GEOMETRY_URL = "assets/players.json";

    function getRequestedSampleModel() {
        const params = new URLSearchParams(window.location.search);
        const queryModel = params.get("model") || params.get("sample");
        if (queryModel) {
            return queryModel.toLowerCase();
        }
        const pathParts = window.location.pathname.split("/").filter(Boolean);
        const lastPath = pathParts[pathParts.length - 1]?.toLowerCase();
        if (SAMPLE_MODELS[lastPath]) {
            return lastPath;
        }
        return null;
    }

    async function autoLoadSampleModel(modelKey) {
        const sample = SAMPLE_MODELS[modelKey];
        if (!sample) return;
        try {
            jsonFileLabel.textContent = `${sample.displayName}.json`;
            textureFileLabel.textContent = `${sample.displayName}.png`;
            loadedJsonFileName = `${modelKey}.json`;
            activeGeometryIndex = null;
            activeGeometryIdentifier = "geometry";
            const jsonResponse = await fetch(sample.json);
            if (!jsonResponse.ok) {
                throw new Error(`Failed to load ${sample.json}: ${jsonResponse.status}`);
            }
            modelData = await jsonResponse.json();
            // TextureLoader bisa menerima URL string langsung, jadi gak perlu convert PNG ke dataURL
            textureDataURL = sample.texture;
            const geometries = modelData["minecraft:geometry"];
            if (!geometries || geometries.length === 0) {
                alert("Sample model tidak berisi data geometri yang valid.");
                return;
            }
            if (geometries.length === 1) {
                geometrySelectorGroup.classList.add("hidden");
                geometrySelector.innerHTML = "";
                await loadAndRender(geometries[0], textureDataURL, 0);
            } else {
                populateGeometrySelector(geometries);
                geometrySelectorGroup.classList.remove("hidden");
            }
            console.log(`Auto-loaded sample model: ${modelKey}`);
        } catch (error) {
            console.error("Gagal auto-load sample model:", error);
            alert(`Gagal memuat sample model: ${modelKey}`);
        }
    }

    function decodeBase64ToUint8Array(base64) {
        const cleanBase64 = String(base64 || "").trim();
        if (!cleanBase64) {
            throw new Error("skinData kosong.");
        }
        const binary = atob(cleanBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }

    function detectBedrockSkinSize(byteLength) {
        if (byteLength === 8192) {
            return {
                sourceWidth: 64,
                sourceHeight: 32,
                canvasWidth: 64,
                canvasHeight: 64,
            };
        }
        if (byteLength === 16384) {
            return {
                sourceWidth: 64,
                sourceHeight: 64,
                canvasWidth: 64,
                canvasHeight: 64,
            };
        }
        if (byteLength === 32768) {
            return {
                sourceWidth: 128,
                sourceHeight: 64,
                canvasWidth: 128,
                canvasHeight: 128,
            };
        }
        if (byteLength === 65536) {
            return {
                sourceWidth: 128,
                sourceHeight: 128,
                canvasWidth: 128,
                canvasHeight: 128,
            };
        }
        throw new Error(`Ukuran skinData tidak didukung: ${byteLength} bytes.`);
    }

    function skinDataBase64ToPngDataUrl(skinDataBase64) {
        const rgbaBytes = decodeBase64ToUint8Array(skinDataBase64);
        const skinSize = detectBedrockSkinSize(rgbaBytes.byteLength);
        console.log("[Bedrock3DLab Relay] Decoded skinData:", {
            byteLength: rgbaBytes.byteLength,
            sourceWidth: skinSize.sourceWidth,
            sourceHeight: skinSize.sourceHeight,
            canvasWidth: skinSize.canvasWidth,
            canvasHeight: skinSize.canvasHeight,
        });
        const canvas = document.createElement("canvas");
        canvas.width = skinSize.canvasWidth;
        canvas.height = skinSize.canvasHeight;
        const context = canvas.getContext("2d");
        if (!context) {
            throw new Error("Canvas 2D context tidak tersedia.");
        }
        const imageData = new ImageData(
            new Uint8ClampedArray(rgbaBytes),
            skinSize.sourceWidth,
            skinSize.sourceHeight
        );
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.putImageData(imageData, 0, 0);
        return {
            dataUrl: canvas.toDataURL("image/png"),
            width: skinSize.canvasWidth,
            height: skinSize.canvasHeight,
            sourceWidth: skinSize.sourceWidth,
            sourceHeight: skinSize.sourceHeight,
            byteLength: rgbaBytes.byteLength,
        };
    }

    function normalizeBedrockGeometryJson(parsed) {
        if (!parsed || typeof parsed !== "object") {
            return null;
        }
        if (Array.isArray(parsed["minecraft:geometry"]) && parsed["minecraft:geometry"].length > 0) {
            return parsed;
        }
        const converted = [];
        for (const [key, val] of Object.entries(parsed)) {
            if (key === "format_version" || key === "debug" || !val || typeof val !== "object") {
                continue;
            }
            if (!Array.isArray(val.bones) || val.bones.length === 0) {
                continue;
            }
            converted.push({
                description: {
                    identifier: String(key).split(":")[0],
                    texture_width: Number(val.texturewidth ?? val.texture_width ?? 64) || 64,
                    texture_height: Number(val.textureheight ?? val.texture_height ?? 64) || 64,
                    visible_bounds_width: Number(val.visible_bounds_width ?? 2) || 2,
                    visible_bounds_height: Number(val.visible_bounds_height ?? 2) || 2,
                    visible_bounds_offset: Array.isArray(val.visible_bounds_offset)
                        ? val.visible_bounds_offset
                        : [0, 1, 0],
                },
                bones: val.bones,
            });
        }
        if (converted.length > 0) {
            return {
                format_version: "1.12.0",
                "minecraft:geometry": converted,
            };
        }
        return null;
    }

    async function loadGeometryJsonForSkinResponse(data) {
        const geometryData = data.geometryData;
        if (typeof geometryData === "string" && geometryData.trim() !== "") {
            try {
                const parsed = JSON.parse(geometryData);
                const normalized = normalizeBedrockGeometryJson(parsed);
                if (normalized) {
                    return { geometryJson: normalized, usedFallback: false };
                }
            } catch (error) {
                console.warn("[Bedrock3DLab Relay] Invalid geometryData JSON, fallback ke model default:", error);
            }
        }
        // fallback ke model default kalo geometryData kosong atau isinya cuma "{}"
        const response = await fetch(DEFAULT_PLAYER_GEOMETRY_URL);
        if (!response.ok) {
            throw new Error(`Gagal load default player geometry: ${response.status}`);
        }
        return { geometryJson: await response.json(), usedFallback: true };
    }

    function getPreferredGeometryNameForSkinResponse(data) {
        const geometryName = String(data.geometryName || "").trim();
        const skinId = String(data.skinId || "").trim();
        if (geometryName) {
            return geometryName;
        }
        if (skinId.toLowerCase().includes("slim")) {
            return "geometry.humanoid.customSlim";
        }
        return "geometry.humanoid.custom";
    }

    function findGeometryIndexForSkinResponse(geometries, data) {
        if (!Array.isArray(geometries) || geometries.length === 0) {
            throw new Error("Geometry JSON tidak punya minecraft:geometry yang valid.");
        }
        const preferredGeometryName = getPreferredGeometryNameForSkinResponse(data);
        const exactMatchIndex = geometries.findIndex((geo) => {
            const identifier = geo.description?.identifier || "";
            const geometryName = geo.description?.geometry_name || "";
            return identifier === preferredGeometryName || geometryName === preferredGeometryName;
        });
        if (exactMatchIndex >= 0) {
            return exactMatchIndex;
        }
        const classicFallbackIndex = geometries.findIndex((geo) => {
            const identifier = geo.description?.identifier || "";
            const geometryName = geo.description?.geometry_name || "";
            return identifier === "geometry.humanoid.custom" || geometryName === "geometry.humanoid.custom";
        });
        if (classicFallbackIndex >= 0) {
            return classicFallbackIndex;
        }
        const firstNonCapeIndex = geometries.findIndex((geo) => {
            const identifier = geo.description?.identifier || "";
            const geometryName = geo.description?.geometry_name || "";
            return identifier !== "geometry.cape" && geometryName !== "geometry.cape";
        });
        return firstNonCapeIndex >= 0 ? firstNonCapeIndex : 0;
    }

    jsonInput.addEventListener("change", (event) => {
        const file = event.target.files[0];
        if (!file) return;
        jsonFileLabel.textContent = file.name;
        loadedJsonFileName = file.name;
        activeGeometryIndex = null;
        activeGeometryIdentifier = "geometry";
        geometrySelectorGroup.classList.add("hidden");
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target.result);
                modelData = normalizeBedrockGeometryJson(parsed) || parsed;
                console.log("File model.json berhasil diparsing.");
            } catch (err) {
                alert("Error: File JSON tidak valid.");
                modelData = null;
            }
            updateRelayActionButtons();
        };
        reader.readAsText(file);
    });

    textureInput.addEventListener("change", (event) => {
        const file = event.target.files[0];
        if (!file) return;
        textureFileLabel.textContent = file.name;
        const reader = new FileReader();
        reader.onload = async (e) => {
            textureDataURL = e.target.result;
            relayTextureDirty = true;
            if (modelData && activeGeometryIndex !== null && modelData["minecraft:geometry"]?.[activeGeometryIndex]) {
                const activeGeo = modelData["minecraft:geometry"][activeGeometryIndex];
                const savedBones = serializeAllBoneTransforms();
                await loadAndRender(activeGeo, textureDataURL, activeGeometryIndex, {
                    preserveCamera: true,
                    preservePanels: true,
                    preserveSelection: true,
                    preserveUndo: true,
                });
                if (savedBones.length > 0) {
                    applyBoneTransformsToScene(savedBones, false);
                }
                if (canLiveSyncToRelay()) {
                    scheduleLiveSync({ immediate: true, fullSync: true });
                }
            }
            updateRelayActionButtons();
        };
        reader.readAsDataURL(file);
    });

    loadBtn.addEventListener("click", async () => {
        if (!modelData || !textureDataURL) {
            alert("Harap pilih file model.json dan texture.png terlebih dahulu.");
            return;
        }
        const geometries = modelData["minecraft:geometry"];
        if (!geometries || geometries.length === 0) {
            alert("File JSON tidak berisi data geometri yang valid.");
            return;
        }
        if (geometries.length === 1) {
            geometrySelectorGroup.classList.add("hidden");
            geometrySelector.innerHTML = "";
            await loadAndRender(geometries[0], textureDataURL, 0, {
                preserveCamera: Boolean(activeRelaySkinContext),
                preservePanels: Boolean(activeRelaySkinContext),
            });
            relayTextureDirty = true;
            if (canLiveSyncToRelay()) {
                scheduleLiveSync({ immediate: true, fullSync: true });
            }
        } else {
            populateGeometrySelector(geometries);
            geometrySelectorGroup.classList.remove("hidden");
            // ga pake alert di sini, biar dropdown langsung keliatan
            console.log(`File ini berisi ${geometries.length} geometry. Silakan pilih dari dropdown.`);
        }
    });

    function populateGeometrySelector(geometries) {
        geometrySelector.innerHTML = "";
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = `-- Select Model (${geometries.length} found) --`;
        placeholder.disabled = true;
        placeholder.selected = true;
        geometrySelector.appendChild(placeholder);
        geometries.forEach((geo, index) => {
            const identifier =
                geo.description?.identifier ||
                geo.description?.geometry_name ||
                `No Name ${index + 1}`;
            const option = document.createElement("option");
            option.value = index;
            option.textContent = `${index + 1}. ${identifier}`;
            geometrySelector.appendChild(option);
        });
        geometrySelector.onchange = async (event) => {
            const selectedIndex = Number(event.target.value);
            if (!Number.isInteger(selectedIndex)) return;
            if (!geometries[selectedIndex]) return;
            const selectedGeo = geometries[selectedIndex];
            // pake textureDataURL, bukan textureUrl
            await loadAndRender(selectedGeo, textureDataURL, selectedIndex, {
                preserveCamera: Boolean(activeRelaySkinContext),
                preservePanels: Boolean(activeRelaySkinContext),
            });
            relayTextureDirty = true;
            if (canLiveSyncToRelay()) {
                scheduleLiveSync({ immediate: true, fullSync: true });
            }
        };
    }

    function populateBoneMenu(bonesData) {
        const boneTree = [];
        const map = new Map();
        bonesData.forEach((bone) => {
            map.set(bone.name, { ...bone, children: [] });
        });
        map.forEach((boneNode) => {
            if (boneNode.parent && map.has(boneNode.parent)) {
                map.get(boneNode.parent).children.push(boneNode);
            } else {
                boneTree.push(boneNode);
            }
        });
        boneList.innerHTML = "";
        createBoneElements(boneTree, boneList, 0);
    }

    function createBoneElements(bones, parentElement, level) {
        const basePadding = 12;
        const indentPerLevel = 15;
        bones.forEach((bone) => {
            const boneItem = document.createElement("div");
            boneItem.className = "bone-item";
            boneItem.textContent = bone.name;
            boneItem.style.paddingLeft = basePadding + level * indentPerLevel + "px";
            boneItem.addEventListener("click", () => {
                selectBoneByName(bone.name);
            });
            parentElement.appendChild(boneItem);
            if (bone.children.length > 0) {
                createBoneElements(bone.children, parentElement, level + 1);
            }
        });
    }

    function selectBoneByName(boneName) {
        const targetBone = boneMap.get(boneName);
        if (!targetBone) return;
        // jangan recenter pivot saat select, bone pivot sudah berasal dari data JSON, jadi select tidak boleh mengubah struktur model.
        selectedBoneName = boneName;
        transformControls.attach(targetBone);
        if (selectionBoxHelper) {
            scene.remove(selectionBoxHelper);
            selectionBoxHelper.dispose();
            selectionBoxHelper = null;
        }
        selectionBoxHelper = new THREE.BoxHelper(targetBone, 0xffff00);
        scene.add(selectionBoxHelper);
        document.querySelectorAll(".bone-item").forEach((item) => {
            item.classList.toggle("active", item.textContent === boneName);
        });
    }

    // geometrySelector.addEventListener("change", (event) => {
    //     const selectedIndex = event.target.value;
    //     if (selectedIndex !== "") {
    //         const selectedGeo = modelData["minecraft:geometry"][selectedIndex];
    //         loadAndRender(selectedGeo);
    //     }
    // });

    // async function loadAndRender(geo, textureUrl) {
    //     if (!geo || !textureUrl) return;
    //     const bones = await loadModelAndTexture(modelContainer, geo, textureUrl, camera, controls);
    //     initDragControls(bones);
    //     controlsPanel.classList.add("hidden");
    //     menuToggleBtn.classList.remove("hidden");
    // }

    async function loadAndRender(geo, textureUrl, geometryIndex = null, options = {}) {
        if (!geo || !textureUrl) return;
        const prevSelectedBone = options.preserveSelection ? selectedBoneName : null;
        activeGeometryIndex = geometryIndex;
        activeGeometryIdentifier =
            geo.description?.identifier ||
            geo.description?.geometry_name ||
            `geometry_${geometryIndex ?? 0}`;
        deselectBone();
        const bones = await loadModelAndTexture(modelContainer, geo, textureUrl, camera, controls, options);
        draggableObjects = Array.isArray(bones) ? bones : [];
        if (geo.bones && geo.bones.length > 0) {
            populateBoneMenu(geo.bones);
            if (!options.preservePanels || boneMenuContainer.classList.contains("hidden")) {
                boneMenuToggle.classList.remove("hidden");
            }
        }
        if (!options.preservePanels && !controlsPanel.classList.contains("hidden")) {
            controlsPanel.classList.add("hidden");
            menuToggleBtn.classList.remove("hidden");
        }
        if (prevSelectedBone && boneMap.has(prevSelectedBone)) {
            selectBoneByName(prevSelectedBone);
        }
    }

    menuToggleBtn.addEventListener("click", () => {
        controlsPanel.classList.remove("hidden");
        menuToggleBtn.classList.add("hidden");
    });

    closeControlsBtn.addEventListener("click", () => {
        controlsPanel.classList.add("hidden");
        menuToggleBtn.classList.remove("hidden");
    });

    boneMenuToggle.addEventListener("click", () => {
        boneMenuContainer.classList.remove("hidden");
        boneMenuToggle.classList.add("hidden");
    });

    closeBonePanelBtn.addEventListener("click", () => {
        boneMenuContainer.classList.add("hidden");
        boneMenuToggle.classList.remove("hidden");
    });

    // loadModelAndTexture(modelContainer);

    function cleanNumber(value, precision = 4) {
        const factor = Math.pow(10, precision);
        const rounded = Math.round(value * factor) / factor;
        return Object.is(rounded, -0) ? 0 : rounded;
    }

    function normalizeDegrees(degrees) {
        let normalized = ((degrees + 180) % 360 + 360) % 360 - 180;
        return cleanNumber(normalized);
    }

    function deepClone(value) {
        if (typeof structuredClone === "function") {
            return structuredClone(value);
        }
        return JSON.parse(JSON.stringify(value));
    }

    function makeSafeFileName(value) {
        return String(value || "geometry")
            .replace(/\.json$/i, "")
            .replace(/[^\w.-]+/g, "_");
    }

    function downloadJsonFile(data, fileName) {
        const jsonString = JSON.stringify(data, null, 4);
        const blob = new Blob([jsonString], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
    }

    function buildEditedGeometryData() {
        if (!modelData) {
            return { error: "Belum ada file JSON yang diload." };
        }
        if (activeGeometryIndex === null) {
            return { error: "Belum ada geometry aktif. Load atau pilih model dulu." };
        }
        const geometries = modelData["minecraft:geometry"];
        if (!geometries || !geometries[activeGeometryIndex]) {
            return { error: "Geometry aktif tidak ditemukan." };
        }
        const exportedData = deepClone(modelData);
        const exportedGeo = exportedData["minecraft:geometry"][activeGeometryIndex];
        if (!exportedGeo.bones || exportedGeo.bones.length === 0) {
            return { error: "Geometry aktif tidak punya bones." };
        }
        const bonesByName = new Map();
        const originalPivotByName = new Map();
        const exportedPivotCache = new Map();
        let hasUnsupportedScale = false;
        exportedGeo.bones.forEach((bone) => {
            bonesByName.set(bone.name, bone);
            originalPivotByName.set(bone.name, [...(bone.pivot || [0, 0, 0])]);
        });

        function hasDelta(delta) {
            return delta.some((value) => Math.abs(value) > 0.0001);
        }

        function shiftVector3Array(vector, delta) {
            if (!Array.isArray(vector) || vector.length < 3) return;
            vector[0] = cleanNumber(vector[0] + delta[0]);
            vector[1] = cleanNumber(vector[1] + delta[1]);
            vector[2] = cleanNumber(vector[2] + delta[2]);
        }

        function shiftLocators(locators, delta) {
            if (!locators || typeof locators !== "object") return;
            Object.values(locators).forEach((locator) => {
                if (Array.isArray(locator)) {
                    shiftVector3Array(locator, delta);
                    return;
                }
                if (locator && typeof locator === "object") {
                    if (Array.isArray(locator.offset)) {
                        shiftVector3Array(locator.offset, delta);
                    }
                    if (Array.isArray(locator.pivot)) {
                        shiftVector3Array(locator.pivot, delta);
                    }
                }
            });
        }

        function shiftBoneGeometryData(bone, delta) {
            if (!hasDelta(delta)) return;
            if (bone.cubes) {
                bone.cubes.forEach((cube) => {
                    if (Array.isArray(cube.origin)) {
                        shiftVector3Array(cube.origin, delta);
                    }
                    // untuk cube yg punya percube rotation
                    if (Array.isArray(cube.pivot)) {
                        shiftVector3Array(cube.pivot, delta);
                    }
                });
            }
            shiftLocators(bone.locators, delta);
        }

        function getExportedPivot(bone) {
            if (exportedPivotCache.has(bone.name)) {
                return exportedPivotCache.get(bone.name);
            }
            const object = boneMap.get(bone.name);
            if (!object) {
                const fallbackPivot = [...(bone.pivot || [0, 0, 0])];
                exportedPivotCache.set(bone.name, fallbackPivot);
                return fallbackPivot;
            }
            let pivot;
            if (bone.parent && bonesByName.has(bone.parent)) {
                const parentBone = bonesByName.get(bone.parent);
                const parentPivot = getExportedPivot(parentBone);
                // kebalikan dari rumus import parent-child:
                // object.position = parentPivot - childPivot untuk X,
                // object.position = childPivot - parentPivot untuk Y/Z
                pivot = [
                    parentPivot[0] - object.position.x,
                    object.position.y + parentPivot[1],
                    object.position.z + parentPivot[2],
                ];
            } else {
                // kebalikan dari rumus root bone saat import:
                // Three.js X adalah hasil flip dari Bedrock X
                pivot = [
                    -object.position.x,
                    object.position.y,
                    object.position.z,
                ];
            }
            pivot = pivot.map((value) => cleanNumber(value));
            exportedPivotCache.set(bone.name, pivot);
            return pivot;
        }

        exportedGeo.bones.forEach((bone) => {
            const object = boneMap.get(bone.name);
            if (!object) return;
            const originalPivot = originalPivotByName.get(bone.name) || [0, 0, 0];
            const exportedPivot = getExportedPivot(bone);
            const pivotDelta = [
                cleanNumber(exportedPivot[0] - originalPivot[0]),
                cleanNumber(exportedPivot[1] - originalPivot[1]),
                cleanNumber(exportedPivot[2] - originalPivot[2]),
            ];
            // pivot diganti
            bone.pivot = exportedPivot;
            // origin cube, cube pivot, dan locator juga harus ikut geser
            // kalo ga, hasil reload bakal beda dari tampilan editor
            shiftBoneGeometryData(bone, pivotDelta);
            // kebalikan dari rumus import rotation:
            // Three.js = [-bedrockX, -bedrockY, bedrockZ]
            const rotation = [
                normalizeDegrees(-THREE.MathUtils.radToDeg(object.rotation.x)),
                normalizeDegrees(-THREE.MathUtils.radToDeg(object.rotation.y)),
                normalizeDegrees(THREE.MathUtils.radToDeg(object.rotation.z)),
            ];
            const hasRotation = rotation.some((value) => Math.abs(value) > 0.0001);
            if (hasRotation) {
                bone.rotation = rotation;
            } else {
                delete bone.rotation;
            }
            const scaleChanged =
                Math.abs(object.scale.x - 1) > 0.0001 ||
                Math.abs(object.scale.y - 1) > 0.0001 ||
                Math.abs(object.scale.z - 1) > 0.0001;
            if (scaleChanged) {
                hasUnsupportedScale = true;
            }
        });
        return {
            exportedData,
            activeGeometryIdentifier,
            hasUnsupportedScale,
        };
    }

    function exportEditedJson() {
        const built = buildEditedGeometryData();
        if (built.error) {
            alert(built.error);
            return;
        }
        const baseName = makeSafeFileName(loadedJsonFileName);
        const geoName = makeSafeFileName(built.activeGeometryIdentifier);
        const fileName = `${baseName}_${geoName}_edited.json`;
        downloadJsonFile(built.exportedData, fileName);
        if (built.hasUnsupportedScale) {
            alert(
                "Export selesai, tapi ada bone yang memakai scale. Scale belum diexport ke format Bedrock geometry. Untuk scale, nanti perlu fitur bake scale into cubes."
            );
        }
    }

    function takeScreenshot() {
        const originalBackground = scene.background ? scene.background.clone() : null;
        const originalClearColor = renderer.getClearColor(new THREE.Color()).clone();
        const originalClearAlpha = renderer.getClearAlpha();
        const gridVisible = gridHelper.visible;
        const largeGridVisible = largeGridHelper.visible;
        const transformControlsVisible = transformControls.visible;
        const selectionBoxVisible = selectionBoxHelper ? selectionBoxHelper.visible : null;
        try {
            // sembunyiin semua helper/editor object.
            gridHelper.visible = false;
            largeGridHelper.visible = false;
            transformControls.visible = false;
            if (selectionBoxHelper) {
                selectionBoxHelper.visible = false;
            }
            // background transparan untuk screenshot.
            scene.background = null;
            renderer.setClearColor(0x000000, 0);
            renderer.setClearAlpha(0);
            // paksa viewport full canvas, bukan viewport kecil gizmo.
            const canvasSize = renderer.getSize(new THREE.Vector2());
            renderer.setViewport(0, 0, canvasSize.x, canvasSize.y);
            renderer.setScissorTest(false);
            // bersihin canvas lama supaya grid/gizmo dari frame sebelumnya tidak ikut.
            renderer.clear(true, true, true);
            // render hanya scene utama dari angle kamera saat ini
            renderer.render(scene, camera);
            const context = renderer.getContext();
            const width = context.drawingBufferWidth;
            const height = context.drawingBufferHeight;
            const pixels = new Uint8Array(width * height * 4);
            context.readPixels(
                0,
                0,
                width,
                height,
                context.RGBA,
                context.UNSIGNED_BYTE,
                pixels
            );
            let top = height;
            let left = width;
            let right = -1;
            let bottom = -1;
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const alpha = pixels[(y * width + x) * 4 + 3];
                    if (alpha > 0) {
                        top = Math.min(top, y);
                        left = Math.min(left, x);
                        right = Math.max(right, x);
                        bottom = Math.max(bottom, y);
                    }
                }
            }
            const cropWidth = right - left + 1;
            const cropHeight = bottom - top + 1;
            if (cropWidth <= 0 || cropHeight <= 0) {
                alert("Model tidak terlihat untuk discreenshot.");
                return;
            }
            const imageData = new ImageData(
                new Uint8ClampedArray(pixels),
                width,
                height
            );
            const tempCanvas = document.createElement("canvas");
            tempCanvas.width = width;
            tempCanvas.height = height;
            tempCanvas.getContext("2d").putImageData(imageData, 0, 0);
            const cropCanvas = document.createElement("canvas");
            cropCanvas.width = cropWidth;
            cropCanvas.height = cropHeight;
            const cropCtx = cropCanvas.getContext("2d");
            // flip vertikal karena readPixels membaca dari bawah ke atas
            cropCtx.translate(0, cropHeight);
            cropCtx.scale(1, -1);
            cropCtx.drawImage(
                tempCanvas,
                left,
                top,
                cropWidth,
                cropHeight,
                0,
                0,
                cropWidth,
                cropHeight
            );
            const dataURL = cropCanvas.toDataURL("image/png");
            const link = document.createElement("a");
            link.download = "model_screenshot.png";
            link.href = dataURL;
            link.click();
        } finally {
            // restore semua state supaya tampilan editor normal lagi
            gridHelper.visible = gridVisible;
            largeGridHelper.visible = largeGridVisible;
            transformControls.visible = transformControlsVisible;
            if (selectionBoxHelper && selectionBoxVisible !== null) {
                selectionBoxHelper.visible = selectionBoxVisible;
            }
            scene.background = originalBackground;
            renderer.setClearColor(originalClearColor, originalClearAlpha);
            renderer.setClearAlpha(originalClearAlpha);
        }
    }

    exportJsonBtn.addEventListener("click", exportEditedJson);
    const screenshotBtn = document.getElementById("screenshotBtn");
    screenshotBtn.addEventListener("click", takeScreenshot);
    relayConnectBtn?.addEventListener("click", connectBedrock3DRelay);
    relayDisconnectBtn?.addEventListener("click", disconnectBedrock3DRelay);
    relayRefreshPlayersBtn?.addEventListener("click", requestRelayPlayers);
    relayApplyBtn?.addEventListener("click", () => {
        applyEditedSkinToRelay({ live: false, includeSkinData: true, fullSync: true });
    });
    relayRevertBtn?.addEventListener("click", revertRelayPlayerSkin);
    relayLiveSyncToggle?.addEventListener("change", () => {
        relayLiveSyncEnabled = Boolean(relayLiveSyncToggle.checked);
        if (relayLiveSyncEnabled) {
            setRelayStatus("live sync on");
        } else {
            if (liveBoneSyncTimer) {
                clearTimeout(liveBoneSyncTimer);
                liveBoneSyncTimer = null;
            }
            if (liveSkinApplyTimer) {
                clearTimeout(liveSkinApplyTimer);
                liveSkinApplyTimer = null;
            }
            setRelayStatus("live sync paused");
        }
    });
    const WORKSPACE_META = {
        model: ["Model 3D", "Muat file lokal .json & .png"],
        relay: ["Live Skin Relay", "Edit skin player online 2 arah"],
    };

    function setWorkspace(wsName) {
        // ganti tab workspace antara model 3D sama live relay biar navigasi tetep rapi
        const target = WORKSPACE_META[wsName] ? wsName : "model";
        workspaceNav?.querySelectorAll(".ws-tab").forEach((el) => {
            el.classList.toggle("is-active", el.dataset.ws === target);
        });
        document.querySelectorAll(".ws-pane").forEach((el) => {
            el.classList.toggle("is-active", el.dataset.ws === target);
        });
        if (wsPanelTitle) wsPanelTitle.textContent = WORKSPACE_META[target][0];
        if (wsPanelSubtitle) wsPanelSubtitle.textContent = WORKSPACE_META[target][1];
        if (controlsPanel?.classList.contains("hidden")) {
            controlsPanel.classList.remove("hidden");
            menuToggleBtn?.classList.add("hidden");
        }
    }

    workspaceNav?.addEventListener("click", (ev) => {
        const btn = ev.target.closest(".ws-tab");
        if (btn?.dataset.ws) {
            setWorkspace(btn.dataset.ws);
        }
    });

    const requestedSampleModel = getRequestedSampleModel();
    if (requestedSampleModel) {
        autoLoadSampleModel(requestedSampleModel);
    }
    applyRelayParamsFromUrl();

    function animate() {
        requestAnimationFrame(animate);

        if (resizeRendererToDisplaySize(renderer)) {
            const canvas = renderer.domElement;
            camera.aspect = canvas.clientWidth / canvas.clientHeight;
            camera.updateProjectionMatrix();
        }
        if (selectionBoxHelper) {
            selectionBoxHelper.update();
        }

        controls.update();
        renderer.clear();
        const size = renderer.getSize(new THREE.Vector2());
        renderer.setViewport(0, 0, size.x, size.y);
        renderer.render(scene, camera);
        const gizmoSize = 110;
        const padding = 10;
        renderer.clearDepth();
        axesCamera.position.copy(camera.position);
        axesCamera.position.sub(controls.target);
        axesCamera.position.setLength(10);
        axesCamera.lookAt(0, 0, 0);
        renderer.setViewport(
        size.x - gizmoSize - padding, // kanan
        padding, // bawah
        gizmoSize,
        gizmoSize);
        renderer.render(axesScene, axesCamera);
        renderer.setViewport(0, 0, size.x, size.y);
    }

    function setRelayStatus(message) {
        if (relayStatusText) {
            relayStatusText.textContent = `Relay: ${message}`;
        }
    }

    function setRelayPeersCount(count) {
        if (!relayPeersBadge) return;
        const total = Number.isFinite(Number(count)) && Number(count) > 0 ? Math.round(Number(count)) : 1;
        relayPeersBadge.textContent = total === 1 ? "1 device" : `${total} devices`;
    }

    function setRelayPayloadInfo({
        playerName,
        skinId,
        textureSize,
        geometryLabel,
    }) {
        if (!relayPayloadInfo) return;
        if (relayPayloadPlayer) {
            relayPayloadPlayer.textContent = playerName || "-";
            relayPayloadPlayer.title = playerName || "-";
        }
        if (relayPayloadSkinId) {
            relayPayloadSkinId.textContent = skinId || "-";
            relayPayloadSkinId.title = skinId || "-";
        }
        if (relayPayloadTextureSize) {
            relayPayloadTextureSize.textContent = textureSize || "-";
            relayPayloadTextureSize.title = textureSize || "-";
        }
        if (relayPayloadGeometry) {
            relayPayloadGeometry.textContent = geometryLabel || "-";
            relayPayloadGeometry.title = geometryLabel || "-";
        }
        relayPayloadInfo.classList.remove("is-hidden");
    }

    function clearRelayPayloadInfo() {
        activeRelaySkinContext = null;
        if (!relayPayloadInfo) return;
        if (relayPayloadPlayer) relayPayloadPlayer.textContent = "-";
        if (relayPayloadSkinId) relayPayloadSkinId.textContent = "-";
        if (relayPayloadTextureSize) relayPayloadTextureSize.textContent = "-";
        if (relayPayloadGeometry) relayPayloadGeometry.textContent = "-";
        relayPayloadInfo.classList.add("is-hidden");
        updateRelayActionButtons();
    }

    function clearRelayPlayersInfo() {
        relayPlayersSnapshot = [];
        selectedRelayPlayerKey = "";
        if (relayPlayersInfo) {
            relayPlayersInfo.classList.add("is-hidden");
        }
        if (relayPlayersCount) {
            relayPlayersCount.textContent = "0";
        }
        if (relayPlayersList) {
            relayPlayersList.textContent = "";
        }
        updateRelayActionButtons();
    }

    function getDefaultRelayUrl() {
        const host = window.location.hostname;
        if (host === "localhost" || host === "127.0.0.1") {
            return DEFAULT_LOCAL_RELAY_URL;
        }
        return DEFAULT_PUBLIC_RELAY_URL;
    }

    function applyRelayParamsFromUrl() {
        if (relayUrlInput && !relayUrlInput.value.trim()) {
            relayUrlInput.value = getDefaultRelayUrl();
        }
        const params = new URLSearchParams(window.location.search);
        const serverParam = (params.get("server") || params.get("serverId") || "").trim();
        const codeParam = (params.get("code") || params.get("pairCode") || "").trim();
        const relayParam = (params.get("relay") || params.get("relayUrl") || "").trim();
        if (relayParam && relayUrlInput) {
            relayUrlInput.value = relayParam;
        }
        if (serverParam && relayServerIdInput) {
            relayServerIdInput.value = serverParam;
        }
        if (codeParam && relayPairCodeInput) {
            relayPairCodeInput.value = codeParam;
        }
        if (serverParam || codeParam) {
            setWorkspace("relay");
            if (relayPanel) {
                relayPanel.open = true;
            }
        }
        if (serverParam && codeParam) {
            connectBedrock3DRelay();
        }
    }

    function stripRelayPairCodeFromUrl() {
        try {
            const current = new URL(window.location.href);
            if (!current.searchParams.has("code") && !current.searchParams.has("pairCode")) {
                return;
            }
            current.searchParams.delete("code");
            current.searchParams.delete("pairCode");
            window.history.replaceState({}, "", current.toString());
        } catch {}
    }

    function generateRelayRequestId() {
        if (typeof crypto?.randomUUID === "function") {
            return `req_${crypto.randomUUID()}`;
        }
        return `req_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
    }

    function sendRelayMessage(type, data = {}) {
        if (!bedrock3dRelaySocket || bedrock3dRelaySocket.readyState !== WebSocket.OPEN) {
            setRelayStatus("not connected");
            return false;
        }
        const payload = {
            type,
            requestId: generateRelayRequestId(),
            data,
        };
        bedrock3dRelaySocket.send(JSON.stringify(payload));
        return true;
    }

    function updateRelayActionButtons() {
        const socketOpen = Boolean(bedrock3dRelaySocket && bedrock3dRelaySocket.readyState === WebSocket.OPEN);
        const canControl = socketOpen && relayPluginOnline;
        if (relayRefreshPlayersBtn) {
            relayRefreshPlayersBtn.disabled = !canControl;
        }
        const hasTarget = Boolean(
            activeRelaySkinContext && (activeRelaySkinContext.playerUuid || activeRelaySkinContext.playerName)
        );
        if (relayApplyBtn) {
            relayApplyBtn.disabled = !(canControl && hasTarget && modelData && textureDataURL);
        }
        if (relayRevertBtn) {
            relayRevertBtn.disabled = !(canControl && hasTarget);
        }
    }

    function getRelayPlayerKey(player) {
        if (!player) return "";
        if (player.uuid) return `uuid:${player.uuid}`;
        return `name:${String(player.name || "").toLowerCase()}`;
    }

    function requestRelayPlayers() {
        if (!relayPluginOnline) {
            setRelayStatus("plugin offline");
            return;
        }
        if (sendRelayMessage("server.players.request", {})) {
            setRelayStatus("loading players...");
        }
    }

    function requestPlayerSkin(player) {
        if (!player || !player.online) return;
        selectedRelayPlayerKey = getRelayPlayerKey(player);
        setRelayPlayersInfo(relayPlayersSnapshot);
        const ok = sendRelayMessage("player.skin.request", {
            playerName: player.name || "",
            playerUuid: player.uuid || "",
        });
        if (ok) {
            setRelayStatus(`loading skin: ${player.name || player.uuid}...`);
        }
    }

    function uint8ArrayToBase64(bytes) {
        let binary = "";
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            const slice = bytes.subarray(i, i + chunkSize);
            binary += String.fromCharCode(...slice);
        }
        return btoa(binary);
    }

    async function textureDataUrlToRawSkinBase64(dataUrl) {
        if (activeRelaySkinContext && dataUrl === activeRelaySkinContext.decodedDataUrl && activeRelaySkinContext.skinData) {
            return activeRelaySkinContext.skinData;
        }
        const img = await new Promise((resolve, reject) => {
            const image = new Image();
            image.crossOrigin = "anonymous";
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("Gagal membaca texture PNG untuk skin."));
            image.src = dataUrl;
        });
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const context = canvas.getContext("2d");
        if (!context) {
            throw new Error("Canvas 2D context tidak tersedia.");
        }
        context.drawImage(img, 0, 0);
        const rgba = context.getImageData(0, 0, img.width, img.height).data;
        const validByteLengths = new Set([8192, 16384, 32768, 65536]);
        if (!validByteLengths.has(rgba.byteLength)) {
            throw new Error(`Ukuran tekstur (${img.width}x${img.height}) bukan ukuran skin Bedrock standar (64x32, 64x64, 128x64, atau 128x128).`);
        }
        return uint8ArrayToBase64(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength));
    }

    function getActiveTargetGeometryName() {
        return (
            activeGeometryIdentifier ||
            activeRelaySkinContext?.geometryName ||
            "geometry.humanoid.custom"
        );
    }

    function canLiveSyncToRelay() {
        return Boolean(
            relayLiveSyncEnabled &&
                !isApplyingRemoteSync &&
                bedrock3dRelaySocket &&
                bedrock3dRelaySocket.readyState === WebSocket.OPEN &&
                relayPluginOnline &&
                activeRelaySkinContext &&
                (activeRelaySkinContext.playerUuid || activeRelaySkinContext.playerName) &&
                modelData &&
                textureDataURL &&
                activeGeometryIndex !== null
        );
    }

    function serializeBoneTransform(boneName) {
        const obj = boneMap.get(boneName);
        if (!obj) return null;
        return {
            name: boneName,
            position: [
                cleanNumber(obj.position.x, 4),
                cleanNumber(obj.position.y, 4),
                cleanNumber(obj.position.z, 4),
            ],
            quaternion: [
                cleanNumber(obj.quaternion.x, 5),
                cleanNumber(obj.quaternion.y, 5),
                cleanNumber(obj.quaternion.z, 5),
                cleanNumber(obj.quaternion.w, 5),
            ],
            scale: [
                cleanNumber(obj.scale.x, 4),
                cleanNumber(obj.scale.y, 4),
                cleanNumber(obj.scale.z, 4),
            ],
        };
    }

    function serializeAllBoneTransforms() {
        const result = [];
        for (const boneName of boneMap.keys()) {
            const serialized = serializeBoneTransform(boneName);
            if (serialized) {
                result.push(serialized);
            }
        }
        return result;
    }

    function applyBoneTransformsToScene(bones, skipDraggingBone = true) {
        if (!Array.isArray(bones)) return;
        for (const entry of bones) {
            if (!entry || typeof entry.name !== "string") continue;
            if (skipDraggingBone && transformControls.dragging && transformControls.object?.name === entry.name) {
                continue;
            }
            const obj = boneMap.get(entry.name);
            if (!obj) continue;
            if (Array.isArray(entry.position) && entry.position.length >= 3) {
                obj.position.set(
                    Number.isFinite(Number(entry.position[0])) ? Number(entry.position[0]) : obj.position.x,
                    Number.isFinite(Number(entry.position[1])) ? Number(entry.position[1]) : obj.position.y,
                    Number.isFinite(Number(entry.position[2])) ? Number(entry.position[2]) : obj.position.z
                );
            }
            if (Array.isArray(entry.quaternion) && entry.quaternion.length >= 4) {
                obj.quaternion.set(
                    Number.isFinite(Number(entry.quaternion[0])) ? Number(entry.quaternion[0]) : obj.quaternion.x,
                    Number.isFinite(Number(entry.quaternion[1])) ? Number(entry.quaternion[1]) : obj.quaternion.y,
                    Number.isFinite(Number(entry.quaternion[2])) ? Number(entry.quaternion[2]) : obj.quaternion.z,
                    Number.isFinite(Number(entry.quaternion[3])) ? Number(entry.quaternion[3]) : obj.quaternion.w
                );
            }
            if (Array.isArray(entry.scale) && entry.scale.length >= 3) {
                obj.scale.set(
                    Number.isFinite(Number(entry.scale[0])) ? Number(entry.scale[0]) : obj.scale.x,
                    Number.isFinite(Number(entry.scale[1])) ? Number(entry.scale[1]) : obj.scale.y,
                    Number.isFinite(Number(entry.scale[2])) ? Number(entry.scale[2]) : obj.scale.z
                );
            }
        }
        if (selectionBoxHelper) {
            selectionBoxHelper.update();
        }
    }

    function applyRemoteBoneTransforms(bones) {
        isApplyingRemoteSync = true;
        try {
            applyBoneTransformsToScene(bones, true);
        } finally {
            isApplyingRemoteSync = false;
        }
    }

    function flushLiveBoneSync() {
        if (liveBoneSyncTimer) {
            clearTimeout(liveBoneSyncTimer);
            liveBoneSyncTimer = null;
        }
        if (!canLiveSyncToRelay()) {
            pendingBoneSyncNames.clear();
            return;
        }
        const names = pendingBoneSyncNames.size > 0 ? [...pendingBoneSyncNames] : [...boneMap.keys()];
        pendingBoneSyncNames.clear();
        const bones = names.map((name) => serializeBoneTransform(name)).filter(Boolean);
        if (bones.length === 0) return;
        lastBoneSyncSentAt = Date.now();
        sendRelayMessage("editor.live.bones", {
            playerName: activeRelaySkinContext.playerName || "",
            playerUuid: activeRelaySkinContext.playerUuid || "",
            geometryName: getActiveTargetGeometryName(),
            bones,
        });
    }

    function flushLiveSkinApply() {
        if (liveSkinApplyTimer) {
            clearTimeout(liveSkinApplyTimer);
            liveSkinApplyTimer = null;
        }
        if (!canLiveSyncToRelay()) {
            pendingFullSkinSync = false;
            return;
        }
        lastSkinApplySentAt = Date.now();
        const wantFullSync = Boolean(relayTextureDirty || pendingFullSkinSync);
        pendingFullSkinSync = false;
        applyEditedSkinToRelay({
            live: true,
            includeSkinData: wantFullSync,
            fullSync: wantFullSync,
        });
    }

    function scheduleLiveSync({ changedBoneName = null, immediate = false, fullSync = false } = {}) {
        if (!canLiveSyncToRelay()) return;
        if (changedBoneName) {
            pendingBoneSyncNames.add(changedBoneName);
        } else {
            for (const name of boneMap.keys()) {
                pendingBoneSyncNames.add(name);
            }
        }
        if (fullSync) {
            pendingFullSkinSync = true;
        }
        if (immediate) {
            flushLiveBoneSync();
        } else if (!liveBoneSyncTimer) {
            const waitBonesMs = Math.max(0, 50 - (Date.now() - lastBoneSyncSentAt));
            liveBoneSyncTimer = setTimeout(flushLiveBoneSync, waitBonesMs);
        }
        if (immediate || fullSync) {
            flushLiveSkinApply();
        } else if (!liveSkinApplyTimer) {
            const waitApplyMs = Math.max(0, 180 - (Date.now() - lastSkinApplySentAt));
            liveSkinApplyTimer = setTimeout(flushLiveSkinApply, waitApplyMs);
        }
    }

    async function applyEditedSkinToRelay(options = {}) {
        const live = Boolean(options?.live);
        const includeSkinData = options?.includeSkinData !== false;
        const fullSync = options?.fullSync !== false;
        if (!activeRelaySkinContext) {
            setRelayStatus("select a relay player first");
            return;
        }
        const built = buildEditedGeometryData();
        if (built.error) {
            if (!live) {
                alert(built.error);
            } else {
                setRelayStatus(`live sync skipped: ${built.error}`);
            }
            return;
        }
        try {
            const targetLabel = activeRelaySkinContext.playerName || "player";
            setRelayStatus(live ? `live syncing ${targetLabel}...` : `applying skin to ${targetLabel}...`);
            let rawSkinBase64 = "";
            if (includeSkinData) {
                rawSkinBase64 = await textureDataUrlToRawSkinBase64(textureDataURL);
            }
            const cleanBaseSkinId = (activeRelaySkinContext.skinId || "bedrock3dlab")
                .replace(/_b3d_[0-9a-z]+_[0-9a-z]+$/i, "")
                .replace(/_b3d_[0-9a-z]+$/i, "")
                .replace(/_b3d$/i, "");
            liveSyncSeq += 1;
            const editedSkinId = `${cleanBaseSkinId}_b3d_${Date.now().toString(36)}_${liveSyncSeq}`;
            const activeGeo = built.exportedData?.["minecraft:geometry"]?.[activeGeometryIndex];
            const payloadGeometryData = activeGeo
                ? {
                      format_version: built.exportedData.format_version || "1.12.0",
                      "minecraft:geometry": [activeGeo],
                  }
                : built.exportedData;
            const geometryJsonStr = JSON.stringify(payloadGeometryData);
            const targetGeometryName =
                built.activeGeometryIdentifier ||
                activeRelaySkinContext.geometryName ||
                "geometry.humanoid.custom";
            const ok = sendRelayMessage("player.skin.apply", {
                playerName: activeRelaySkinContext.playerName || "",
                playerUuid: activeRelaySkinContext.playerUuid || "",
                skinId: editedSkinId,
                skinData: rawSkinBase64,
                capeData: activeRelaySkinContext.capeData || "",
                geometryName: targetGeometryName,
                geometryData: geometryJsonStr,
                bones: serializeAllBoneTransforms(),
                live,
                reuseCurrentSkinData: !includeSkinData,
                fullSync,
            });
            if (!ok) {
                setRelayStatus("failed to send skin apply");
                return;
            }
            activeRelaySkinContext.skinId = editedSkinId;
            activeRelaySkinContext.geometryName = targetGeometryName;
            activeRelaySkinContext.geometryData = geometryJsonStr;
            if (includeSkinData && rawSkinBase64) {
                activeRelaySkinContext.skinData = rawSkinBase64;
                activeRelaySkinContext.decodedDataUrl = textureDataURL;
                relayTextureDirty = false;
            }
            if (relayPayloadSkinId) {
                relayPayloadSkinId.textContent = editedSkinId;
                relayPayloadSkinId.title = editedSkinId;
            }
        } catch (error) {
            setRelayStatus(live ? `live sync error: ${error.message || "failed"}` : "apply failed");
            if (!live) {
                alert(error.message || "Gagal menyiapkan skin untuk dikirim ke server.");
            }
            console.error("[Bedrock3DLab Relay] Apply error:", error);
        }
    }

    function revertRelayPlayerSkin() {
        if (!activeRelaySkinContext) {
            setRelayStatus("select a relay player first");
            return;
        }
        const ok = sendRelayMessage("player.skin.revert", {
            playerName: activeRelaySkinContext.playerName || "",
            playerUuid: activeRelaySkinContext.playerUuid || "",
        });
        if (ok) {
            setRelayStatus(`reverting skin for ${activeRelaySkinContext.playerName || "player"}...`);
        }
    }

    function normalizeRelayPlayer(player, fallbackOnline = true) {
        if (!player || typeof player !== "object") {
            return null;
        }
        const playerName = String(player.name || player.playerName || "").trim();
        const playerUuid =
            typeof player.uuid === "string"
                ? player.uuid
                : typeof player.playerUuid === "string"
                ? player.playerUuid
                : "";
        if (!playerName && !playerUuid) {
            return null;
        }
        return {
            name: playerName || "Unknown",
            uuid: playerUuid,
            online: typeof player.online === "boolean" ? player.online : fallbackOnline,
        };
    }

    function isSameRelayPlayer(a, b) {
        if (!a || !b) return false;
        const uuidA = String(a.uuid || a.playerUuid || "").trim();
        const uuidB = String(b.uuid || b.playerUuid || "").trim();
        if (uuidA && uuidB && uuidA === uuidB) {
            return true;
        }
        const nameA = String(a.name || a.playerName || "").trim().toLowerCase();
        const nameB = String(b.name || b.playerName || "").trim().toLowerCase();
        return nameA !== "" && nameB !== "" && nameA === nameB;
    }

    function setRelayPlayersInfo(players) {
        if (!relayPlayersInfo || !relayPlayersList || !relayPlayersCount) {
            return;
        }
        const safePlayers = Array.isArray(players)
            ? players
                .map((player) => normalizeRelayPlayer(player, true))
                .filter(Boolean)
            : [];
        relayPlayersSnapshot = safePlayers;
        relayPlayersList.textContent = "";
        relayPlayersCount.textContent = String(safePlayers.length);
        if (safePlayers.length === 0) {
            const emptyMessage = document.createElement("p");
            emptyMessage.className = "relay-empty-message";
            emptyMessage.textContent = "No players online.";
            relayPlayersList.appendChild(emptyMessage);
            relayPlayersInfo.classList.remove("is-hidden");
            return;
        }
        for (const player of safePlayers) {
            const playerName = String(player?.name || "Unknown");
            const playerUuid = typeof player?.uuid === "string" ? player.uuid : "";
            const isOnline = typeof player?.online === "boolean" ? player.online : true;
            const playerKey = getRelayPlayerKey(player);
            const row = document.createElement("div");
            row.className = isOnline
                ? "relay-player-row is-clickable"
                : "relay-player-row is-offline";
            if (selectedRelayPlayerKey && playerKey === selectedRelayPlayerKey) {
                row.classList.add("is-active");
            }
            if (isOnline) {
                row.title = `Click to load ${playerName}'s skin`;
                row.addEventListener("click", () => requestPlayerSkin(player));
            }
            const main = document.createElement("div");
            main.className = "relay-player-main";
            const nameElement = document.createElement("strong");
            nameElement.className = "relay-player-name";
            nameElement.textContent = playerName;
            nameElement.title = playerName;
            const uuidElement = document.createElement("span");
            uuidElement.className = "relay-player-uuid";
            uuidElement.textContent = playerUuid || "UUID unavailable";
            uuidElement.title = playerUuid || "UUID unavailable";
            const badge = document.createElement("span");
            badge.className = isOnline
                ? "relay-player-badge"
                : "relay-player-badge offline";
            badge.textContent = isOnline ? "online" : "offline";
            main.appendChild(nameElement);
            main.appendChild(uuidElement);
            row.appendChild(main);
            row.appendChild(badge);
            relayPlayersList.appendChild(row);
        }
        relayPlayersInfo.classList.remove("is-hidden");
    }

    function upsertRelayPlayer(player) {
        const normalizedPlayer = normalizeRelayPlayer(player, true);
        if (!normalizedPlayer) {
            return;
        }
        const existingIndex = relayPlayersSnapshot.findIndex((currentPlayer) =>
            isSameRelayPlayer(currentPlayer, normalizedPlayer)
        );
        if (existingIndex >= 0) {
            relayPlayersSnapshot[existingIndex] = {
                ...relayPlayersSnapshot[existingIndex],
                ...normalizedPlayer,
                online: true,
            };
        } else {
            relayPlayersSnapshot.push({
                ...normalizedPlayer,
                online: true,
            });
        }
        setRelayPlayersInfo(relayPlayersSnapshot);
    }

    function markRelayPlayerOffline(player) {
        const normalizedPlayer = normalizeRelayPlayer(player, false);
        if (!normalizedPlayer) {
            return;
        }
        const existingIndex = relayPlayersSnapshot.findIndex((currentPlayer) =>
            isSameRelayPlayer(currentPlayer, normalizedPlayer)
        );
        if (existingIndex >= 0) {
            relayPlayersSnapshot[existingIndex] = {
                ...relayPlayersSnapshot[existingIndex],
                ...normalizedPlayer,
                online: false,
            };
        } else {
            relayPlayersSnapshot.push({
                ...normalizedPlayer,
                online: false,
            });
        }
        setRelayPlayersInfo(relayPlayersSnapshot);
    }

    function buildRelayWebSocketUrl() {
        const relayUrl = relayUrlInput?.value?.trim() || getDefaultRelayUrl();
        const serverId = relayServerIdInput?.value?.trim() || "";
        const pairCode = relayPairCodeInput?.value?.trim() || "";
        if (!serverId) {
            throw new Error("Server ID is required.");
        }
        if (!pairCode) {
            throw new Error("Pair Code is required.");
        }
        const url = new URL(relayUrl);
        if (url.protocol !== "ws:" && url.protocol !== "wss:") {
            throw new Error("Relay URL must start with ws:// or wss://");
        }
        url.searchParams.set("role", "web");
        url.searchParams.set("serverId", serverId);
        url.searchParams.set("pairCode", pairCode);
        return url.toString();
    }

    function connectBedrock3DRelay() {
        if (bedrock3dRelaySocket && bedrock3dRelaySocket.readyState === WebSocket.OPEN) {
            setRelayStatus("already connected");
            return;
        }
        let wsUrl;
        try {
            wsUrl = buildRelayWebSocketUrl();
        } catch (error) {
            setRelayStatus(error.message || "invalid relay config");
            return;
        }
        clearRelayPayloadInfo();
        clearRelayPlayersInfo();
        relayPluginOnline = false;
        try {
            bedrock3dRelaySocket = new WebSocket(wsUrl);
        } catch (error) {
            bedrock3dRelaySocket = null;
            setRelayStatus(error.message || "failed to open WebSocket");
            return;
        }
        setRelayStatus("connecting...");
        if (relayConnectBtn) relayConnectBtn.disabled = true;
        if (relayDisconnectBtn) relayDisconnectBtn.disabled = false;
        updateRelayActionButtons();
        bedrock3dRelaySocket.addEventListener("open", () => {
            setRelayStatus("connected");
            updateRelayActionButtons();
        });
        bedrock3dRelaySocket.addEventListener("message", handleBedrock3DRelayMessage);
        bedrock3dRelaySocket.addEventListener("error", () => {
            setRelayStatus("error, check console");
            console.error("[Bedrock3DLab Relay] WebSocket error");
        });
        bedrock3dRelaySocket.addEventListener("close", (event) => {
            relayPluginOnline = false;
            relayClientId = null;
            if (liveBoneSyncTimer) {
                clearTimeout(liveBoneSyncTimer);
                liveBoneSyncTimer = null;
            }
            if (liveSkinApplyTimer) {
                clearTimeout(liveSkinApplyTimer);
                liveSkinApplyTimer = null;
            }
            setRelayPeersCount(1);
            const reasonText = event?.reason ? ` (${event.reason})` : "";
            setRelayStatus(`disconnected${reasonText}`);
            if (relayConnectBtn) relayConnectBtn.disabled = false;
            if (relayDisconnectBtn) relayDisconnectBtn.disabled = true;
            bedrock3dRelaySocket = null;
            updateRelayActionButtons();
        });
    }

    function disconnectBedrock3DRelay() {
        if (!bedrock3dRelaySocket) {
            setRelayStatus("already disconnected");
            return;
        }
        bedrock3dRelaySocket.close();
    }

    async function handlePlayerSkinResponseFromRelay(message, options = {}) {
        const data = message.data || {};
        isApplyingRemoteSync = true;
        try {
            if (!data.skinData) {
                throw new Error("player.skin.response tidak punya skinData.");
            }
            if (!options.remoteSync) {
                setRelayStatus("decoding PMMP skin...");
            }
            const decodedTexture = skinDataBase64ToPngDataUrl(data.skinData);
            const decodedTextureDataUrl = decodedTexture.dataUrl;
            const { geometryJson, usedFallback } = await loadGeometryJsonForSkinResponse(data);
            const geometries = geometryJson["minecraft:geometry"];
            const selectedGeometryIndex = findGeometryIndexForSkinResponse(
                geometries,
                data
            );
            const selectedGeometry = geometries[selectedGeometryIndex];
            const selectedGeometryIdentifier =
                selectedGeometry.description?.identifier ||
                selectedGeometry.description?.geometry_name ||
                "unknown geometry";
            const geometryLabel = usedFallback
                ? `${selectedGeometryIdentifier} fallback`
                : selectedGeometryIdentifier;
            modelData = geometryJson;
            textureDataURL = decodedTextureDataUrl;
            loadedJsonFileName = data.geometryName
                ? `${data.geometryName}.json`
                : "pmmp_player.json";
            activeGeometryIndex = null;
            activeGeometryIdentifier = "geometry";
            jsonFileLabel.textContent = data.geometryName || "PMMP Player";
            textureFileLabel.textContent = data.playerName
                ? `${data.playerName} skin`
                : "PMMP Skin";
            if (geometries.length === 1) {
                geometrySelectorGroup.classList.add("hidden");
                geometrySelector.innerHTML = "";
            } else {
                populateGeometrySelector(geometries);
                geometrySelectorGroup.classList.remove("hidden");
                geometrySelector.value = String(selectedGeometryIndex);
            }
            await loadAndRender(selectedGeometry, textureDataURL, selectedGeometryIndex, options);
            if (Array.isArray(data.bones) && data.bones.length > 0) {
                applyBoneTransformsToScene(data.bones, true);
            }
            relayTextureDirty = false;
            pendingFullSkinSync = false;
            lastTransformFingerprint = "";
            activeRelaySkinContext = {
                playerName: data.playerName || "",
                playerUuid: data.playerUuid || "",
                skinId: data.skinId || "",
                skinData: data.skinData || "",
                capeData: data.capeData || "",
                geometryName: selectedGeometryIdentifier,
                geometryData: data.geometryData || "",
                decodedDataUrl: decodedTextureDataUrl,
            };
            selectedRelayPlayerKey = getRelayPlayerKey({
                name: data.playerName || "",
                uuid: data.playerUuid || "",
            });
            setRelayPlayersInfo(relayPlayersSnapshot);
            setRelayPayloadInfo({
                playerName: data.playerName || data.playerUuid || "-",
                skinId: data.skinId || "-",
                textureSize: `${decodedTexture.width}x${decodedTexture.height}`,
                geometryLabel,
            });
            updateRelayActionButtons();
            setRelayStatus(
                options.remoteSync
                    ? `live synced: ${data.playerName || "player"}`
                    : data.playerName
                    ? `rendered skin: ${data.playerName}`
                    : "rendered PMMP skin"
            );
            console.log("[Bedrock3DLab Relay] Rendered PMMP skin:", {
                playerName: data.playerName,
                playerUuid: data.playerUuid,
                skinId: data.skinId,
                geometryName: data.geometryName,
                selectedGeometryIndex,
            });
        } catch (error) {
            setRelayStatus(`failed to render PMMP skin: ${error?.message || "unknown error"}`);
            console.error("[Bedrock3DLab Relay] Failed to render PMMP skin:", error);
        } finally {
            isApplyingRemoteSync = false;
        }
    }

    function handleRemoteLiveBones(data) {
        if (!activeRelaySkinContext || !isSameRelayPlayer(activeRelaySkinContext, data)) {
            return;
        }
        applyRemoteBoneTransforms(data.bones);
        setRelayStatus(`live synced (${data.playerName || activeRelaySkinContext.playerName || "player"})`);
    }

    async function handleRemoteSkinApply(data) {
        if (!activeRelaySkinContext || !isSameRelayPlayer(activeRelaySkinContext, data)) {
            return;
        }
        const incomingSkinData = typeof data.skinData === "string" ? data.skinData.trim() : "";
        const incomingGeometryName = String(data.geometryName || "").trim();
        const needsFullReload = Boolean(
            data.fullSync ||
                incomingSkinData !== "" ||
                (incomingGeometryName !== "" && incomingGeometryName !== activeGeometryIdentifier)
        );
        if (needsFullReload) {
            const syntheticMessage = {
                data: {
                    playerName: data.playerName || activeRelaySkinContext.playerName || "",
                    playerUuid: data.playerUuid || activeRelaySkinContext.playerUuid || "",
                    skinId: data.skinId || activeRelaySkinContext.skinId || "bedrock3dlab_custom",
                    skinData: incomingSkinData !== "" ? data.skinData : activeRelaySkinContext.skinData,
                    capeData: data.capeData !== undefined ? data.capeData : activeRelaySkinContext.capeData || "",
                    geometryName: incomingGeometryName || activeRelaySkinContext.geometryName || "",
                    geometryData:
                        typeof data.geometryData === "string"
                            ? data.geometryData
                            : activeRelaySkinContext.geometryData || "",
                    bones: Array.isArray(data.bones) ? data.bones : [],
                },
            };
            await handlePlayerSkinResponseFromRelay(syntheticMessage, {
                preserveCamera: true,
                preservePanels: true,
                preserveSelection: true,
                remoteSync: true,
            });
            return;
        }
        if (Array.isArray(data.bones)) {
            applyRemoteBoneTransforms(data.bones);
        }
        if (data.skinId) {
            activeRelaySkinContext.skinId = data.skinId;
            if (relayPayloadSkinId) {
                relayPayloadSkinId.textContent = data.skinId;
                relayPayloadSkinId.title = data.skinId;
            }
        }
        if (typeof data.geometryData === "string") {
            activeRelaySkinContext.geometryData = data.geometryData;
        }
        setRelayStatus(`live synced (${data.playerName || activeRelaySkinContext.playerName || "player"})`);
    }

    async function handleBedrock3DRelayMessage(event) {
        let envelope;
        try {
            envelope = JSON.parse(event.data);
        } catch (error) {
            console.warn("[Bedrock3DLab Relay] Non-JSON message ignored:", event.data);
            return;
        }
        console.log("[Bedrock3DLab Relay] Received:", envelope);
        if (envelope.type === "relay.ready") {
            relayPluginOnline = Boolean(envelope.data?.pluginOnline);
            relayClientId = envelope.data?.clientId || null;
            setRelayPeersCount(envelope.data?.webClients || 1);
            stripRelayPairCodeFromUrl();
            updateRelayActionButtons();
            if (relayPluginOnline) {
                setRelayStatus("ready (plugin online)");
                sendRelayMessage("server.status.request", {});
                requestRelayPlayers();
            } else {
                setRelayStatus("ready (waiting for server plugin)");
            }
            return;
        }
        if (envelope.type === "web.peers") {
            setRelayPeersCount(envelope.data?.webClients || 1);
            return;
        }
        if (envelope.type === "plugin.connected") {
            relayPluginOnline = true;
            setRelayStatus("plugin online");
            updateRelayActionButtons();
            requestRelayPlayers();
            return;
        }
        if (envelope.type === "plugin.disconnected") {
            relayPluginOnline = false;
            setRelayStatus("plugin offline");
            updateRelayActionButtons();
            return;
        }
        if (envelope.type === "relay.error") {
            const errMsg = envelope.data?.message || envelope.data?.code || "relay error";
            setRelayStatus(errMsg);
            console.warn("[Bedrock3DLab Relay] Error:", envelope.data);
            return;
        }
        if (envelope.type === "from.web") {
            if (envelope.sourceClientId && relayClientId && envelope.sourceClientId === relayClientId) {
                return;
            }
            const peerMessage = envelope.message;
            if (!peerMessage || typeof peerMessage !== "object") {
                return;
            }
            if (peerMessage.type === "editor.live.bones") {
                handleRemoteLiveBones(peerMessage.data || {});
                return;
            }
            if (peerMessage.type === "player.skin.apply") {
                await handleRemoteSkinApply(peerMessage.data || {});
            }
            return;
        }
        if (envelope.type !== "from.plugin") {
            return;
        }
        const message = envelope.message;
        if (!message || typeof message !== "object") {
            console.warn("[Bedrock3DLab Relay] Invalid plugin message:", envelope);
            return;
        }
        if (message.type === "relay.error") {
            const errMsg = message.data?.message || message.data?.code || "plugin error";
            setRelayStatus(errMsg);
            console.warn("[Bedrock3DLab Relay] Plugin error:", message.data);
            return;
        }
        if (message.type === "server.status.response") {
            const count = message.data?.onlinePlayers;
            if (typeof count === "number") {
                setRelayStatus(`server online (${count} players)`);
            }
            return;
        }
        if (message.type === "player.skin.response") {
            const targetClientId = message.data?.targetClientId;
            if (targetClientId && relayClientId && targetClientId !== relayClientId) {
                return;
            }
            if (message.data?.syncMode === "revert") {
                if (!activeRelaySkinContext || !isSameRelayPlayer(activeRelaySkinContext, message.data || {})) {
                    return;
                }
                console.log("[Bedrock3DLab Relay] Revert skin sync received:", message.data);
                await handlePlayerSkinResponseFromRelay(message, {
                    preserveCamera: true,
                    preservePanels: true,
                    preserveSelection: true,
                    remoteSync: true,
                });
                return;
            }
            console.log("[Bedrock3DLab Relay] Skin response received:", message.data);
            await handlePlayerSkinResponseFromRelay(message, { preservePanels: true });
            return;
        }
        if (message.type === "player.skin.apply.result") {
            const targetName = message.data?.playerName || "player";
            if (message.data?.success) {
                setRelayStatus(message.data?.live ? `live synced: ${targetName}` : `applied skin to ${targetName}`);
            } else {
                setRelayStatus(
                    message.data?.live
                        ? `live sync failed: ${message.data?.error || "unknown error"}`
                        : `apply failed: ${message.data?.error || "unknown error"}`
                );
            }
            return;
        }
        if (message.type === "player.skin.revert.result") {
            if (message.data?.success) {
                setRelayStatus(`reverted skin for ${message.data.playerName || "player"}`);
            } else {
                setRelayStatus(`revert failed: ${message.data?.error || "unknown error"}`);
            }
            return;
        }
        if (message.type === "server.players.response") {
            console.log("[Bedrock3DLab Relay] Players response received:", message.data);
            const players = Array.isArray(message.data?.players)
                ? message.data.players
                : [];
            setRelayPlayersInfo(players);
            setRelayStatus(
                players.length === 1
                    ? "received 1 online player"
                    : `received ${players.length} online players`
            );
            return;
        }
        if (message.type === "server.event.player_join") {
            console.log("[Bedrock3DLab Relay] Player join event received:", message.data);
            upsertRelayPlayer({
                name: message.data?.playerName || message.data?.name || "",
                uuid: message.data?.playerUuid || message.data?.uuid || "",
                online: true,
            });
            setRelayStatus(
                message.data?.playerName
                    ? `player joined: ${message.data.playerName}`
                    : "player joined"
            );
            return;
        }
        if (message.type === "server.event.player_quit") {
            console.log("[Bedrock3DLab Relay] Player quit event received:", message.data);
            markRelayPlayerOffline({
                name: message.data?.playerName || message.data?.name || "",
                uuid: message.data?.playerUuid || message.data?.uuid || "",
            });
            setRelayStatus(
                message.data?.playerName
                    ? `player quit: ${message.data.playerName}`
                    : "player quit"
            );
            return;
        }
        if (message.type === "server.event.skin_changed") {
            const changedName = message.data?.playerName || "";
            setRelayStatus(changedName ? `skin changed: ${changedName}` : "skin changed");
            if (
                activeRelaySkinContext &&
                isSameRelayPlayer(
                    { name: activeRelaySkinContext.playerName, uuid: activeRelaySkinContext.playerUuid },
                    { name: changedName, uuid: message.data?.playerUuid || "" }
                )
            ) {
                requestPlayerSkin({
                    name: changedName,
                    uuid: message.data?.playerUuid || "",
                    online: true,
                });
            }
        }
    }
    animate();
}

function undo() {
    if (undoStack.length === 0) return null;
    const action = undoStack.pop();
    const object = boneMap.get(action.boneName);
    if (object) {
        const redoAction = {
            boneName: object.name,
            oldState: {
                position: object.position.clone(),
                quaternion: object.quaternion.clone(),
                scale: object.scale.clone(),
            },
        };
        redoStack.push(redoAction);
        object.position.copy(action.oldState.position);
        object.quaternion.copy(action.oldState.quaternion);
        object.scale.copy(action.oldState.scale);
        return object.name;
    }
    return null;
}

function redo() {
    if (redoStack.length === 0) return null;
    const action = redoStack.pop();
    const object = boneMap.get(action.boneName);
    if (object) {
        const undoAction = {
            boneName: object.name,
            oldState: {
                position: object.position.clone(),
                quaternion: object.quaternion.clone(),
                scale: object.scale.clone(),
            },
        };
        undoStack.push(undoAction);
        object.position.copy(action.oldState.position);
        object.quaternion.copy(action.oldState.quaternion);
        object.scale.copy(action.oldState.scale);
        return object.name;
    }
    return null;
}

function experimentalRecenterPivot(object) {
    if (object.children.length === 0) return;
    const worldCenter = new THREE.Vector3();
    new THREE.Box3().setFromObject(object).getCenter(worldCenter);
    const localCenter = object.worldToLocal(worldCenter.clone());
    if (localCenter.lengthSq() === 0) return;
    for (const child of object.children) {
        child.position.sub(localCenter);
    }
    const offsetInParentSpace = localCenter.clone().applyQuaternion(object.quaternion);
    object.position.add(offsetInParentSpace);
}

function resizeRendererToDisplaySize(renderer) {
    // hitung ukuran pixel asli sesuai devicePixelRatio biar layar HiDPI ga resize tiap frame
    const canvas = renderer.domElement;
    const pixelRatio = renderer.getPixelRatio();
    const width = Math.floor(canvas.clientWidth * pixelRatio);
    const height = Math.floor(canvas.clientHeight * pixelRatio);
    const needResize = canvas.width !== width || canvas.height !== height;
    if (needResize) {
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    }
    return needResize;
}

function disposeMaterial(material, disposedTextures = new Set()) {
    if (!material) return;
    // dispose semua texture yg menempel di material, misalnya map, alphaMap, normalMap, dll.
    for (const value of Object.values(material)) {
        if (value && value.isTexture && !disposedTextures.has(value)) {
            value.dispose();
            disposedTextures.add(value);
        }
    }
    material.dispose();
}

function disposeObject3D(object, disposedGeometries = new Set(), disposedMaterials = new Set(), disposedTextures = new Set()) {
    object.traverse((child) => {
        if (child.geometry && !disposedGeometries.has(child.geometry)) {
            child.geometry.dispose();
            disposedGeometries.add(child.geometry);
        }
        if (child.material) {
            if (Array.isArray(child.material)) {
                child.material.forEach((material) => {
                    if (material && !disposedMaterials.has(material)) {
                        disposeMaterial(material, disposedTextures);
                        disposedMaterials.add(material);
                    }
                });
            } else if (!disposedMaterials.has(child.material)) {
                disposeMaterial(child.material, disposedTextures);
                disposedMaterials.add(child.material);
            }
        }
    });
}

function clearModelContainer(parentGroup, options = {}) {
    disposeObject3D(parentGroup);
    // hapus semua object/bone/mesh lama dari container
    parentGroup.clear();
    // bersihin state editor yg terhubung ke model lama
    boneMap.clear();
    boneList.innerHTML = "";
    if (!options.preserveUndo) {
        undoStack.length = 0;
        redoStack.length = 0;
        actionInProgress = null;
    }
    if (!options.preservePanels) {
        boneMenuContainer.classList.add("hidden");
        boneMenuToggle.classList.add("hidden");
    }
}

function setCameraToFrontRightTop(camera, controls, center, cameraDist) {
    camera.position.set(
        center.x + cameraDist * 0.6,
        center.y + cameraDist * 0.45,
        center.z - cameraDist * 0.8
    );
    controls.target.copy(center);
    controls.update();
}

async function loadModelAndTexture(parentGroup, geo, textureDataURL, camera, controls, options = {}) {
    try {
        clearModelContainer(parentGroup, options);
        const textureLoader = new THREE.TextureLoader();
        const texture = await textureLoader.loadAsync(textureDataURL);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.flipY = false;
        const textureWidth = geo.description?.texture_width || geo.texturewidth || 64;
        const textureHeight = geo.description?.texture_height || geo.textureheight || 64;
        const allBones = new Map();

        // const bonesToRender = geo.bones.filter(
        //     (b) =>
        //         // b.name === "root" ||
        //         // b.name === "waist" ||
        //         b.name === "head" || b.name === "lower_beak" //||
        //     //     b.name === "hat" ||
        //     //     b.name === "leftArm" ||
        //     //     b.name === "leftSleeve" ||
        //     //     b.name === "rightArm" ||
        //     //     b.name === "rightSleeve" ||
        //     //     b.name === "jacket"
        // );

        const bonesToRender = geo.bones;
        const createdBoneGroups = [];

        for (const boneData of bonesToRender) {
            // if (boneData.pivot) {
            //     boneData.pivot[0] *= -1;
            //     boneData.pivot[2] *= -1;
            // }
            const boneGroup = new THREE.Group();
            boneGroup.name = boneData.name;
            boneMap.set(boneData.name, boneGroup);
            allBones.set(boneData.name, boneGroup);
            createdBoneGroups.push(boneGroup);

            const pivot = [...(boneData.pivot || [0, 0, 0])];
            const rotation = [...(boneData.rotation || [0, 0, 0])];
            pivot[0] = -pivot[0];
            boneGroup.position.set(pivot[0], pivot[1], pivot[2]);
            boneGroup.rotation.order = "ZYX";
            boneGroup.rotation.set(
                THREE.MathUtils.degToRad(-rotation[0]),
                THREE.MathUtils.degToRad(-rotation[1]),
                THREE.MathUtils.degToRad(rotation[2])
            );

            if (boneData.cubes) {
                for (const cubeData of boneData.cubes) {
                    const inflate = cubeData.inflate || 0;
                    const size = [...cubeData.size];
                    const origin = [...(cubeData.origin || [0, 0, 0])];
                    if (size[0] === 0) size[0] = 0.01;
                    if (size[1] === 0) size[1] = 0.01;
                    if (size[2] === 0) size[2] = 0.01;
                    origin[0] = -(origin[0] + size[0]);
                    // origin[2] = -(origin[2] + size[2]);
                    const finalOrigin = [origin[0] - inflate, origin[1] - inflate, origin[2] - inflate];
                    const geometry = new THREE.BoxGeometry(
                        size[0] + inflate * 2,
                        size[1] + inflate * 2,
                        size[2] + inflate * 2
                    );

                    applyUvToCube(geometry, cubeData, textureWidth, textureHeight, Boolean(boneData.mirror));
                    const isOuterLayer = inflate > 0;
                    let material;

                    if (isOuterLayer) {
                        material = new THREE.MeshLambertMaterial({
                            map: texture,
                            transparent: true,
                            side: THREE.DoubleSide,
                            depthWrite: false,
                            alphaTest: 0.5,
                        });
                    } else {
                        material = new THREE.MeshLambertMaterial({
                            map: texture,
                            transparent: true,
                            side: THREE.DoubleSide,
                            alphaTest: 0.5,
                        });
                    }
                    const mesh = new THREE.Mesh(geometry, material);
                    if (isOuterLayer) {
                        mesh.renderOrder = 1;
                    } else {
                        mesh.renderOrder = 0;
                    }

                    if (Array.isArray(cubeData.rotation) && !cubeData.rotation.every((r) => r === 0)) {
                        // percube rotation, pake subgroup buat rotate di pivot cube atau default nol kalo ga ada pivot
                        const cubePivot = Array.isArray(cubeData.pivot) ? [...cubeData.pivot] : [0, 0, 0];
                        cubePivot[0] = -cubePivot[0];
                        const cubeGroup = new THREE.Group();
                        cubeGroup.position.set(
                            cubePivot[0] - pivot[0],
                            cubePivot[1] - pivot[1],
                            cubePivot[2] - pivot[2]
                        );
                        cubeGroup.rotation.order = "ZYX";
                        const cubeRot = [...cubeData.rotation];
                        // Bedrock -> Three.js rotation: flip X dan Y (bukan Z)
                        cubeGroup.rotation.set(
                            THREE.MathUtils.degToRad(-cubeRot[0]),
                            THREE.MathUtils.degToRad(-cubeRot[1]),
                            THREE.MathUtils.degToRad(cubeRot[2])
                        );
                        mesh.position.set(
                            finalOrigin[0] - cubePivot[0] + (size[0] + inflate * 2) / 2,
                            finalOrigin[1] - cubePivot[1] + (size[1] + inflate * 2) / 2,
                            finalOrigin[2] - cubePivot[2] + (size[2] + inflate * 2) / 2
                        );
                        cubeGroup.add(mesh);
                        boneGroup.add(cubeGroup);
                    } else {
                        // gak ada percube rotation, langsung offset ke bone
                        mesh.position.set(
                            finalOrigin[0] - pivot[0] + (size[0] + inflate * 2) / 2,
                            finalOrigin[1] - pivot[1] + (size[1] + inflate * 2) / 2,
                            finalOrigin[2] - pivot[2] + (size[2] + inflate * 2) / 2
                        );
                        boneGroup.add(mesh);
                    }
                }
            }
        }

        for (const boneData of bonesToRender) {
            const bone = allBones.get(boneData.name);
            if (boneData.parent && allBones.has(boneData.parent)) {
                const parentBone = allBones.get(boneData.parent);
                const parentData = bonesToRender.find((b) => b.name === boneData.parent);
                if (parentData) {
                    let parentPivot = parentData.pivot || [0, 0, 0];
                    let childPivot = boneData.pivot || [0, 0, 0];
                    //parentPivot[0] *= -1;
                    bone.position.set(
                        parentPivot[0] - childPivot[0],
                        childPivot[1] - parentPivot[1],
                        childPivot[2] - parentPivot[2]
                    );
                    parentBone.add(bone);
                }
            } else {
                parentGroup.add(bone);
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!options.preserveCamera) {
            const box = new THREE.Box3().setFromObject(parentGroup);
            if (box.isEmpty()) return createdBoneGroups;
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const fov = camera.fov * (Math.PI / 180);
            const diagonal = size.length();
            let cameraDist = diagonal / 2 / Math.tan(fov / 2);
            cameraDist *= 1.2;
            setCameraToFrontRightTop(camera, controls, center, cameraDist);
        }
        return createdBoneGroups;
    } catch (error) {
        console.error("Gagal memuat model:", error);
        alert("Terjadi error saat memuat model. Cek console (F12) untuk detail.");
        return [];
    }
}

function applyUvToCube(geometry, cubeData, texWidth, texHeight, boneMirror = false) {
    const { uv, size } = cubeData;
    const mirror = cubeData.mirror !== undefined ? Boolean(cubeData.mirror) : Boolean(boneMirror);
    const [w, h, d] = size;
    const uvAttr = geometry.attributes.uv;

    if (cubeData.uv instanceof Array) { 
        // urutan ThreeJS: right, left, top, bottom, front, back
        let faces = [
            [uv[0], uv[1] + d, d, h], // right (+X)
            [uv[0] + d + w, uv[1] + d, d, h], // left (-X)
            [uv[0] + d, uv[1], w, d], // top (+Y)
            [uv[0] + d + w, uv[1], w, d], // bottom (-Y)
            [uv[0] + d + w + d, uv[1] + d, w, h], // back (-Z)
            [uv[0] + d, uv[1] + d, w, h], // front (+Z)
        ];

        if (mirror) {
            [faces[0], faces[1]] = [faces[1], faces[0]];
        }

        for (let i = 0; i < 6; i++) {
            const [u, v, fw, fh] = faces[i];
            // cegah UV inset kebalik pas sisi cube tipis nol
            const insetX = fw > 0 ? Math.min(0.1, fw * 0.25) / texWidth : 0;
            const insetY = fh > 0 ? Math.min(0.1, fh * 0.25) / texHeight : 0;
            let u0 = u / texWidth + insetX;
            let v0 = v / texHeight + insetY;
            let u1 = (u + fw) / texWidth - insetX;
            let v1 = (v + fh) / texHeight - insetY;
            if (i !== 2 && i !== 3) {
                [u0, u1] = [u1, u0];
            }
            if (i === 2 || i === 3) {
                [v0, v1] = [v1, v0];
            }
            if (i === 3) {
                uvAttr.setXY(i * 4 + 0, u0, v1);
                uvAttr.setXY(i * 4 + 1, u1, v1);
                uvAttr.setXY(i * 4 + 2, u0, v0);
                uvAttr.setXY(i * 4 + 3, u1, v0);
            } else {
                uvAttr.setXY(i * 4 + 0, u1, v0);
                uvAttr.setXY(i * 4 + 1, u0, v0);
                uvAttr.setXY(i * 4 + 2, u1, v1);
                uvAttr.setXY(i * 4 + 3, u0, v1);
            }
        }
    } else if (cubeData.uv && typeof cubeData.uv === 'object') {
        // perface UV sesuai urutan face BoxGeometry: +X, -X, +Y, -Y, +Z, -Z
        const faceOrder = ['east', 'west', 'up', 'down', 'south', 'north'];
        const defaultFaceSize = {
            east: [d, h],
            west: [d, h],
            up: [w, d],
            down: [w, d],
            south: [w, h],
            north: [w, h],
        };
        for (let i = 0; i < 6; i++) {
            const faceName = faceOrder[i];
            const faceUV = cubeData.uv[faceName];
            if (faceUV && Array.isArray(faceUV.uv)) {
                const [defW, defH] = defaultFaceSize[faceName];
                const fu = Number(faceUV.uv[0]) || 0;
                const fv = Number(faceUV.uv[1]) || 0;
                const fuw = Array.isArray(faceUV.uv_size) ? Number(faceUV.uv_size[0]) : defW;
                const fvh = Array.isArray(faceUV.uv_size) ? Number(faceUV.uv_size[1]) : defH;
                let u0 = fu / texWidth;
                let v0 = fv / texHeight;
                let u1 = (fu + fuw) / texWidth;
                let v1 = (fv + fvh) / texHeight;
                if (i !== 2 && i !== 3) {
                    [u0, u1] = [u1, u0];
                }
                if (i === 2 || i === 3) {
                    [v0, v1] = [v1, v0];
                }
                // dukung uv_rotation 90, 180, atau 270 derajat di perface UV
                let corners = [
                    [u1, v0],
                    [u0, v0],
                    [u1, v1],
                    [u0, v1],
                ];
                const rotSteps = ((Math.round((Number(faceUV.uv_rotation) || 0) / 90) % 4) + 4) % 4;
                for (let step = 0; step < rotSteps; step += 1) {
                    corners = [corners[2], corners[0], corners[3], corners[1]];
                }
                uvAttr.setXY(i * 4 + 0, corners[0][0], corners[0][1]);
                uvAttr.setXY(i * 4 + 1, corners[1][0], corners[1][1]);
                uvAttr.setXY(i * 4 + 2, corners[2][0], corners[2][1]);
                uvAttr.setXY(i * 4 + 3, corners[3][0], corners[3][1]);
            } else {
                uvAttr.setXY(i * 4 + 0, 0, 0);
                uvAttr.setXY(i * 4 + 1, 0, 0);
                uvAttr.setXY(i * 4 + 2, 0, 0);
                uvAttr.setXY(i * 4 + 3, 0, 0);
            }
        }
    }
    uvAttr.needsUpdate = true;
}

function createCustomGizmo() {
    const gizmoGroup = new THREE.Group();
    // X=merah, Y=hijau, Z=biru
    const colors = { x: 0xff3333, y: 0x33ff33, z: 0x3333ff };
    const axisLength = 1.2;
    const ballRadius = 0.3;
    const cylinderRadius = 0.05;
    function createLabel(text) {
        const canvas = document.createElement('canvas');
        const size = 64; // resolusi kanvas teks
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        context.font = 'bold 48px Arial, sans-serif'; 
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = 'black'; // warna tulisan, hitam biar kontras
        context.fillText(text, size / 2, size / 2);
        const texture = new THREE.CanvasTexture(canvas);
        // pake SpriteMaterial biar teks selalu ngehadep kamera
        const material = new THREE.SpriteMaterial({ 
            map: texture,
            depthTest: false // biar teksnya selalu nongol paling depan, gak ketutup bola
        });
        const sprite = new THREE.Sprite(material);
        sprite.scale.set(0.4, 0.4, 0.4); // ukuran teks
        return sprite;
    }
    // bikin satu lengan sumbu (batang + bola)
    function createAxis(color, rotation, labelText) {
        const axis = new THREE.Group();
        // batang (cylinder)
        const material = new THREE.MeshBasicMaterial({ color: color });
        const cylinderGeo = new THREE.CylinderGeometry(cylinderRadius, cylinderRadius, axisLength, 8);
        cylinderGeo.translate(0, axisLength / 2, 0); // geser biar titik pusat di ujung bawah
        const cylinder = new THREE.Mesh(cylinderGeo, material);
        // bola (sphere) di ujung
        const sphereGeo = new THREE.SphereGeometry(ballRadius, 16, 16);
        sphereGeo.translate(0, axisLength, 0); // geser bola ke ujung batang
        const sphere = new THREE.Mesh(sphereGeo, material);
        const label = createLabel(labelText);
        label.position.y = axisLength; // posisi di tengah bola
        label.renderOrder = 1;
        axis.add(cylinder);
        axis.add(sphere);
        axis.add(label);
        if (rotation) axis.rotation.set(...rotation);
        return axis;
    }
    // 3 sumbu
    const xAxis = createAxis(colors.x, [0, 0, -Math.PI / 2], "X"); // putar ke sumbu X
    const yAxis = createAxis(colors.y, [0, 0, 0], "Y"); // sumbu Y udah tegak lurus
    const zAxis = createAxis(colors.z, [Math.PI / 2, 0, 0], "Z");  // pputar ke sumbu Z
    gizmoGroup.add(xAxis);
    gizmoGroup.add(yAxis);
    gizmoGroup.add(zAxis);
    // bola abu abu kecil di tengah pusat
    const centerBall = new THREE.Mesh(
        new THREE.SphereGeometry(ballRadius * 0.6, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xaaaaaa })
    );
    gizmoGroup.add(centerBall);
    return gizmoGroup;
}

main();

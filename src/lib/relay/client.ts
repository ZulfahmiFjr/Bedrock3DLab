import type { SerializedBoneTransform } from "../types/bedrock";
import type {
    RelayConnectionState,
    RelayEnvelope,
    RelayPlayer,
    RelaySkinPayloadData,
} from "../types/relay";

export const DEFAULT_PUBLIC_RELAY_URL = "wss://bedrock3dlab-relay.zulfahmifjr.workers.dev/ws";
export const DEFAULT_LOCAL_RELAY_URL = "ws://127.0.0.1:8787/ws";

export function getDefaultRelayUrl(): string {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
        return DEFAULT_LOCAL_RELAY_URL;
    }
    return DEFAULT_PUBLIC_RELAY_URL;
}

export function normalizeRelayPlayer(raw: unknown, fallbackOnline = true): RelayPlayer | null {
    if (!raw || typeof raw !== "object") return null;
    const obj = raw as Record<string, unknown>;
    const name = String(obj.name || obj.playerName || "").trim();
    const uuid =
        typeof obj.uuid === "string"
            ? obj.uuid
            : typeof obj.playerUuid === "string"
            ? obj.playerUuid
            : "";
    if (!name && !uuid) return null;
    return {
        name: name || "Unknown",
        uuid,
        online: typeof obj.online === "boolean" ? obj.online : fallbackOnline,
    };
}

export function getRelayPlayerKey(player: { name?: string; uuid?: string } | null | undefined): string {
    if (!player) return "";
    if (player.uuid) return `uuid:${player.uuid}`;
    return `name:${String(player.name || "").toLowerCase()}`;
}

export function isSameRelayPlayer(
    a: { name?: string; playerName?: string; uuid?: string; playerUuid?: string } | null | undefined,
    b: { name?: string; playerName?: string; uuid?: string; playerUuid?: string } | null | undefined
): boolean {
    if (!a || !b) return false;
    const uuidA = String(a.uuid || a.playerUuid || "").trim();
    const uuidB = String(b.uuid || b.playerUuid || "").trim();
    if (uuidA && uuidB && uuidA === uuidB) return true;
    const nameA = String(a.name || a.playerName || "").trim().toLowerCase();
    const nameB = String(b.name || b.playerName || "").trim().toLowerCase();
    return nameA !== "" && nameB !== "" && nameA === nameB;
}

export function stripRelayPairCodeFromUrl(): void {
    try {
        const current = new URL(window.location.href);
        if (!current.searchParams.has("code") && !current.searchParams.has("pairCode")) return;
        current.searchParams.delete("code");
        current.searchParams.delete("pairCode");
        window.history.replaceState({}, "", current.toString());
    } catch {
        // abaikan kalo history API dibatasi browser
    }
}

export interface RelayClientHooks {
    onConnectionState: (state: RelayConnectionState, status: string) => void;
    onPluginOnline: (online: boolean) => void;
    onPeersCount: (count: number) => void;
    onPlayersList: (players: RelayPlayer[]) => void;
    onPlayerJoin: (player: RelayPlayer) => void;
    onPlayerQuit: (player: RelayPlayer) => void;
    onSkinResponse: (data: RelaySkinPayloadData) => void;
    onRemoteLiveBones: (data: RelaySkinPayloadData) => void;
    onRemoteSkinApply: (data: RelaySkinPayloadData) => void;
    onSkinApplyResult: (data: { playerName?: string; success?: boolean; live?: boolean; error?: string }) => void;
    onSkinRevertResult: (data: { playerName?: string; success?: boolean; error?: string }) => void;
    onSkinChangedEvent: (data: { playerName?: string; playerUuid?: string }) => void;
    onStatusMessage: (status: string) => void;
}

export class RelayClient {
    private socket: WebSocket | null = null;
    private clientId: string | null = null;
    private pluginOnline = false;
    private hooks: RelayClientHooks;

    constructor(hooks: RelayClientHooks) {
        this.hooks = hooks;
    }

    public get isOpen(): boolean {
        return Boolean(this.socket && this.socket.readyState === WebSocket.OPEN);
    }

    public get isPluginOnline(): boolean {
        return this.pluginOnline;
    }

    public connect(relayUrl: string, serverId: string, pairCode: string): void {
        if (this.isOpen) {
            this.hooks.onStatusMessage("sudah terhubung");
            return;
        }
        const cleanUrl = relayUrl.trim() || getDefaultRelayUrl();
        const cleanServer = serverId.trim();
        const cleanCode = pairCode.trim();
        if (!cleanServer) {
            this.hooks.onConnectionState("error", "Server ID wajib diisi");
            return;
        }
        if (!cleanCode) {
            this.hooks.onConnectionState("error", "Pair Code wajib diisi");
            return;
        }
        let wsUrl: string;
        try {
            const parsed = new URL(cleanUrl);
            if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
                throw new Error("URL Relay harus memakai ws:// atau wss://");
            }
            parsed.searchParams.set("role", "web");
            parsed.searchParams.set("serverId", cleanServer);
            parsed.searchParams.set("pairCode", cleanCode);
            wsUrl = parsed.toString();
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Konfigurasi URL relay tidak valid";
            this.hooks.onConnectionState("error", msg);
            return;
        }
        this.pluginOnline = false;
        this.hooks.onPluginOnline(false);
        this.hooks.onConnectionState("connecting", "menghubungkan...");
        try {
            this.socket = new WebSocket(wsUrl);
        } catch (err) {
            this.socket = null;
            const msg = err instanceof Error ? err.message : "gagal membuka WebSocket";
            this.hooks.onConnectionState("error", msg);
            return;
        }
        this.socket.addEventListener("open", () => {
            this.hooks.onConnectionState("connected", "terhubung");
        });
        this.socket.addEventListener("message", this.handleMessage);
        this.socket.addEventListener("error", () => {
            this.hooks.onConnectionState("error", "koneksi error, cek console");
        });
        this.socket.addEventListener("close", (event) => {
            this.pluginOnline = false;
            this.clientId = null;
            this.socket = null;
            this.hooks.onPluginOnline(false);
            this.hooks.onPeersCount(1);
            const reason = event?.reason ? ` (${event.reason})` : "";
            this.hooks.onConnectionState("disconnected", `terputus${reason}`);
        });
    }

    public disconnect(): void {
        if (!this.socket) return;
        this.socket.close();
    }

    public send(type: string, data: Record<string, unknown> = {}): boolean {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            this.hooks.onStatusMessage("belum terhubung");
            return false;
        }
        const requestId =
            typeof crypto?.randomUUID === "function"
                ? `req_${crypto.randomUUID()}`
                : `req_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
        this.socket.send(JSON.stringify({ type, requestId, data }));
        return true;
    }

    public sendLiveBones(
        playerName: string,
        playerUuid: string,
        geometryName: string,
        bones: SerializedBoneTransform[]
    ): boolean {
        return this.send("editor.live.bones", {
            playerName,
            playerUuid,
            geometryName,
            bones,
        });
    }

    private handleMessage = (event: MessageEvent): void => {
        let envelope: RelayEnvelope;
        try {
            envelope = JSON.parse(String(event.data)) as RelayEnvelope;
        } catch {
            return;
        }
        if (envelope.type === "relay.ready") {
            const data = envelope.data || {};
            this.pluginOnline = Boolean(data.pluginOnline);
            this.clientId = typeof data.clientId === "string" ? data.clientId : null;
            this.hooks.onPluginOnline(this.pluginOnline);
            this.hooks.onPeersCount(Number(data.webClients) || 1);
            stripRelayPairCodeFromUrl();
            if (this.pluginOnline) {
                this.hooks.onStatusMessage("siap (plugin online)");
                this.send("server.status.request", {});
                this.send("server.players.request", {});
            } else {
                this.hooks.onStatusMessage("siap (menunggu plugin server)");
            }
            return;
        }
        if (envelope.type === "web.peers") {
            this.hooks.onPeersCount(Number(envelope.data?.webClients) || 1);
            return;
        }
        if (envelope.type === "plugin.connected") {
            this.pluginOnline = true;
            this.hooks.onPluginOnline(true);
            this.hooks.onStatusMessage("plugin online");
            this.send("server.players.request", {});
            return;
        }
        if (envelope.type === "plugin.disconnected") {
            this.pluginOnline = false;
            this.hooks.onPluginOnline(false);
            this.hooks.onStatusMessage("plugin offline");
            return;
        }
        if (envelope.type === "relay.error") {
            const msg = String(envelope.data?.message || envelope.data?.code || "relay error");
            this.hooks.onStatusMessage(msg);
            return;
        }
        if (envelope.type === "from.web") {
            if (envelope.sourceClientId && this.clientId && envelope.sourceClientId === this.clientId) {
                return;
            }
            const peerMsg = envelope.message;
            if (!peerMsg || typeof peerMsg !== "object") return;
            const payload = (peerMsg.data || {}) as RelaySkinPayloadData;
            if (peerMsg.type === "editor.live.bones") {
                this.hooks.onRemoteLiveBones(payload);
            } else if (peerMsg.type === "player.skin.apply") {
                this.hooks.onRemoteSkinApply(payload);
            }
            return;
        }
        if (envelope.type !== "from.plugin" || !envelope.message) {
            return;
        }
        const msg = envelope.message;
        const data = msg.data || {};
        if (msg.type === "relay.error") {
            this.hooks.onStatusMessage(String(data.message || data.code || "plugin error"));
            return;
        }
        if (msg.type === "server.status.response") {
            if (typeof data.onlinePlayers === "number") {
                this.hooks.onStatusMessage(`server online (${data.onlinePlayers} player)`);
            }
            return;
        }
        if (msg.type === "server.players.response") {
            const rawList = Array.isArray(data.players) ? data.players : [];
            const players = rawList
                .map((p) => normalizeRelayPlayer(p, true))
                .filter((p): p is RelayPlayer => p !== null);
            this.hooks.onPlayersList(players);
            this.hooks.onStatusMessage(`${players.length} player online`);
            return;
        }
        if (msg.type === "player.skin.response") {
            const targetClientId = typeof data.targetClientId === "string" ? data.targetClientId : "";
            if (targetClientId && this.clientId && targetClientId !== this.clientId) return;
            this.hooks.onSkinResponse(data as RelaySkinPayloadData);
            return;
        }
        if (msg.type === "player.skin.apply.result") {
            this.hooks.onSkinApplyResult(
                data as { playerName?: string; success?: boolean; live?: boolean; error?: string }
            );
            return;
        }
        if (msg.type === "player.skin.revert.result") {
            this.hooks.onSkinRevertResult(data as { playerName?: string; success?: boolean; error?: string });
            return;
        }
        if (msg.type === "server.event.player_join") {
            const p = normalizeRelayPlayer(data, true);
            if (p) this.hooks.onPlayerJoin(p);
            return;
        }
        if (msg.type === "server.event.player_quit") {
            const p = normalizeRelayPlayer(data, false);
            if (p) this.hooks.onPlayerQuit(p);
            return;
        }
        if (msg.type === "server.event.skin_changed") {
            this.hooks.onSkinChangedEvent(data as { playerName?: string; playerUuid?: string });
        }
    };
}

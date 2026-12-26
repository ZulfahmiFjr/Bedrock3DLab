import type { SerializedBoneTransform } from "./bedrock";

export type RelayConnectionState = "disconnected" | "connecting" | "connected" | "error";

export interface RelayPlayer {
    name: string;
    uuid: string;
    online: boolean;
}

export interface ActiveRelaySkinContext {
    playerName: string;
    playerUuid: string;
    skinId: string;
    skinData: string;
    capeData: string;
    geometryName: string;
    geometryData: string;
    decodedDataUrl: string;
    textureWidth: number;
    textureHeight: number;
    geometryLabel: string;
}

export interface RelaySkinPayloadData {
    playerName?: string;
    playerUuid?: string;
    skinId?: string;
    skinData?: string;
    capeData?: string;
    geometryName?: string;
    geometryData?: string;
    bones?: SerializedBoneTransform[];
    targetClientId?: string;
    syncMode?: string;
    live?: boolean;
    fullSync?: boolean;
    reuseCurrentSkinData?: boolean;
}

export interface RelayEnvelope {
    type: string;
    serverId?: string;
    sourceClientId?: string | null;
    requestId?: string;
    data?: Record<string, unknown>;
    message?: {
        type: string;
        requestId?: string;
        data?: Record<string, unknown>;
    };
}

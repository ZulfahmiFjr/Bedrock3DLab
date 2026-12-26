export interface SampleModelDefinition {
    key: "player" | "boat" | "sniffer";
    json: string;
    texture: string;
    displayName: string;
}

export const SAMPLE_MODELS: Record<SampleModelDefinition["key"], SampleModelDefinition> = {
    player: {
        key: "player",
        json: "./assets/player.json",
        texture: "./assets/player.png",
        displayName: "Player",
    },
    boat: {
        key: "boat",
        json: "./assets/boat.json",
        texture: "./assets/boat.png",
        displayName: "Boat",
    },
    sniffer: {
        key: "sniffer",
        json: "./assets/sniffer.json",
        texture: "./assets/sniffer.png",
        displayName: "Sniffer",
    },
};

export const DEFAULT_PLAYER_GEOMETRY_URL = "./assets/players.json";

export function getRequestedSampleModel(): SampleModelDefinition["key"] | null {
    const params = new URLSearchParams(window.location.search);
    const queryModel = (params.get("model") || params.get("sample") || "").trim().toLowerCase();
    if (queryModel in SAMPLE_MODELS) {
        return queryModel as SampleModelDefinition["key"];
    }
    const pathParts = window.location.pathname.split("/").filter(Boolean);
    const lastPath = pathParts[pathParts.length - 1]?.toLowerCase() || "";
    if (lastPath in SAMPLE_MODELS) {
        return lastPath as SampleModelDefinition["key"];
    }
    return null;
}

export interface DecodedBedrockSkin {
    dataUrl: string;
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
    byteLength: number;
}

export function decodeBase64ToUint8Array(base64: string): Uint8Array {
    const cleanBase64 = String(base64 || "").trim();
    if (!cleanBase64) {
        throw new Error("skinData kosong");
    }
    const binary = atob(cleanBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const slice = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
}

export function detectBedrockSkinSize(byteLength: number): {
    sourceWidth: number;
    sourceHeight: number;
    canvasWidth: number;
    canvasHeight: number;
} {
    if (byteLength === 8192) {
        return { sourceWidth: 64, sourceHeight: 32, canvasWidth: 64, canvasHeight: 64 };
    }
    if (byteLength === 16384) {
        return { sourceWidth: 64, sourceHeight: 64, canvasWidth: 64, canvasHeight: 64 };
    }
    if (byteLength === 32768) {
        return { sourceWidth: 128, sourceHeight: 64, canvasWidth: 128, canvasHeight: 128 };
    }
    if (byteLength === 65536) {
        return { sourceWidth: 128, sourceHeight: 128, canvasWidth: 128, canvasHeight: 128 };
    }
    throw new Error(`Ukuran skinData tidak didukung: ${byteLength} bytes`);
}

export function skinDataBase64ToPngDataUrl(skinDataBase64: string): DecodedBedrockSkin {
    const rgbaBytes = decodeBase64ToUint8Array(skinDataBase64);
    const skinSize = detectBedrockSkinSize(rgbaBytes.byteLength);
    const canvas = document.createElement("canvas");
    canvas.width = skinSize.canvasWidth;
    canvas.height = skinSize.canvasHeight;
    const context = canvas.getContext("2d");
    if (!context) {
        throw new Error("Canvas 2D context tidak tersedia");
    }
    const clamped = new Uint8ClampedArray(rgbaBytes.byteLength);
    clamped.set(rgbaBytes);
    const imageData = new ImageData(clamped, skinSize.sourceWidth, skinSize.sourceHeight);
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

export async function textureDataUrlToRawSkinBase64(dataUrl: string): Promise<string> {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Gagal membaca tekstur PNG untuk skin"));
        image.src = dataUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const context = canvas.getContext("2d");
    if (!context) {
        throw new Error("Canvas 2D context tidak tersedia");
    }
    context.drawImage(img, 0, 0);
    const rgba = context.getImageData(0, 0, img.width, img.height).data;
    const validByteLengths = new Set([8192, 16384, 32768, 65536]);
    if (!validByteLengths.has(rgba.byteLength)) {
        throw new Error(
            `Ukuran tekstur (${img.width}x${img.height}) bukan ukuran skin Bedrock standar (64x32, 64x64, 128x64, atau 128x128)`
        );
    }
    return uint8ArrayToBase64(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength));
}

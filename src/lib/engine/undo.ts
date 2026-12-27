import type { BedrockGeometryDocument, SelectionTarget, Vec3 } from "../types/bedrock";
import { deepClone } from "../bedrock/exporter";

export interface DocumentSnapshot {
    doc: BedrockGeometryDocument;
    activeGeometryIndex: number;
    selection: SelectionTarget | null;
    boneScales: Record<string, Vec3>;
}

export interface UndoEntry {
    label: string;
    before: DocumentSnapshot;
    after: DocumentSnapshot;
}

export function cloneDocumentSnapshot(snapshot: DocumentSnapshot): DocumentSnapshot {
    return deepClone(snapshot);
}

export class UndoHistory {
    private undoStack: UndoEntry[] = [];
    private redoStack: UndoEntry[] = [];
    private maxEntries = 80;

    get undoCount(): number {
        return this.undoStack.length;
    }

    get redoCount(): number {
        return this.redoStack.length;
    }

    push(label: string, before: DocumentSnapshot, after: DocumentSnapshot): void {
        this.undoStack.push({
            label,
            before: cloneDocumentSnapshot(before),
            after: cloneDocumentSnapshot(after),
        });
        if (this.undoStack.length > this.maxEntries) {
            this.undoStack.shift();
        }
        this.redoStack.length = 0;
    }

    undo(): UndoEntry | null {
        const entry = this.undoStack.pop();
        if (!entry) return null;
        this.redoStack.push(entry);
        return entry;
    }

    redo(): UndoEntry | null {
        const entry = this.redoStack.pop();
        if (!entry) return null;
        this.undoStack.push(entry);
        return entry;
    }

    clear(): void {
        this.undoStack.length = 0;
        this.redoStack.length = 0;
    }
}

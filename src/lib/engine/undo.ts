import * as THREE from "three";

export interface TransformSnapshot {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    scale: THREE.Vector3;
}

export interface BoneUndoEntry {
    boneName: string;
    before: TransformSnapshot;
    after: TransformSnapshot;
}

export function cloneTransformSnapshot(obj: THREE.Object3D): TransformSnapshot {
    return {
        position: obj.position.clone(),
        quaternion: obj.quaternion.clone(),
        scale: obj.scale.clone(),
    };
}

export function snapshotsEqual(a: TransformSnapshot, b: TransformSnapshot): boolean {
    return (
        a.position.distanceToSquared(b.position) < 1e-8 &&
        Math.abs(a.quaternion.dot(b.quaternion)) > 1 - 1e-7 &&
        a.scale.distanceToSquared(b.scale) < 1e-8
    );
}

export class UndoHistory {
    private undoStack: BoneUndoEntry[] = [];
    private redoStack: BoneUndoEntry[] = [];
    private maxEntries = 100;

    get undoCount(): number {
        return this.undoStack.length;
    }

    get redoCount(): number {
        return this.redoStack.length;
    }

    push(entry: BoneUndoEntry): void {
        if (snapshotsEqual(entry.before, entry.after)) return;
        this.undoStack.push(entry);
        if (this.undoStack.length > this.maxEntries) {
            this.undoStack.shift();
        }
        this.redoStack.length = 0;
    }

    undo(boneMap: Map<string, THREE.Group>): string | null {
        const entry = this.undoStack.pop();
        if (!entry) return null;
        const obj = boneMap.get(entry.boneName);
        if (!obj) return null;
        obj.position.copy(entry.before.position);
        obj.quaternion.copy(entry.before.quaternion);
        obj.scale.copy(entry.before.scale);
        this.redoStack.push(entry);
        return entry.boneName;
    }

    redo(boneMap: Map<string, THREE.Group>): string | null {
        const entry = this.redoStack.pop();
        if (!entry) return null;
        const obj = boneMap.get(entry.boneName);
        if (!obj) return null;
        obj.position.copy(entry.after.position);
        obj.quaternion.copy(entry.after.quaternion);
        obj.scale.copy(entry.after.scale);
        this.undoStack.push(entry);
        return entry.boneName;
    }

    clear(): void {
        this.undoStack.length = 0;
        this.redoStack.length = 0;
    }
}

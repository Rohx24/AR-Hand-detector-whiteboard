import { create } from "zustand";

export interface Voxel {
    position: [number, number, number];
    color: string;
    id: string; // unique string (e.g. "x,y,z")
}

export const GRID_SIZE = 0.02;

export type ToolMode = "draw" | "erase";

interface AppState {
    voxels: Map<string, Voxel>;
    addVoxel: (position: [number, number, number], color?: string) => void;
    removeVoxel: (position: [number, number, number], radius?: number) => void;
    clearVoxels: () => void;
    activeTool: ToolMode;
    setActiveTool: (tool: ToolMode) => void;
    drawEnabled: boolean;
    setDrawEnabled: (enabled: boolean) => void;
    toggleDrawEnabled: () => void;
    brushSize: number;
    setBrushSize: (size: number) => void;
    primaryBrushId: string;
    secondaryBrushId: string;
    setPrimaryBrushId: (id: string) => void;
    setSecondaryBrushId: (id: string) => void;
}

export const useStore = create<AppState>((set) => ({
    voxels: new Map(),
    activeTool: "draw",
    drawEnabled: false,
    brushSize: 2,
    primaryBrushId: "sky",
    secondaryBrushId: "coral",

    addVoxel: (position, color = "hotpink") =>
        set((state) => {
            // Grid alignment keeps the instancing efficient while still allowing smooth strokes.
            const x = Math.round(position[0] / GRID_SIZE) * GRID_SIZE;
            const y = Math.round(position[1] / GRID_SIZE) * GRID_SIZE;
            const z = Math.round(position[2] / GRID_SIZE) * GRID_SIZE;

            const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;

            if (state.voxels.has(key)) return state;

            const newMap = new Map(state.voxels);
            newMap.set(key, { position: [x, y, z], color, id: key });
            return { voxels: newMap };
        }),

    removeVoxel: (position, radius = 0.1) =>
        set((state) => {
            const newMap = new Map(state.voxels);
            const radiusSq = radius * radius;
            let changed = false;

            for (const [key, voxel] of newMap.entries()) {
                const dx = voxel.position[0] - position[0];
                const dy = voxel.position[1] - position[1];
                const dz = voxel.position[2] - position[2];
                if (dx * dx + dy * dy + dz * dz <= radiusSq) {
                    newMap.delete(key);
                    changed = true;
                }
            }

            return changed ? { voxels: newMap } : state;
        }),

    clearVoxels: () => set({ voxels: new Map() }),
    setActiveTool: (tool) => set({ activeTool: tool }),
    setDrawEnabled: (enabled) => set({ drawEnabled: enabled }),
    toggleDrawEnabled: () =>
        set((state) => ({ drawEnabled: !state.drawEnabled })),
    setBrushSize: (size) =>
        set({ brushSize: Math.min(5, Math.max(1, Math.round(size))) }),
    setPrimaryBrushId: (id) => set({ primaryBrushId: id }),
    setSecondaryBrushId: (id) => set({ secondaryBrushId: id }),
}));

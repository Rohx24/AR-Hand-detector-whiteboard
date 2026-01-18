export interface BrushPreset {
    id: string;
    name: string;
    color: string;
}

export const BRUSHES: BrushPreset[] = [
    { id: "sky", name: "Sky", color: "#1d94c4" },
    { id: "coral", name: "Coral", color: "#e07a3f" },
    { id: "moss", name: "Moss", color: "#2a9d8f" },
    { id: "ink", name: "Ink", color: "#1f2f36" },
];

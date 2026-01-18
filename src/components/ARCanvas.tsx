import { Canvas } from "@react-three/fiber";
import { VoxelWorld } from "./VoxelWorld";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { DrawingController } from "./DrawingController";
import React from "react";

interface ARCanvasProps {
    handResultsRef: React.MutableRefObject<HandLandmarkerResult | null>;
}

export const ARCanvas = ({ handResultsRef }: ARCanvasProps) => {
    return (
        <Canvas
            camera={{ position: [0, 0, 2], fov: 60 }} // Camera should match webcam roughly
            gl={{ alpha: true, antialias: true }} // Transparent background
            dpr={[1, 2]}
        >
            <ambientLight intensity={0.6} color="#ffffff" />
            <pointLight position={[6, 6, 6]} intensity={1.2} color="#b6f4ff" />
            <pointLight position={[-6, -4, 4]} intensity={0.6} color="#ffd4a8" />

            {/* Visualizes drawn blocks */}
            <VoxelWorld />

            {/* Handles logic for drawing */}
            <DrawingController handResultsRef={handResultsRef} />

            {/* Optional controls for debugging 3D space if needed, mainly we want fixed view matching video */}
            {/* <OrbitControls /> */}
        </Canvas>
    );
};

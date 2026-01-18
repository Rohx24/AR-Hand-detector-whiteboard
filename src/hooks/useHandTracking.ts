import { useCallback, useEffect, useState } from "react";
import {
    FilesetResolver,
    HandLandmarker,
} from "@mediapipe/tasks-vision";

export const useHandTracking = () => {
    const [handLandmarker, setHandLandmarker] = useState<HandLandmarker | null>(
        null
    );

    useEffect(() => {
        let landmarker: HandLandmarker | null = null;
        const createHandLandmarker = async () => {
            try {
                const vision = await FilesetResolver.forVisionTasks(
                    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
                );
                landmarker = await HandLandmarker.createFromOptions(vision, {
                    baseOptions: {
                        modelAssetPath: "/models/hand_landmarker.task",
                        delegate: "GPU",
                    },
                    runningMode: "VIDEO",
                    numHands: 2,
                    minHandDetectionConfidence: 0.6,
                    minHandPresenceConfidence: 0.6,
                    minTrackingConfidence: 0.6,
                });
                setHandLandmarker(landmarker);
                console.log("HandLandmarker initialized successfully");
            } catch (error) {
                console.error("Error initializing HandLandmarker:", error);
            }
        };

        createHandLandmarker();

        return () => {
            if (landmarker) {
                landmarker.close();
            }
        };
    }, []);

    const detectHands = useCallback(
        (video: HTMLVideoElement) => {
            if (handLandmarker && video.readyState >= 2) {
                return handLandmarker.detectForVideo(video, performance.now());
            }
            return null;
        },
        [handLandmarker]
    );

    return { handLandmarker, detectHands };
};

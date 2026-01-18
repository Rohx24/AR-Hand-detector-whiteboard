import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { useHandTracking } from "../hooks/useHandTracking";

interface WebcamFeedProps {
    onResults: (results: HandLandmarkerResult) => void;
    videoRef: MutableRefObject<HTMLVideoElement | null>;
    onCameraReady?: () => void;
    onCameraError?: (error: unknown) => void;
}

export const WebcamFeed = ({
    onResults,
    videoRef,
    onCameraReady,
    onCameraError,
}: WebcamFeedProps) => {
    const requestRef = useRef<number>(0);
    const { handLandmarker, detectHands } = useHandTracking();
    const readyCallbackRef = useRef(onCameraReady);
    const errorCallbackRef = useRef(onCameraError);

    useEffect(() => {
        readyCallbackRef.current = onCameraReady;
        errorCallbackRef.current = onCameraError;
    }, [onCameraReady, onCameraError]);

    useEffect(() => {
        let stream: MediaStream | null = null;
        let cancelled = false;
        const startWebcam = async () => {
            try {
                if (videoRef.current?.srcObject) {
                    readyCallbackRef.current?.();
                    return;
                }
                if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: {
                            width: 1280,
                            height: 720,
                            facingMode: "user",
                        },
                        audio: false,
                    });
                    if (cancelled) return;
                    if (videoRef.current) {
                        videoRef.current.srcObject = stream;
                        videoRef.current.onloadedmetadata = () => {
                            videoRef.current?.play();
                            readyCallbackRef.current?.();
                        };
                    }
                }
            } catch (error) {
                console.error("Error accessing webcam:", error);
                errorCallbackRef.current?.(error);
            }
        };

        startWebcam();

        return () => {
            cancelled = true;
            if (stream) {
                stream.getTracks().forEach((track) => track.stop());
            }
        };
    }, [videoRef]);

    const loop = useCallback(() => {
        if (videoRef.current && handLandmarker) {
            const results = detectHands(videoRef.current);
            if (results) {
                onResults(results);
            }
        }
        requestRef.current = requestAnimationFrame(loop);
    }, [detectHands, handLandmarker, onResults, videoRef]);

    useEffect(() => {
        requestRef.current = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(requestRef.current);
    }, [loop]);

    return (
        <video
            ref={videoRef}
            className="camera-feed"
            autoPlay
            playsInline
            muted
        />
    );
};

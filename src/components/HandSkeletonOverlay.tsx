import { useEffect, useRef, type MutableRefObject } from "react";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";

const HAND_CONNECTIONS: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [0, 5],
    [5, 6],
    [6, 7],
    [7, 8],
    [5, 9],
    [9, 10],
    [10, 11],
    [11, 12],
    [9, 13],
    [13, 14],
    [14, 15],
    [15, 16],
    [13, 17],
    [17, 18],
    [18, 19],
    [19, 20],
    [0, 17],
];

interface HandSkeletonOverlayProps {
    handResultsRef: MutableRefObject<HandLandmarkerResult | null>;
    videoRef: MutableRefObject<HTMLVideoElement | null>;
}

export const HandSkeletonOverlay = ({
    handResultsRef,
    videoRef,
}: HandSkeletonOverlayProps) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const updateSize = () => {
            const rect = canvas.getBoundingClientRect();
            sizeRef.current = {
                width: rect.width,
                height: rect.height,
                dpr: window.devicePixelRatio || 1,
            };
        };

        updateSize();

        const observer = new ResizeObserver(updateSize);
        observer.observe(canvas);

        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        let frame = 0;
        const draw = () => {
            const canvas = canvasRef.current;
            if (!canvas) {
                frame = requestAnimationFrame(draw);
                return;
            }

            const ctx = canvas.getContext("2d");
            if (!ctx) {
                frame = requestAnimationFrame(draw);
                return;
            }

            const { width, height, dpr } = sizeRef.current;
            if (width < 1 || height < 1) {
                frame = requestAnimationFrame(draw);
                return;
            }
            const nextWidth = Math.max(1, Math.floor(width * dpr));
            const nextHeight = Math.max(1, Math.floor(height * dpr));

            if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
                canvas.width = nextWidth;
                canvas.height = nextHeight;
            }

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, width, height);

            const results = handResultsRef.current;
            if (!results || !results.landmarks || results.landmarks.length === 0) {
                frame = requestAnimationFrame(draw);
                return;
            }

            const video = videoRef.current;
            const videoWidth = video?.videoWidth || width;
            const videoHeight = video?.videoHeight || height;
            const scale = Math.max(width / videoWidth, height / videoHeight);
            const drawWidth = videoWidth * scale;
            const drawHeight = videoHeight * scale;
            const offsetX = (width - drawWidth) / 2;
            const offsetY = (height - drawHeight) / 2;

            ctx.lineCap = "round";
            ctx.lineJoin = "round";

            results.landmarks.forEach((landmarks, index) => {
                const handedness = results.handedness?.[index]?.[0];
                const handName = handedness?.categoryName === "Left" ? "Left" : "Right";
                const mainColor =
                    handName === "Right" ? "rgba(35, 140, 180, 0.9)" : "rgba(216, 118, 56, 0.9)";
                const glowColor =
                    handName === "Right" ? "rgba(35, 140, 180, 0.18)" : "rgba(216, 118, 56, 0.18)";

                const thumbTip = landmarks[4];
                const indexTip = landmarks[8];
                const indexBase = landmarks[5];
                const pinkyBase = landmarks[17];
                const pinchDist = Math.hypot(
                    thumbTip.x - indexTip.x,
                    thumbTip.y - indexTip.y,
                    thumbTip.z - indexTip.z
                );
                const handSize = Math.max(
                    Math.hypot(
                        indexBase.x - pinkyBase.x,
                        indexBase.y - pinkyBase.y,
                        indexBase.z - pinkyBase.z
                    ),
                    0.02
                );
                const isPinching = pinchDist / handSize < 0.35;

                ctx.lineWidth = 3;
                ctx.strokeStyle = mainColor;
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = 8;

                HAND_CONNECTIONS.forEach(([start, end]) => {
                    const startPoint = landmarks[start];
                    const endPoint = landmarks[end];
                    const x1 = (1 - startPoint.x) * drawWidth + offsetX;
                    const y1 = startPoint.y * drawHeight + offsetY;
                    const x2 = (1 - endPoint.x) * drawWidth + offsetX;
                    const y2 = endPoint.y * drawHeight + offsetY;

                    ctx.beginPath();
                    ctx.moveTo(x1, y1);
                    ctx.lineTo(x2, y2);
                    ctx.stroke();
                });

                ctx.fillStyle = mainColor;
                landmarks.forEach((point, pointIndex) => {
                    const x = (1 - point.x) * drawWidth + offsetX;
                    const y = point.y * drawHeight + offsetY;
                    const radius =
                        pointIndex === 4 || pointIndex === 8 ? 5 : pointIndex === 0 ? 4 : 3;
                    ctx.beginPath();
                    ctx.arc(x, y, radius, 0, Math.PI * 2);
                    ctx.fill();
                });

                if (isPinching) {
                    const pinchX = (1 - indexTip.x) * drawWidth + offsetX;
                    const pinchY = indexTip.y * drawHeight + offsetY;
                    ctx.shadowColor = mainColor;
                    ctx.shadowBlur = 14;
                    ctx.lineWidth = 2;
                    ctx.strokeStyle = mainColor;
                    ctx.beginPath();
                    ctx.arc(pinchX, pinchY, 12, 0, Math.PI * 2);
                    ctx.stroke();
                }
            });

            frame = requestAnimationFrame(draw);
        };

        frame = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(frame);
    }, [handResultsRef, videoRef]);

    return <canvas ref={canvasRef} className="skeleton-layer" />;
};

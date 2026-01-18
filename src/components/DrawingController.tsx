import { useFrame, useThree } from "@react-three/fiber";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { useStore, GRID_SIZE } from "../store";
import { BRUSHES } from "../brushes";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

interface DrawingControllerProps {
    handResultsRef: React.MutableRefObject<HandLandmarkerResult | null>;
}

export const DrawingController = ({ handResultsRef }: DrawingControllerProps) => {
    const addVoxel = useStore((state) => state.addVoxel);
    const removeVoxel = useStore((state) => state.removeVoxel);
    const activeTool = useStore((state) => state.activeTool);
    const drawEnabled = useStore((state) => state.drawEnabled);
    const brushSize = useStore((state) => state.brushSize);
    const primaryBrushId = useStore((state) => state.primaryBrushId);
    const secondaryBrushId = useStore((state) => state.secondaryBrushId);
    const setDrawEnabled = useStore((state) => state.setDrawEnabled);
    const setActiveTool = useStore((state) => state.setActiveTool);
    const { camera } = useThree();

    const raycaster = useMemo(() => new THREE.Raycaster(), []);
    const drawPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), []);
    const ndc = useMemo(() => new THREE.Vector2(), []);
    const tempVec = useMemo(() => new THREE.Vector3(), []);
    const strokeVec = useMemo(() => new THREE.Vector3(), []);
    const middleVec = useMemo(() => new THREE.Vector3(), []);
    const palmVecA = useMemo(() => new THREE.Vector3(), []);
    const palmVecB = useMemo(() => new THREE.Vector3(), []);

    const lastIndexPositions = useRef<{
        Left: THREE.Vector3 | null;
        Right: THREE.Vector3 | null;
    }>({ Left: null, Right: null });
    const lastIndexStrokes = useRef<{
        Left: THREE.Vector3 | null;
        Right: THREE.Vector3 | null;
    }>({ Left: null, Right: null });
    const lastMiddlePositions = useRef<THREE.Vector3 | null>(null);
    const lastMiddleStrokes = useRef<THREE.Vector3 | null>(null);
    const lastPalmPosition = useRef<THREE.Vector3 | null>(null);
    const lastPalmStroke = useRef<THREE.Vector3 | null>(null);
    const lastPinchState = useRef({ Left: false, Right: false });
    const drawEnabledRef = useRef(drawEnabled);
    const lastToolRef = useRef(activeTool);

    const PINCH_ON_RATIO = 0.34;
    const PINCH_OFF_RATIO = 0.44;
    const SMOOTHING = 0.35;
    const PALM_SMOOTHING = 0.28;
    const MIN_DRAW_DISTANCE = 0.01;
    const ERASE_PRECISE_RADIUS = 0.06;
    const ERASE_SWIPE_RADIUS = 0.14;
    const DEPTH_SCALE = 1.2;
    const DEPTH_CLAMP = 0.45;
    const STROKE_STEP = 0.012;
    const ERASE_STEP = 0.016;
    const PALM_MIN_DISTANCE = 0.012;
    const PALM_INDICES = [0, 5, 9, 13, 17];
    const INDEX_EXTEND_DELTA = 0.012;
    const MIDDLE_EXTEND_DELTA = 0.012;
    const RING_EXTEND_DELTA = 0.012;

    const brushPalette = useMemo(
        () => new Map(BRUSHES.map((brush) => [brush.id, brush.color])),
        []
    );
    const primaryColor = brushPalette.get(primaryBrushId) ?? "#1d94c4";
    const secondaryColor = brushPalette.get(secondaryBrushId) ?? "#e07a3f";
    const brushRadius = useMemo(() => GRID_SIZE * (brushSize + 0.5), [brushSize]);
    const brushOffsets = useMemo(() => {
        const offsets: Array<[number, number, number]> = [];
        const radiusSq = brushRadius * brushRadius;
        for (let x = -brushRadius; x <= brushRadius; x += GRID_SIZE) {
            for (let y = -brushRadius; y <= brushRadius; y += GRID_SIZE) {
                if (x * x + y * y <= radiusSq) {
                    offsets.push([x, y, 0]);
                }
            }
        }
        return offsets;
    }, [brushRadius]);

    useEffect(() => {
        drawEnabledRef.current = drawEnabled;
    }, [drawEnabled]);

    useEffect(() => {
        if (lastToolRef.current !== activeTool) {
            lastIndexStrokes.current.Right = null;
            lastMiddleStrokes.current = null;
            lastToolRef.current = activeTool;
        }
    }, [activeTool]);

    const getWorldPoint = (x: number, y: number, z: number, out: THREE.Vector3) => {
        const xNdc = (1 - x) * 2 - 1;
        const yNdc = (1 - y) * 2 - 1;
        const targetZ = THREE.MathUtils.clamp(
            -z * DEPTH_SCALE,
            -DEPTH_CLAMP,
            DEPTH_CLAMP
        );
        ndc.set(xNdc, yNdc);
        raycaster.setFromCamera(ndc, camera);
        drawPlane.constant = -targetZ;
        return raycaster.ray.intersectPlane(drawPlane, out);
    };

    const applyStroke = (
        from: THREE.Vector3 | null,
        to: THREE.Vector3,
        step: number,
        applyPoint: (point: THREE.Vector3) => void
    ) => {
        if (!from) {
            applyPoint(to);
            return;
        }

        const distance = from.distanceTo(to);
        if (distance < step) {
            applyPoint(to);
            return;
        }

        const steps = Math.max(1, Math.ceil(distance / step));
        for (let i = 1; i <= steps; i += 1) {
            const point = strokeVec.copy(from).lerp(to, i / steps);
            applyPoint(point);
        }
    };

    const applyBrush = (point: THREE.Vector3, color: string) => {
        if (brushOffsets.length === 0) {
            addVoxel([point.x, point.y, point.z], color);
            return;
        }
        brushOffsets.forEach(([ox, oy, oz]) => {
            addVoxel([point.x + ox, point.y + oy, point.z + oz], color);
        });
    };

    useFrame(() => {
        const handResults = handResultsRef.current;
        if (!handResults || !handResults.landmarks || handResults.landmarks.length === 0) {
            lastIndexPositions.current.Left = null;
            lastIndexPositions.current.Right = null;
            lastIndexStrokes.current.Left = null;
            lastIndexStrokes.current.Right = null;
            lastPalmPosition.current = null;
            lastPalmStroke.current = null;
            lastPinchState.current.Left = false;
            lastPinchState.current.Right = false;
            return;
        }

        const seenHands = { Left: false, Right: false };

        // Iterate over detected hands
        handResults.landmarks.forEach((landmarks, index) => {
            const handedness = handResults.handedness?.[index]?.[0];
            const handName = handedness?.categoryName === "Left" ? "Left" : "Right";
            seenHands[handName] = true;

            const thumbTip = landmarks[4];
            const indexTip = landmarks[8];
            const indexBase = landmarks[5];
            const pinkyBase = landmarks[17];
            const indexPip = landmarks[6];
            const middleTip = landmarks[12];
            const middlePip = landmarks[10];
            const ringTip = landmarks[16];
            const ringPip = landmarks[14];

            const dx = thumbTip.x - indexTip.x;
            const dy = thumbTip.y - indexTip.y;
            const dz = thumbTip.z - indexTip.z;
            const pinchDistance = Math.sqrt(dx * dx + dy * dy + dz * dz);

            const handSize = Math.max(
                Math.hypot(
                    indexBase.x - pinkyBase.x,
                    indexBase.y - pinkyBase.y,
                    indexBase.z - pinkyBase.z
                ),
                0.02
            );
            const pinchRatio = pinchDistance / handSize;
            const wasPinching = lastPinchState.current[handName];
            let isPinching = wasPinching;
            if (wasPinching) {
                if (pinchRatio > PINCH_OFF_RATIO) {
                    isPinching = false;
                }
            } else if (pinchRatio < PINCH_ON_RATIO) {
                isPinching = true;
            }
            const pinchStarted = isPinching && !wasPinching;
            lastPinchState.current[handName] = isPinching;

            if (handName === "Right" && pinchStarted) {
                const nextEnabled = !drawEnabledRef.current;
                drawEnabledRef.current = nextEnabled;
                setDrawEnabled(nextEnabled);
                if (nextEnabled) {
                    setActiveTool("draw");
                }
                lastIndexPositions.current.Right = null;
                lastIndexStrokes.current.Right = null;
                lastMiddlePositions.current = null;
                lastMiddleStrokes.current = null;
            }

            if (handName === "Right") {
                const indexExtended =
                    indexTip.y < indexPip.y - INDEX_EXTEND_DELTA;
                const middleExtended =
                    middleTip.y < middlePip.y - MIDDLE_EXTEND_DELTA;

                if (!drawEnabledRef.current || isPinching) {
                    lastIndexStrokes.current.Right = null;
                    lastMiddleStrokes.current = null;
                    return;
                }

                if (activeTool === "erase") {
                    if (!indexExtended) {
                        lastIndexStrokes.current.Right = null;
                        return;
                    }

                    const intersection = getWorldPoint(
                        indexTip.x,
                        indexTip.y,
                        indexTip.z,
                        tempVec
                    );
                    if (!intersection) return;

                    const lastPos = lastIndexPositions.current.Right;
                    if (!lastPos) {
                        lastIndexPositions.current.Right = tempVec.clone();
                    } else {
                        lastPos.lerp(tempVec, SMOOTHING);
                    }

                    const smoothed = lastIndexPositions.current.Right ?? tempVec;
                    const lastStroke = lastIndexStrokes.current.Right;
                    applyStroke(lastStroke, smoothed, ERASE_STEP, (point) => {
                        removeVoxel([point.x, point.y, point.z], ERASE_PRECISE_RADIUS);
                    });
                    lastIndexStrokes.current.Right = smoothed.clone();
                    return;
                }

                if (!indexExtended && !middleExtended) {
                    lastIndexStrokes.current.Right = null;
                    lastMiddleStrokes.current = null;
                    return;
                }

                if (indexExtended) {
                    const intersection = getWorldPoint(
                        indexTip.x,
                        indexTip.y,
                        indexTip.z,
                        tempVec
                    );
                    if (!intersection) return;

                    const lastPos = lastIndexPositions.current.Right;
                    if (!lastPos) {
                        lastIndexPositions.current.Right = tempVec.clone();
                    } else {
                        lastPos.lerp(tempVec, SMOOTHING);
                    }

                    const smoothed = lastIndexPositions.current.Right ?? tempVec;
                    const lastStroke = lastIndexStrokes.current.Right;
                    if (!lastStroke || lastStroke.distanceTo(smoothed) >= MIN_DRAW_DISTANCE) {
                        applyStroke(lastStroke, smoothed, STROKE_STEP, (point) => {
                            applyBrush(point, primaryColor);
                        });
                        lastIndexStrokes.current.Right = smoothed.clone();
                    }
                } else {
                    lastIndexStrokes.current.Right = null;
                    lastIndexPositions.current.Right = null;
                }

                if (middleExtended) {
                    const middleIntersection = getWorldPoint(
                        middleTip.x,
                        middleTip.y,
                        middleTip.z,
                        middleVec
                    );
                    if (!middleIntersection) return;

                    const lastMiddle = lastMiddlePositions.current;
                    if (!lastMiddle) {
                        lastMiddlePositions.current = middleVec.clone();
                    } else {
                        lastMiddle.lerp(middleVec, SMOOTHING);
                    }

                    const smoothedMiddle = lastMiddlePositions.current ?? middleVec;
                    const lastMiddleStroke = lastMiddleStrokes.current;
                    applyStroke(lastMiddleStroke, smoothedMiddle, STROKE_STEP, (point) => {
                        applyBrush(point, secondaryColor);
                    });
                    lastMiddleStrokes.current = smoothedMiddle.clone();
                } else {
                    lastMiddlePositions.current = null;
                    lastMiddleStrokes.current = null;
                }
                return;
            }

            if (handName === "Left") {
                const indexExtended =
                    indexTip.y < indexPip.y - INDEX_EXTEND_DELTA;
                const middleExtended =
                    middleTip.y < middlePip.y - MIDDLE_EXTEND_DELTA;
                const ringExtended =
                    ringTip.y < ringPip.y - RING_EXTEND_DELTA;
                const isPointing = indexExtended && !middleExtended && !ringExtended;

                if (isPointing) {
                    const intersection = getWorldPoint(
                        indexTip.x,
                        indexTip.y,
                        indexTip.z,
                        tempVec
                    );
                    if (!intersection) return;

                    const lastPos = lastIndexPositions.current.Left;
                    if (!lastPos) {
                        lastIndexPositions.current.Left = tempVec.clone();
                    } else {
                        lastPos.lerp(tempVec, SMOOTHING);
                    }

                    const smoothed = lastIndexPositions.current.Left ?? tempVec;
                    const lastStroke = lastIndexStrokes.current.Left;
                    applyStroke(lastStroke, smoothed, ERASE_STEP, (point) => {
                        removeVoxel([point.x, point.y, point.z], ERASE_PRECISE_RADIUS);
                    });
                    lastIndexStrokes.current.Left = smoothed.clone();
                    lastPalmPosition.current = null;
                    lastPalmStroke.current = null;
                    return;
                }

                lastIndexPositions.current.Left = null;
                lastIndexStrokes.current.Left = null;
                let palmX = 0;
                let palmY = 0;
                let palmZ = 0;
                PALM_INDICES.forEach((palmIndex) => {
                    const point = landmarks[palmIndex];
                    palmX += point.x;
                    palmY += point.y;
                    palmZ += point.z;
                });
                palmX /= PALM_INDICES.length;
                palmY /= PALM_INDICES.length;
                palmZ /= PALM_INDICES.length;

                const intersection = getWorldPoint(palmX, palmY, palmZ, tempVec);
                if (!intersection) return;

                const lastPalm = lastPalmPosition.current;
                if (!lastPalm) {
                    lastPalmPosition.current = tempVec.clone();
                } else {
                    lastPalm.lerp(tempVec, PALM_SMOOTHING);
                }

                const smoothedPalm = lastPalmPosition.current ?? tempVec;
                const lastStroke = lastPalmStroke.current;
                if (lastStroke && lastStroke.distanceTo(smoothedPalm) < PALM_MIN_DISTANCE) {
                    return;
                }

                const palmEdgeA = getWorldPoint(
                    indexBase.x,
                    indexBase.y,
                    indexBase.z,
                    palmVecA
                );
                const palmEdgeB = getWorldPoint(
                    pinkyBase.x,
                    pinkyBase.y,
                    pinkyBase.z,
                    palmVecB
                );
                const palmWidth = palmEdgeA && palmEdgeB ? palmVecA.distanceTo(palmVecB) : 0;
                const swipeRadius = palmWidth
                    ? THREE.MathUtils.clamp(palmWidth * 0.75, 0.08, 0.22)
                    : ERASE_SWIPE_RADIUS;

                applyStroke(lastStroke, smoothedPalm, ERASE_STEP, (point) => {
                    removeVoxel([point.x, point.y, point.z], swipeRadius);
                });
                lastPalmStroke.current = smoothedPalm.clone();
            }
        });

        if (!seenHands.Right) {
            lastIndexPositions.current.Right = null;
            lastIndexStrokes.current.Right = null;
            lastMiddlePositions.current = null;
            lastMiddleStrokes.current = null;
            lastPinchState.current.Right = false;
        }

        if (!seenHands.Left) {
            lastIndexPositions.current.Left = null;
            lastIndexStrokes.current.Left = null;
            lastPalmPosition.current = null;
            lastPalmStroke.current = null;
            lastPinchState.current.Left = false;
        }
    });

    return null;
};

import { useEffect, useRef, useCallback, useState, type CSSProperties } from "react";
import { WebcamFeed } from "./components/WebcamFeed";
import { ARCanvas } from "./components/ARCanvas";
import { HandSkeletonOverlay } from "./components/HandSkeletonOverlay";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { useStore, type ToolMode } from "./store";
import { BRUSHES } from "./brushes";

function App() {
    const handResultsRef = useRef<HandLandmarkerResult | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [handCount, setHandCount] = useState(0);
    const [showGuide, setShowGuide] = useState(true);
    const [cameraReady, setCameraReady] = useState(false);
    const [cameraError, setCameraError] = useState(false);
    const lastUiUpdateRef = useRef(0);
    const lastCountRef = useRef(0);
    const lastValidResultsRef = useRef<HandLandmarkerResult | null>(null);
    const lastSeenTimeRef = useRef(0);
    const clearVoxels = useStore((state) => state.clearVoxels);
    const activeTool = useStore((state) => state.activeTool);
    const setActiveTool = useStore((state) => state.setActiveTool);
    const drawEnabled = useStore((state) => state.drawEnabled);
    const brushSize = useStore((state) => state.brushSize);
    const setBrushSize = useStore((state) => state.setBrushSize);
    const primaryBrushId = useStore((state) => state.primaryBrushId);
    const secondaryBrushId = useStore((state) => state.secondaryBrushId);
    const setPrimaryBrushId = useStore((state) => state.setPrimaryBrushId);
    const setSecondaryBrushId = useStore((state) => state.setSecondaryBrushId);
    const cursorRef = useRef<HTMLDivElement | null>(null);
    const cursorPosRef = useRef({ x: 0, y: 0, ready: false });
    const toolRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const hoverToolRef = useRef<string | null>(null);
    const hoverStartRef = useRef<number | null>(null);
    const lastHoverUiRef = useRef(0);
    const hoveredToolRef = useRef<string | null>(null);
    const [hoveredTool, setHoveredTool] = useState<string | null>(null);
    const [hoverProgress, setHoverProgress] = useState(0);

    const handleHoverSelect = useCallback(
        (id: string) => {
            if (id === "clear") {
                clearVoxels();
                return;
            }
            if (id === "draw" || id === "erase") {
                setActiveTool(id as ToolMode);
                return;
            }
            if (id.startsWith("primary:")) {
                setPrimaryBrushId(id.replace("primary:", ""));
                return;
            }
            if (id.startsWith("secondary:")) {
                setSecondaryBrushId(id.replace("secondary:", ""));
                return;
            }
            if (id.startsWith("size:")) {
                const value = Number(id.replace("size:", ""));
                if (!Number.isNaN(value)) {
                    setBrushSize(value);
                }
            }
        },
        [
            clearVoxels,
            setActiveTool,
            setBrushSize,
            setPrimaryBrushId,
            setSecondaryBrushId,
        ]
    );

    const handleResults = useCallback((results: HandLandmarkerResult) => {
        const now = performance.now();
        const count = results.landmarks?.length ?? 0;
        if (count > 0) {
            lastValidResultsRef.current = results;
            lastSeenTimeRef.current = now;
            handResultsRef.current = results;
        } else if (
            lastValidResultsRef.current &&
            now - lastSeenTimeRef.current < 240
        ) {
            handResultsRef.current = lastValidResultsRef.current;
        } else {
            handResultsRef.current = results;
        }

        const displayCount = handResultsRef.current?.landmarks?.length ?? 0;
        if (
            displayCount !== lastCountRef.current ||
            now - lastUiUpdateRef.current > 300
        ) {
            lastCountRef.current = displayCount;
            lastUiUpdateRef.current = now;
            setHandCount(displayCount);
        }
    }, []);

    useEffect(() => {
        let frame = 0;
        const updateCursor = () => {
            const cursor = cursorRef.current;
            if (!cursor) {
                frame = requestAnimationFrame(updateCursor);
                return;
            }

            const results = handResultsRef.current;
            if (!results || !results.landmarks || results.landmarks.length === 0) {
                cursor.style.opacity = "0";
                cursorPosRef.current.ready = false;
                hoverToolRef.current = null;
                hoverStartRef.current = null;
                if (hoveredToolRef.current !== null) {
                    hoveredToolRef.current = null;
                    setHoveredTool(null);
                    setHoverProgress(0);
                }
                frame = requestAnimationFrame(updateCursor);
                return;
            }

            let targetIndex = 0;
            const handedness = results.handedness ?? [];
            const rightIndex = handedness.findIndex(
                (entry) => entry?.[0]?.categoryName === "Right"
            );
            if (rightIndex >= 0) {
                targetIndex = rightIndex;
            }

            const landmarks = results.landmarks[targetIndex];
            const indexTip = landmarks[8];

            const root = document.getElementById("root");
            const rootRect = root?.getBoundingClientRect();
            const width = rootRect?.width ?? window.innerWidth;
            const height = rootRect?.height ?? window.innerHeight;
            const rootLeft = rootRect?.left ?? 0;
            const rootTop = rootRect?.top ?? 0;
            const video = videoRef.current;
            const videoWidth = video?.videoWidth || width;
            const videoHeight = video?.videoHeight || height;
            const scale = Math.max(width / videoWidth, height / videoHeight);
            const drawWidth = videoWidth * scale;
            const drawHeight = videoHeight * scale;
            const offsetX = (width - drawWidth) / 2;
            const offsetY = (height - drawHeight) / 2;

            const cursorX = (1 - indexTip.x) * drawWidth + offsetX;
            const cursorY = indexTip.y * drawHeight + offsetY;

            const smooth = 0.35;
            if (!cursorPosRef.current.ready) {
                cursorPosRef.current.x = cursorX;
                cursorPosRef.current.y = cursorY;
                cursorPosRef.current.ready = true;
            } else {
                cursorPosRef.current.x +=
                    (cursorX - cursorPosRef.current.x) * smooth;
                cursorPosRef.current.y +=
                    (cursorY - cursorPosRef.current.y) * smooth;
            }

            const displayX = cursorPosRef.current.x;
            const displayY = cursorPosRef.current.y;
            const cursorViewportX = displayX + rootLeft;
            const cursorViewportY = displayY + rootTop;

            cursor.style.opacity = "1";
            cursor.style.transform = `translate3d(${displayX - 9}px, ${displayY - 9}px, 0)`;

            const padding = 18;
            const stickyPadding = 28;
            let hovered: string | null = null;
            const stickyTool = hoverToolRef.current;
            if (stickyTool) {
                const stickyElement = toolRefs.current[stickyTool];
                if (stickyElement) {
                    const rect = stickyElement.getBoundingClientRect();
                    if (
                        cursorViewportX >= rect.left - stickyPadding &&
                        cursorViewportX <= rect.right + stickyPadding &&
                        cursorViewportY >= rect.top - stickyPadding &&
                        cursorViewportY <= rect.bottom + stickyPadding
                    ) {
                        hovered = stickyTool;
                    }
                }
            }

            if (!hovered) {
                for (const [toolId, element] of Object.entries(toolRefs.current)) {
                    if (!element) continue;
                    const rect = element.getBoundingClientRect();
                    if (
                        cursorViewportX >= rect.left - padding &&
                        cursorViewportX <= rect.right + padding &&
                        cursorViewportY >= rect.top - padding &&
                        cursorViewportY <= rect.bottom + padding
                    ) {
                        hovered = toolId;
                        break;
                    }
                }
            }

            const now = performance.now();
            if (!hovered) {
                hoverToolRef.current = null;
                hoverStartRef.current = null;
                if (hoveredToolRef.current !== null && now - lastHoverUiRef.current > 80) {
                    hoveredToolRef.current = null;
                    setHoveredTool(null);
                    setHoverProgress(0);
                    lastHoverUiRef.current = now;
                }
            } else {
                if (hovered !== hoverToolRef.current) {
                    hoverToolRef.current = hovered;
                    hoverStartRef.current = now;
                }
                const start = hoverStartRef.current ?? now;
                const progress = Math.min(1, (now - start) / 2000);
                if (now - lastHoverUiRef.current > 80) {
                    hoveredToolRef.current = hovered;
                    setHoveredTool(hovered);
                    setHoverProgress(progress);
                    lastHoverUiRef.current = now;
                }
                if (progress >= 1) {
                    handleHoverSelect(hovered);
                    hoverToolRef.current = null;
                    hoverStartRef.current = null;
                    hoveredToolRef.current = null;
                    setHoveredTool(null);
                    setHoverProgress(0);
                }
            }

            frame = requestAnimationFrame(updateCursor);
        };

        frame = requestAnimationFrame(updateCursor);
        return () => cancelAnimationFrame(frame);
    }, [handleHoverSelect, videoRef]);

    const tools = [
        { id: "draw", label: "Draw", hint: "Right index draw" },
        { id: "erase", label: "Erase", hint: "Right index erase" },
        { id: "clear", label: "Clear", hint: "Hold to reset" },
    ];

    const thicknessPresets = [1, 2, 3, 4, 5];

    return (
        <div className="app">
            <WebcamFeed
                onResults={handleResults}
                videoRef={videoRef}
                onCameraReady={() => setCameraReady(true)}
                onCameraError={() => setCameraError(true)}
            />

            <div className="canvas-backdrop" />

            <HandSkeletonOverlay
                handResultsRef={handResultsRef}
                videoRef={videoRef}
            />

            <div className="ar-layer">
                <ARCanvas handResultsRef={handResultsRef} />
            </div>

            <div className="ui-layer">
                <div className="top-bar">
                    <div className="brand">
                        AirTrace Studio
                        <span className="brand-tag">live hand sketch</span>
                    </div>
                    <div
                        className={`status-pill ${
                            handCount > 0 ? "status-active" : ""
                        }`}
                    >
                        <span className="status-dot" />
                        {cameraError
                            ? "Camera blocked"
                            : cameraReady
                            ? `${
                                  handCount > 0
                                      ? `${handCount} hand${handCount > 1 ? "s" : ""} tracked`
                                      : "Show your hands"
                              } · ${drawEnabled ? "Draw mode on" : "Draw mode off"}`
                            : "Requesting camera"}
                    </div>
                </div>

                <div className={`guide-panel ${showGuide ? "" : "guide-hidden"}`}>
                    <div className="guide-header">
                        <h2>Draw in mid air</h2>
                        <p>
                            Right pinch toggles draw mode. Left palm swipe erases,
                            left pinch erases precisely.
                        </p>
                    </div>
                    <ol className="guide-steps">
                        <li>Allow camera access and keep your hands in frame.</li>
                        <li>Pinch right thumb + index to toggle draw mode.</li>
                        <li>Trace with your right index finger (no pinch).</li>
                        <li>Swipe your left palm to erase, use left index for precision.</li>
                        <li>Lift your right middle finger for a second brush.</li>
                        <li>Hover over the tool tray for 2 seconds to switch tools.</li>
                    </ol>
                    <div className="guide-actions">
                        <button
                            className="primary-button"
                            onClick={() => setShowGuide(false)}
                        >
                            Got it
                        </button>
                        <button
                            className="ghost-button"
                            onClick={() => clearVoxels()}
                        >
                            Clear canvas
                        </button>
                    </div>
                </div>

                <div className="tool-dock">
                    <div className="tool-title">Right-hand tool</div>
                    <div className="tool-subtitle">
                        Hover for 2 seconds · Right pinch toggles draw
                    </div>
                    <div className="tool-list">
                        {tools.map((tool) => {
                            const isActive =
                                tool.id !== "clear" && activeTool === tool.id;
                            const isHovering = hoveredTool === tool.id;
                            return (
                                <button
                                    key={tool.id}
                                    ref={(element) => {
                                        toolRefs.current[tool.id] = element;
                                    }}
                                    className={`tool-button ${
                                        isActive ? "tool-active" : ""
                                    } ${isHovering ? "tool-hovered" : ""}`}
                                    style={
                                        isHovering
                                            ? ({
                                                  "--progress": hoverProgress,
                                              } as CSSProperties)
                                            : undefined
                                    }
                                >
                                    <span className="tool-label">
                                        {tool.label}
                                    </span>
                                    <span className="tool-hint">
                                        {tool.hint}
                                    </span>
                                    <span className="tool-progress" />
                                </button>
                            );
                        })}
                    </div>
                    <div className="brush-section">
                        <div className="brush-title">Primary brush</div>
                        <div className="brush-row">
                            {BRUSHES.map((brush) => {
                                const id = `primary:${brush.id}`;
                                const isActive = primaryBrushId === brush.id;
                                const isHovering = hoveredTool === id;
                                return (
                                    <button
                                        key={id}
                                        ref={(element) => {
                                            toolRefs.current[id] = element;
                                        }}
                                        className={`brush-swatch ${
                                            isActive ? "brush-active" : ""
                                        } ${isHovering ? "brush-hovered" : ""}`}
                                        style={
                                            isHovering
                                                ? ({
                                                      background: brush.color,
                                                      "--progress": hoverProgress,
                                                  } as CSSProperties)
                                                : { background: brush.color }
                                        }
                                        title={brush.name}
                                    >
                                        <span className="swatch-progress" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="brush-section">
                        <div className="brush-title">Secondary brush</div>
                        <div className="brush-note">Lift middle finger to draw</div>
                        <div className="brush-row">
                            {BRUSHES.map((brush) => {
                                const id = `secondary:${brush.id}`;
                                const isActive = secondaryBrushId === brush.id;
                                const isHovering = hoveredTool === id;
                                return (
                                    <button
                                        key={id}
                                        ref={(element) => {
                                            toolRefs.current[id] = element;
                                        }}
                                        className={`brush-swatch ${
                                            isActive ? "brush-active" : ""
                                        } ${isHovering ? "brush-hovered" : ""}`}
                                        style={
                                            isHovering
                                                ? ({
                                                      background: brush.color,
                                                      "--progress": hoverProgress,
                                                  } as CSSProperties)
                                                : { background: brush.color }
                                        }
                                        title={brush.name}
                                    >
                                        <span className="swatch-progress" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="brush-section">
                        <div className="brush-title">Thickness</div>
                        <div className="thickness-meter">
                            <input
                                className="thickness-slider"
                                type="range"
                                min={1}
                                max={5}
                                step={1}
                                value={brushSize}
                                onChange={(event) =>
                                    setBrushSize(Number(event.target.value))
                                }
                            />
                            <div className="thickness-value">{brushSize}</div>
                        </div>
                        <div className="thickness-presets">
                            {thicknessPresets.map((size) => {
                                const id = `size:${size}`;
                                const isActive = brushSize === size;
                                const isHovering = hoveredTool === id;
                                return (
                                    <button
                                        key={id}
                                        ref={(element) => {
                                            toolRefs.current[id] = element;
                                        }}
                                        className={`thickness-chip ${
                                            isActive ? "chip-active" : ""
                                        } ${isHovering ? "chip-hovered" : ""}`}
                                        style={
                                            isHovering
                                                ? ({
                                                      "--progress": hoverProgress,
                                                  } as CSSProperties)
                                                : undefined
                                        }
                                    >
                                        {size}
                                        <span className="chip-progress" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="quick-actions">
                    <button
                        className="ghost-button"
                        onClick={() => setShowGuide((prev) => !prev)}
                    >
                        {showGuide ? "Hide guide" : "Show guide"}
                    </button>
                </div>

                <div ref={cursorRef} className="hand-cursor" />
            </div>
        </div>
    );
}

export default App;

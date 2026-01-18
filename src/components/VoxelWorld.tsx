import { useMemo, useRef, useLayoutEffect } from "react";
import * as THREE from "three";
import { useStore } from "../store";

const tempObject = new THREE.Object3D();
const tempColor = new THREE.Color();

export const VoxelWorld = () => {
    const voxels = useStore((state) => state.voxels);
    const meshRef = useRef<THREE.InstancedMesh>(null);

    // We convert the Map to an array for rendering
    // Ideally, we optimize this to not recreate array effectively every frame if data changes often.
    // But for simple drawing, it's okay.
    const voxelArray = useMemo(() => Array.from(voxels.values()), [voxels]);

    useLayoutEffect(() => {
        if (!meshRef.current) return;

        // Update the instance mesh
        meshRef.current.count = voxelArray.length;

        voxelArray.forEach((voxel, i) => {
            const { position, color } = voxel;
            tempObject.position.set(position[0], position[1], position[2]);
            tempObject.updateMatrix();
            meshRef.current!.setMatrixAt(i, tempObject.matrix);
            meshRef.current!.setColorAt(i, tempColor.set(color));
        });

        meshRef.current.instanceMatrix.needsUpdate = true;
        if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;

    }, [voxelArray]); // render when voxels change

    return (
        <instancedMesh
            ref={meshRef}
            args={[undefined, undefined, 10000]} // limit to 10k blocks for now
        >
            <sphereGeometry args={[0.02, 16, 16]} />
            <meshStandardMaterial
                vertexColors
                roughness={0.35}
                metalness={0.1}
                emissive="#1b7e9f"
                emissiveIntensity={0.25}
            />
        </instancedMesh>
    );
};

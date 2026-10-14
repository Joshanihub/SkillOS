"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * ThreeHero.tsx
 *
 * Dynamic 3D Atlas: Live pulsing skill, evidence, and delivery nodes.
 * Features organic breathing animations, pulsing marker halos, and smooth floating dynamics.
 */
export function ThreeHero() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0, 13);

    const atlas = new THREE.Group();
    scene.add(atlas);

    // Node configurations: coordinates [x, y, z]
    const initialPoints = [
      [-3.5, 1.8, 0],
      [0, 0, 0.7],
      [3.5, -1.4, 0],
      [-1.6, -2.8, -0.5],
      [2.1, 2.8, -0.4],
    ] as const;

    const colors = [0xe8601f, 0x3b82f6, 0x171512, 0xe8601f, 0x3b82f6];
    const baseScales = [0.38, 0.72, 0.42, 0.36, 0.4];

    const nodes: Array<{
      mesh: THREE.Mesh;
      baseX: number;
      baseY: number;
      baseZ: number;
      baseScale: number;
      material: THREE.MeshBasicMaterial;
    }> = [];

    initialPoints.forEach(([x, y, z], index) => {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[index],
        transparent: true,
        opacity: 0.85,
        wireframe: index === 1,
      });

      const geom = new THREE.IcosahedronGeometry(baseScales[index], index === 1 ? 2 : 1);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(x, y, z);
      atlas.add(mesh);

      // Add a subtle outer glow halo for key specialist nodes
      if (index === 0 || index === 1 || index === 2) {
        const haloGeom = new THREE.IcosahedronGeometry(baseScales[index] * 1.35, 1);
        const haloMat = new THREE.MeshBasicMaterial({
          color: colors[index],
          transparent: true,
          opacity: 0.18,
          wireframe: true,
        });
        const haloMesh = new THREE.Mesh(haloGeom, haloMat);
        mesh.add(haloMesh);
      }

      nodes.push({
        mesh,
        baseX: x,
        baseY: y,
        baseZ: z,
        baseScale: baseScales[index],
        material: mat,
      });
    });

    // Edges connecting the nodes
    const edgePairs: [number, number][] = [
      [0, 1],
      [1, 2],
      [1, 3],
      [1, 4],
      [0, 3],
      [2, 4],
    ];

    const linePositions = new Float32Array(edgePairs.length * 6);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));

    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x8d857a,
      transparent: true,
      opacity: 0.38,
    });
    const lineSegments = new THREE.LineSegments(lineGeometry, lineMaterial);
    atlas.add(lineSegments);

    const updateLines = () => {
      let offset = 0;
      for (const [a, b] of edgePairs) {
        const posA = nodes[a].mesh.position;
        const posB = nodes[b].mesh.position;
        linePositions[offset++] = posA.x;
        linePositions[offset++] = posA.y;
        linePositions[offset++] = posA.z;
        linePositions[offset++] = posB.x;
        linePositions[offset++] = posB.y;
        linePositions[offset++] = posB.z;
      }
      lineGeometry.attributes.position.needsUpdate = true;
    };

    updateLines();

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      if (width && height) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      }
    };
    resize();
    window.addEventListener("resize", resize, { passive: true });

    let frame = 0;
    let startTime = performance.now();

    const animate = () => {
      frame = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) * 0.001;

      if (!reduced) {
        // Subtle global group rotation
        atlas.rotation.y += 0.002;
        atlas.rotation.x = Math.sin(elapsed * 0.4) * 0.04;

        // Animate each skill marker node dynamically
        nodes.forEach(({ mesh, baseY, baseScale, material }, idx) => {
          // Floating wave
          mesh.position.y = baseY + Math.sin(elapsed * 1.5 + idx * 1.3) * 0.16;
          // Breathing scale
          const pulse = 1 + Math.sin(elapsed * 2.2 + idx * 1.2) * 0.12;
          mesh.scale.setScalar(pulse);
          // Rotation
          mesh.rotation.x += 0.005 * (idx % 2 === 0 ? 1 : -1);
          mesh.rotation.y += 0.007;
          // Dynamic opacity pulse
          material.opacity = 0.72 + Math.sin(elapsed * 2.0 + idx) * 0.18;
        });

        updateLines();
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      renderer.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      atlas.traverse((item) => {
        const mesh = item as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none" }}
    />
  );
}

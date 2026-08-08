"use client";

/**
 * ThreeHero.tsx — Three.js Particle Field
 *
 * Renders a full-bleed canvas with:
 * - ~1200 floating particles in a 3D field
 * - Ambient rotation driven by mouse position
 * - Connection lines between nearby particles
 * - Color-coded by depth (warm orange → cool white)
 *
 * Performance:
 * - Uses WebGL via Three.js Points geometry
 * - Respects prefers-reduced-motion (pauses animation)
 * - Destroys renderer on unmount
 */

import { useEffect, useRef } from "react";
import * as THREE from "three";

const PARTICLE_COUNT = 1200;
const FIELD_SIZE     = 80;
const CONNECTION_DIST = 8;

export function ThreeHero() {
  const mountRef  = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const mouseRef  = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // ── Scene setup ─────────────────────────────────────────────────────────
    const W = el.clientWidth;
    const H = el.clientHeight;

    const scene    = new THREE.Scene();
    const camera   = new THREE.PerspectiveCamera(60, W / H, 0.1, 1000);
    camera.position.z = 50;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);

    // ── Particles ────────────────────────────────────────────────────────────
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors    = new Float32Array(PARTICLE_COUNT * 3);
    const sizes     = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      positions[i3]     = (Math.random() - 0.5) * FIELD_SIZE;
      positions[i3 + 1] = (Math.random() - 0.5) * FIELD_SIZE;
      positions[i3 + 2] = (Math.random() - 0.5) * FIELD_SIZE;

      // Orange → white gradient based on depth
      const depth = (positions[i3 + 2] + FIELD_SIZE / 2) / FIELD_SIZE;
      colors[i3]     = 0.91 + (1 - 0.91) * depth;    // R
      colors[i3 + 1] = 0.38 * (1 - depth) + depth;   // G
      colors[i3 + 2] = 0.12 * (1 - depth) + depth;   // B

      sizes[i] = Math.random() * 1.5 + 0.5;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color",    new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("size",     new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.PointsMaterial({
      size:         0.4,
      vertexColors: true,
      transparent:  true,
      opacity:      0.7,
      sizeAttenuation: true,
    });

    const particles = new THREE.Points(geometry, material);
    scene.add(particles);

    // ── Connection lines (using LineSegments) ─────────────────────────────
    const lineMaterial = new THREE.LineBasicMaterial({
      color:       0xe8601f,
      transparent: true,
      opacity:     0.06,
      vertexColors: false,
    });

    // Only draw lines for a subset to keep GPU happy
    const linePositions: number[] = [];
    const subset = Math.min(PARTICLE_COUNT, 300);
    for (let i = 0; i < subset; i++) {
      const i3 = i * 3;
      const ax = positions[i3], ay = positions[i3 + 1], az = positions[i3 + 2];
      for (let j = i + 1; j < subset; j++) {
        const j3 = j * 3;
        const dx = ax - positions[j3];
        const dy = ay - positions[j3 + 1];
        const dz = az - positions[j3 + 2];
        const d  = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < CONNECTION_DIST) {
          linePositions.push(ax, ay, az, positions[j3], positions[j3 + 1], positions[j3 + 2]);
        }
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(linePositions), 3));
    const lines = new THREE.LineSegments(lineGeo, lineMaterial);
    scene.add(lines);

    // ── Mouse tracking ────────────────────────────────────────────────────
    const handleMouse = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("mousemove", handleMouse, { passive: true });

    // ── Resize ────────────────────────────────────────────────────────────
    const handleResize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize, { passive: true });

    // ── Animation loop ────────────────────────────────────────────────────
    let t = 0;
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate);
      if (reducedMotion) return;

      t += 0.002;

      // Gentle auto-rotation + mouse parallax
      particles.rotation.y = t * 0.15 + mouseRef.current.x * 0.08;
      particles.rotation.x = mouseRef.current.y * 0.04;
      lines.rotation.y     = particles.rotation.y;
      lines.rotation.x     = particles.rotation.x;

      renderer.render(scene, camera);
    };
    animate();

    // ── Cleanup ───────────────────────────────────────────────────────────
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("mousemove", handleMouse);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
      lineGeo.dispose();
      lineMaterial.dispose();
      if (el.contains(renderer.domElement)) {
        el.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
      }}
    />
  );
}

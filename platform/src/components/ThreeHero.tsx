"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/** A deliberately sparse atlas: skill, evidence, and delivery nodes in one system. */
export function ThreeHero() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0, 13);
    const atlas = new THREE.Group();
    scene.add(atlas);
    const points = [[-3.5, 1.8, 0], [0, 0, .7], [3.5, -1.4, 0], [-1.6, -2.8, -.5], [2.1, 2.8, -.4]] as const;
    const materials = [0xe8601f, 0x3b82f6, 0x171512, 0xe8601f, 0x3b82f6].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .8 }));
    points.forEach(([x, y, z], index) => {
      const node = new THREE.Mesh(new THREE.IcosahedronGeometry(index === 1 ? .72 : .38, 1), materials[index]);
      node.position.set(x, y, z); atlas.add(node);
    });
    const lines: number[] = [];
    [[0, 1], [1, 2], [1, 3], [1, 4]].forEach(([a, b]) => lines.push(...points[a], ...points[b]));
    const line = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lines, 3)), new THREE.LineBasicMaterial({ color: 0x8d857a, transparent: true, opacity: .34 }));
    atlas.add(line);
    const resize = () => { const width = mount.clientWidth; const height = mount.clientHeight; camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); };
    resize(); window.addEventListener("resize", resize, { passive: true });
    let frame = 0; const animate = () => { frame = requestAnimationFrame(animate); if (!reduced) atlas.rotation.y += .0025; renderer.render(scene, camera); }; animate();
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); renderer.dispose(); atlas.traverse((item) => { const mesh = item as THREE.Mesh; mesh.geometry?.dispose(); const material = mesh.material; if (Array.isArray(material)) material.forEach((value) => value.dispose()); else material?.dispose(); }); mount.removeChild(renderer.domElement); };
  }, []);

  return <div ref={mountRef} aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none" }} />;
}

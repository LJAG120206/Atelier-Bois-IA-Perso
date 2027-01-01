"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CheckCircle2,
  Circle,
  Compass,
  Expand,
  Eye,
  RotateCcw,
  X,
} from "lucide-react";
import { ProjectPart } from "@/lib/api";

interface Viewer3DProps {
  parts: ProjectPart[];
  onTogglePartCut: (part: ProjectPart) => Promise<void> | void;
}

interface PartMeshEntry {
  part: ProjectPart;
  group: THREE.Group;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  basePos: THREE.Vector3;
  explodeDir: THREE.Vector3;
}

type CameraPreset = "iso" | "front" | "top" | "side";

function createWoodGrainTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 256, 256);

  // Subtle organic wood grain fibers (multiplied with part color_hex)
  for (let y = 0; y < 256; y += 2) {
    const shade = 232 + Math.round(Math.sin(y * 0.14) * 10 + Math.cos(y * 0.41) * 7);
    ctx.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 6})`;
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.strokeStyle = "rgba(110, 82, 54, 0.09)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    const baseY = (i / 18) * 256;
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= 256; x += 32) {
      ctx.lineTo(x, baseY + Math.sin(x * 0.03 + i) * 3.2);
    }
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function Viewer3D({ parts, onTogglePartCut }: Viewer3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const entriesRef = useRef<PartMeshEntry[]>([]);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const centerRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0.4, 0));
  const radiusRef = useRef<number>(1.2);
  const explodeRef = useRef<number>(0);

  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [selectedPartId, setSelectedPartId] = useState<number | null>(null);
  const [togglingCut, setTogglingCut] = useState(false);

  // Keep explodeFactor synced to animation ref
  useEffect(() => {
    explodeRef.current = explodeFactor;
  }, [explodeFactor]);

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) || null,
    [parts, selectedPartId]
  );

  // Camera presets helper
  const moveCameraToPreset = (preset: CameraPreset) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const c = centerRef.current;
    const dist = Math.max(radiusRef.current * 2.25, 0.9);

    if (preset === "iso") {
      cam.position.set(c.x + dist * 0.78, c.y + dist * 0.56, c.z + dist * 0.85);
    } else if (preset === "front") {
      cam.position.set(c.x, c.y + dist * 0.12, c.z + dist * 1.15);
    } else if (preset === "top") {
      cam.position.set(c.x, c.y + dist * 1.35, c.z + 0.01);
    } else if (preset === "side") {
      cam.position.set(c.x + dist * 1.15, c.y + dist * 0.12, c.z);
    }
    ctrl.target.copy(c);
    ctrl.update();
  };

  // Build Three.js scene when parts geometry changes
  const geometrySignature = useMemo(
    () =>
      parts
        .map(
          (p) =>
            `${p.id}:${p.length_mm}:${p.width_mm}:${p.thickness_mm}:${p.pos_x_mm}:${p.pos_y_mm}:${p.pos_z_mm}:${p.rot_x_deg}:${p.rot_y_deg}:${p.rot_z_deg}:${p.color_hex}`
        )
        .join("|"),
    [parts]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    // Scene setup (warm drafting studio backdrop)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#F2ECE0");

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 50);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 0.25;
    controls.maxDistance = 12;
    controlsRef.current = controls;

    // Studio Lighting
    const hemiLight = new THREE.HemisphereLight("#FFFDF9", "#C5B49A", 1.15);
    hemiLight.position.set(0, 4, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight("#FFF8EC", 1.35);
    keyLight.position.set(2.8, 4.4, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.2;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.5;
    keyLight.shadow.camera.right = 2.5;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -2.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#E6EEF5", 0.45);
    rimLight.position.set(-3, 2, -2.5);
    scene.add(rimLight);

    // Architectural Ground Grid (Y = 0) + Shadow Plane
    const gridHelper = new THREE.GridHelper(4, 40, "#C2B29A", "#DDD3C2");
    gridHelper.position.y = 0.0005;
    scene.add(gridHelper);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.ShadowMaterial({ opacity: 0.13 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    // Build Wood Parts (1 unit = 1 meter -> mm / 1000)
    const grainTexture = createWoodGrainTexture();
    const partsRoot = new THREE.Group();
    scene.add(partsRoot);

    const entries: PartMeshEntry[] = [];
    const boundingBox = new THREE.Box3();

    // First compute geometric centroid for natural exploded view
    const centroid = new THREE.Vector3();
    if (parts.length > 0) {
      for (const p of parts) {
        centroid.x += p.pos_x_mm / 1000;
        centroid.y += p.pos_y_mm / 1000;
        centroid.z += p.pos_z_mm / 1000;
      }
      centroid.divideScalar(parts.length);
    }

    for (const part of parts) {
      const lx = Math.max(part.length_mm, 2) / 1000;
      const ly = Math.max(part.thickness_mm, 2) / 1000;
      const lz = Math.max(part.width_mm, 2) / 1000;

      const geo = new THREE.BoxGeometry(lx, ly, lz);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(part.color_hex || "#C89B6E"),
        map: grainTexture,
        roughness: 0.72,
        metalness: 0.03,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { partId: part.id };

      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = new THREE.LineBasicMaterial({
        color: "#2C221B",
        transparent: true,
        opacity: 0.28,
      });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);

      const group = new THREE.Group();
      group.add(mesh);
      group.add(edges);

      const basePos = new THREE.Vector3(
        part.pos_x_mm / 1000,
        part.pos_y_mm / 1000,
        part.pos_z_mm / 1000
      );
      group.position.copy(basePos);
      group.rotation.order = "YXZ";
      group.rotation.set(
        THREE.MathUtils.degToRad(part.rot_x_deg || 0),
        THREE.MathUtils.degToRad(part.rot_y_deg || 0),
        THREE.MathUtils.degToRad(part.rot_z_deg || 0)
      );

      const explodeVec = basePos.clone().sub(centroid);
      if (explodeVec.lengthSq() < 1e-5) {
        explodeVec.set(0, 0.15, 0);
      }

      partsRoot.add(group);
      entries.push({
        part,
        group,
        mesh,
        edges,
        basePos,
        explodeDir: explodeVec,
      });

      group.updateMatrixWorld(true);
      boundingBox.expandByObject(group);
    }

    entriesRef.current = entries;

    // Fit camera gracefully around the furniture
    if (!boundingBox.isEmpty()) {
      const center = new THREE.Vector3();
      const sphere = new THREE.Sphere();
      boundingBox.getCenter(center);
      boundingBox.getBoundingSphere(sphere);
      centerRef.current = center;
      radiusRef.current = Math.max(sphere.radius, 0.35);
    } else {
      centerRef.current = new THREE.Vector3(0, 0.35, 0);
      radiusRef.current = 0.8;
    }

    const c = centerRef.current;
    const dist = Math.max(radiusRef.current * 2.25, 0.9);
    camera.position.set(c.x + dist * 0.78, c.y + dist * 0.56, c.z + dist * 0.85);
    controls.target.copy(c);
    controls.update();

    // Click / tap raycasting (ignoring drag orbits)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos: { x: number; y: number } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownPos) return;
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      pointerDownPos = null;
      if (Math.hypot(dx, dy) > 6) return; // User orbited/panned

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const meshes = entriesRef.current.map((en) => en.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData?.partId as number | undefined;
        if (typeof hitId === "number") {
          setSelectedPartId(hitId);
        }
      } else {
        setSelectedPartId(null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((obsEntries) => {
      for (const entry of obsEntries) {
        const w = Math.max(240, entry.contentRect.width);
        const h = Math.max(280, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Render loop with smooth exploded-view interpolation
    let animId = 0;
    let currentExplode = explodeRef.current;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      currentExplode += (explodeRef.current - currentExplode) * 0.14;

      const spreadScale = Math.max(0.45, radiusRef.current * 0.55);
      for (const entry of entriesRef.current) {
        const offset = entry.explodeDir.clone().multiplyScalar(currentExplode * 0.85);
        // Subtle vertical lift when exploding so bottom parts don't clip underground
        const targetPos = entry.basePos.clone().add(offset);
        targetPos.y = Math.max(0.01, targetPos.y + currentExplode * spreadScale * 0.12);
        entry.group.position.copy(targetPos);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      if (grainTexture) grainTexture.dispose();
      for (const entry of entries) {
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
        entry.edges.geometry.dispose();
        (entry.edges.material as THREE.Material).dispose();
      }
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometrySignature]);

  // Update visual selection & cut status highlight without rebuilding WebGL scene
  useEffect(() => {
    const cutLookup = new Map(parts.map((p) => [p.id, p.is_cut]));
    for (const entry of entriesRef.current) {
      const isSelected = entry.part.id === selectedPartId;
      const isCut = cutLookup.get(entry.part.id) ?? entry.part.is_cut;
      const mat = entry.mesh.material as THREE.MeshStandardMaterial;
      const edgeMat = entry.edges.material as THREE.LineBasicMaterial;

      if (isSelected) {
        mat.emissive.set("#C85228");
        mat.emissiveIntensity = 0.28;
        edgeMat.color.set("#C85228");
        edgeMat.opacity = 0.95;
      } else if (isCut) {
        mat.emissive.set("#2D5A3F");
        mat.emissiveIntensity = 0.08;
        edgeMat.color.set("#2D5A3F");
        edgeMat.opacity = 0.55;
      } else {
        mat.emissive.set("#000000");
        mat.emissiveIntensity = 0;
        edgeMat.color.set("#2C221B");
        edgeMat.opacity = 0.28;
      }
    }
  }, [selectedPartId, parts]);

  const handleToggleSelectedCut = async () => {
    if (!selectedPart || togglingCut) return;
    setTogglingCut(true);
    try {
      await onTogglePartCut(selectedPart);
    } finally {
      setTogglingCut(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 3D Canvas Container */}
      <div className="relative rounded-3xl overflow-hidden border border-birch-300 shadow-card bg-[#F2ECE0]">
        {/* Top Floating Camera Presets */}
        <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="inline-flex items-center gap-1 rounded-xl bg-birch-50/90 backdrop-blur-md border border-birch-300/90 p-1 shadow-sm pointer-events-auto">
            {(
              [
                { id: "iso", label: "3/4" },
                { id: "front", label: "Face" },
                { id: "side", label: "Côté" },
                { id: "top", label: "Dessus" },
              ] as { id: CameraPreset; label: string }[]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => moveCameraToPreset(btn.id)}
                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:bg-birch-200 hover:text-ink transition-colors"
              >
                {btn.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setExplodeFactor(0);
              setSelectedPartId(null);
              moveCameraToPreset("iso");
            }}
            title="Réinitialiser la vue"
            className="pointer-events-auto inline-flex items-center gap-1 rounded-xl bg-birch-50/90 backdrop-blur-md border border-birch-300/90 px-2.5 py-1.5 text-[11px] font-semibold text-ink-soft hover:text-ink shadow-sm"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>

        {/* WebGL Viewport */}
        <div
          ref={containerRef}
          className="w-full h-[380px] sm:h-[480px] cursor-grab active:cursor-grabbing touch-none"
        />

        {/* Hint pill when no part selected */}
        {!selectedPart && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-ink/80 backdrop-blur-sm text-birch-50 px-3.5 py-1.5 text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap">
            <Compass className="w-3.5 h-3.5 text-brass" />
            <span>Glissez pour tourner · Touchez une pièce pour ses cotes</span>
          </div>
        )}

        {/* Selected Part Bottom Drawer */}
        {selectedPart && (
          <div className="absolute bottom-3 inset-x-3 z-20 rounded-2xl bg-birch-50/95 backdrop-blur-md border border-birch-300 shadow-elevated p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl border border-ink/15 shrink-0 flex items-center justify-center font-mono text-xs font-bold text-ink shadow-inner"
                style={{ backgroundColor: selectedPart.color_hex }}
              >
                {selectedPart.part_code}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-ink truncate">
                    {selectedPart.name}
                  </h3>
                  <span className="rounded-md bg-birch-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">
                    {selectedPart.wood_type}
                  </span>
                </div>
                <p className="text-xs text-ink-muted truncate">{selectedPart.material}</p>
                <p className="mt-1 font-mono text-xs font-semibold text-ink">
                  {selectedPart.length_mm} × {selectedPart.width_mm} ×{" "}
                  {selectedPart.thickness_mm} mm
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={togglingCut}
                onClick={handleToggleSelectedCut}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.98] ${
                  selectedPart.is_cut
                    ? "bg-pine text-white hover:bg-pine-hover"
                    : "bg-cedar text-white hover:bg-cedar-hover"
                }`}
              >
                {selectedPart.is_cut ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Pièce coupée</span>
                  </>
                ) : (
                  <>
                    <Circle className="w-4 h-4" />
                    <span>Marquer comme coupée</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSelectedPartId(null)}
                aria-label="Fermer les détails de la pièce"
                className="p-2 rounded-xl bg-birch-200/80 text-ink-soft hover:bg-birch-300 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Exploded View Control Bar */}
      <div className="studio-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-cedar-soft border border-cedar-border text-cedar flex items-center justify-center">
            <Expand className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-ink">Vue éclatée</div>
            <div className="text-xs text-ink-muted">
              Écartez les pièces pour inspecter les assemblages
            </div>
          </div>
        </div>

        <div className="flex-1 flex items-center gap-3 max-w-md">
          <span className="font-mono text-xs text-ink-muted w-9">0%</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explodeFactor}
            onChange={(e) => setExplodeFactor(parseFloat(e.target.value))}
            aria-label="Pourcentage de vue éclatée"
            className="studio-slider flex-1"
          />
          <span className="font-mono text-xs font-semibold text-cedar w-11 text-right">
            {Math.round(explodeFactor * 100)}%
          </span>
        </div>

        <div className="hidden lg:flex items-center gap-2 text-xs text-ink-muted">
          <Eye className="w-4 h-4 text-pine" />
          <span>Contours verts = pièces déjà coupées</span>
        </div>
      </div>
    </div>
  );
}

/**
 * lib/dag-layout.ts — Topological Layering & Coordinate Calculation Engine
 *
 * Implements a lightweight, zero-dependency Sugiyama-style layout algorithm:
 *   1. Cycle detection & validation (Kahn's algorithm)
 *   2. Topological layer assignment (longest path ranking)
 *   3. Multi-layer edge splitting with virtual dummy nodes (corridor routing)
 *   4. Within-layer crossing reduction (barycentric ordering)
 *   5. Coordinate assignment with vertical centering
 *   6. Multi-segment continuous cubic Bezier edge routing
 *
 * Designed for agentic workflow DAGs supporting concurrent fan-out, fan-in,
 * and long-distance bypass edges across arbitrary layer spans.
 */

export interface DagNode<T = unknown> {
  id: string;
  label: string;
  sublabel?: string;
  type?: "trigger" | "skill" | "gate" | "outcome" | "custom";
  tier?: number;
  status?: "idle" | "running" | "succeeded" | "failed" | "awaiting_approval";
  isDummy?: boolean;
  data?: T;
  width?: number;
  height?: number;
}

export interface DagEdge {
  id?: string;
  from: string;
  to: string;
  label?: string;
  animated?: boolean;
}

export interface LayoutNode<T = unknown> extends DagNode<T> {
  x: number;
  y: number;
  width: number;
  height: number;
  layer: number;
  order: number;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  animated?: boolean;
  path: string;
  sourcePoint: { x: number; y: number };
  targetPoint: { x: number; y: number };
  /** Coordinates of virtual intermediate corridor waypoints for long-span edges */
  waypoints?: Array<{ x: number; y: number }>;
}

export interface DagLayoutResult<T = unknown> {
  nodes: LayoutNode<T>[];
  edges: LayoutEdge[];
  width: number;
  height: number;
  hasCycle: boolean;
  cycleNodes?: string[];
}

export interface DagLayoutOptions {
  nodeWidth?: number;
  nodeHeight?: number;
  layerGap?: number;
  rowGap?: number;
  padding?: number;
  dummyHeight?: number;
  enableDummyNodes?: boolean;
}

const DEFAULT_OPTIONS: Required<DagLayoutOptions> = {
  nodeWidth: 240,
  nodeHeight: 110,
  layerGap: 72,
  rowGap: 32,
  padding: 32,
  dummyHeight: 28,
  enableDummyNodes: true,
};

/**
 * Computes deterministic 2D coordinates and SVG Bezier paths for an arbitrary DAG.
 * Handles concurrent fan-out, fan-in, and multi-layer bypass edges via virtual dummy nodes.
 */
export function computeDagLayout<T = unknown>(
  inputNodes: DagNode<T>[],
  inputEdges: DagEdge[],
  options?: DagLayoutOptions
): DagLayoutResult<T> {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  if (inputNodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      width: opts.padding * 2,
      height: opts.padding * 2,
      hasCycle: false,
    };
  }

  const nodeMap = new Map<string, DagNode<T>>();
  for (const n of inputNodes) {
    nodeMap.set(n.id, n);
  }

  // Filter edges to only those connecting existing nodes
  const validEdges = inputEdges.filter(
    (e) => nodeMap.has(e.from) && nodeMap.has(e.to)
  );

  // ── 1. Cycle Detection (Kahn's Algorithm) ─────────────────────────────────
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const revAdj = new Map<string, string[]>();

  for (const n of inputNodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
    revAdj.set(n.id, []);
  }

  for (const e of validEdges) {
    adj.get(e.from)!.push(e.to);
    revAdj.get(e.to)!.push(e.from);
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const topoOrder: string[] = [];
  const inDegreeCopy = new Map(inDegree);

  while (queue.length > 0) {
    const u = queue.shift()!;
    topoOrder.push(u);

    for (const v of adj.get(u) ?? []) {
      const nextDeg = (inDegreeCopy.get(v) ?? 1) - 1;
      inDegreeCopy.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  if (topoOrder.length < inputNodes.length) {
    // Cycle detected! Collect nodes involved in the cycle
    const visitedSet = new Set(topoOrder);
    const cycleNodes = inputNodes
      .filter((n) => !visitedSet.has(n.id))
      .map((n) => n.id);

    return {
      nodes: [],
      edges: [],
      width: opts.padding * 2,
      height: opts.padding * 2,
      hasCycle: true,
      cycleNodes,
    };
  }

  // ── 2. Layer Assignment (Longest Path) ─────────────────────────────────────
  const layers = new Map<string, number>();
  for (const id of topoOrder) {
    const parents = revAdj.get(id) ?? [];
    if (parents.length === 0) {
      layers.set(id, 0);
    } else {
      let maxParentLayer = 0;
      for (const p of parents) {
        maxParentLayer = Math.max(maxParentLayer, layers.get(p) ?? 0);
      }
      layers.set(id, maxParentLayer + 1);
    }
  }

  // Group nodes by layer
  const layerBuckets = new Map<number, string[]>();
  let maxLayer = 0;

  for (const [id, layer] of layers.entries()) {
    if (!layerBuckets.has(layer)) {
      layerBuckets.set(layer, []);
    }
    layerBuckets.get(layer)!.push(id);
    maxLayer = Math.max(maxLayer, layer);
  }

  // ── 3. Multi-Layer Edge Splitting (Virtual Dummy Nodes) ────────────────────
  // When an edge spans across multiple layers (layer(to) - layer(from) > 1),
  // insert virtual dummy nodes into each intermediate layer to act as corridor waypoints.
  const edgeWaypointsMap = new Map<string, string[]>(); // edgeKey -> [dummyId1, dummyId2, ...]
  const internalAdj = new Map<string, string[]>();
  const internalRevAdj = new Map<string, string[]>();

  // Clone initial adjacencies
  for (const [k, v] of adj.entries()) internalAdj.set(k, [...v]);
  for (const [k, v] of revAdj.entries()) internalRevAdj.set(k, [...v]);

  if (opts.enableDummyNodes) {
    for (let eIdx = 0; eIdx < validEdges.length; eIdx++) {
      const e = validEdges[eIdx];
      const fromLayer = layers.get(e.from)!;
      const toLayer = layers.get(e.to)!;
      const layerSpan = toLayer - fromLayer;

      if (layerSpan > 1) {
        const edgeKey = e.id ?? `edge-${e.from}-${e.to}-${eIdx}`;
        const dummyChain: string[] = [];

        let prevId = e.from;
        for (let l = fromLayer + 1; l < toLayer; l++) {
          const dummyId = `__dummy_${e.from}_${e.to}_L${l}`;
          dummyChain.push(dummyId);

          const dummyNode: DagNode<T> = {
            id: dummyId,
            label: "",
            isDummy: true,
            width: 0,
            height: opts.dummyHeight,
          };
          nodeMap.set(dummyId, dummyNode);
          layers.set(dummyId, l);

          if (!layerBuckets.has(l)) layerBuckets.set(l, []);
          layerBuckets.get(l)!.push(dummyId);

          // Update internal adjacencies for barycenter calculation
          if (!internalAdj.has(prevId)) internalAdj.set(prevId, []);
          internalAdj.get(prevId)!.push(dummyId);

          if (!internalRevAdj.has(dummyId)) internalRevAdj.set(dummyId, []);
          internalRevAdj.get(dummyId)!.push(prevId);

          prevId = dummyId;
        }

        // Connect last dummy to target
        if (!internalAdj.has(prevId)) internalAdj.set(prevId, []);
        internalAdj.get(prevId)!.push(e.to);

        if (!internalRevAdj.has(e.to)) internalRevAdj.set(e.to, []);
        internalRevAdj.get(e.to)!.push(prevId);

        edgeWaypointsMap.set(edgeKey, dummyChain);
      }
    }
  }

  // ── 4. Within-Layer Ordering (Barycenter Crossing Reduction) ───────────────
  // Keep layer 0 in original order, then sort subsequent layers by average parent Y
  for (let l = 1; l <= maxLayer; l++) {
    const currentNodes = layerBuckets.get(l) ?? [];
    const prevLayerNodes = layerBuckets.get(l - 1) ?? [];
    const prevOrderMap = new Map<string, number>();
    prevLayerNodes.forEach((id, idx) => prevOrderMap.set(id, idx));

    currentNodes.sort((a, b) => {
      const parentsA = internalRevAdj.get(a) ?? [];
      const parentsB = internalRevAdj.get(b) ?? [];

      const avgA =
        parentsA.length > 0
          ? parentsA.reduce((sum, p) => sum + (prevOrderMap.get(p) ?? 0), 0) /
            parentsA.length
          : 0;
      const avgB =
        parentsB.length > 0
          ? parentsB.reduce((sum, p) => sum + (prevOrderMap.get(p) ?? 0), 0) /
            parentsB.length
          : 0;

      return avgA - avgB;
    });
  }

  // ── 5. Coordinate Assignment ───────────────────────────────────────────────
  // Calculate layer heights to center layers vertically
  let maxColumnHeight = 0;
  for (let l = 0; l <= maxLayer; l++) {
    const nodesInLayer = layerBuckets.get(l) ?? [];
    let colHeight = 0;
    nodesInLayer.forEach((id, idx) => {
      const n = nodeMap.get(id)!;
      const h = n.isDummy ? opts.dummyHeight : (n.height ?? opts.nodeHeight);
      colHeight += h + (idx > 0 ? opts.rowGap : 0);
    });
    maxColumnHeight = Math.max(maxColumnHeight, colHeight);
  }

  const layoutNodes: LayoutNode<T>[] = [];
  const nodePositionMap = new Map<string, { x: number; y: number; width: number; height: number }>();

  for (let l = 0; l <= maxLayer; l++) {
    const nodeIds = layerBuckets.get(l) ?? [];
    let colHeight = 0;
    nodeIds.forEach((id, idx) => {
      const n = nodeMap.get(id)!;
      const h = n.isDummy ? opts.dummyHeight : (n.height ?? opts.nodeHeight);
      colHeight += h + (idx > 0 ? opts.rowGap : 0);
    });

    const verticalOffset = (maxColumnHeight - colHeight) / 2;
    const layerX = opts.padding + l * (opts.nodeWidth + opts.layerGap);

    let currentY = opts.padding + verticalOffset;

    nodeIds.forEach((id, orderIndex) => {
      const rawNode = nodeMap.get(id)!;
      const isDummy = Boolean(rawNode.isDummy);
      const nodeWidth = isDummy ? 0 : (rawNode.width ?? opts.nodeWidth);
      const nodeHeight = isDummy ? opts.dummyHeight : (rawNode.height ?? opts.nodeHeight);

      // Dummy nodes are positioned at the horizontal center of the layer
      const x = isDummy ? layerX + opts.nodeWidth / 2 : layerX;
      const y = currentY;

      nodePositionMap.set(id, { x, y, width: nodeWidth, height: nodeHeight });

      if (!isDummy) {
        layoutNodes.push({
          ...rawNode,
          x,
          y,
          width: nodeWidth,
          height: nodeHeight,
          layer: l,
          order: orderIndex,
        });
      }

      currentY += nodeHeight + opts.rowGap;
    });
  }

  // Total canvas dimensions
  const totalWidth =
    opts.padding * 2 +
    (maxLayer + 1) * opts.nodeWidth +
    maxLayer * opts.layerGap;
  const totalHeight = opts.padding * 2 + maxColumnHeight;

  // ── 6. Edge Routing (Smooth Multi-Segment Continuous Cubic Bezier) ─────────
  const layoutEdges: LayoutEdge[] = validEdges.map((e, index) => {
    const edgeId = e.id ?? `edge-${e.from}-${e.to}-${index}`;
    const src = nodePositionMap.get(e.from)!;
    const tgt = nodePositionMap.get(e.to)!;

    const sourcePoint = {
      x: src.x + src.width,
      y: src.y + src.height / 2,
    };
    const targetPoint = {
      x: tgt.x,
      y: tgt.y + tgt.height / 2,
    };

    const dummyIds = edgeWaypointsMap.get(edgeId) ?? [];

    if (dummyIds.length === 0) {
      // Direct adjacent edge
      const deltaX = Math.max(30, (targetPoint.x - sourcePoint.x) * 0.5);
      const path = `M ${sourcePoint.x} ${sourcePoint.y} C ${sourcePoint.x + deltaX} ${sourcePoint.y}, ${targetPoint.x - deltaX} ${targetPoint.y}, ${targetPoint.x} ${targetPoint.y}`;

      return {
        id: edgeId,
        from: e.from,
        to: e.to,
        label: e.label,
        animated: e.animated ?? true,
        path,
        sourcePoint,
        targetPoint,
      };
    }

    // Multi-layer edge routed through virtual dummy waypoints
    const waypoints: Array<{ x: number; y: number }> = dummyIds.map((did) => {
      const pos = nodePositionMap.get(did)!;
      return { x: pos.x, y: pos.y + pos.height / 2 };
    });

    const allPoints = [sourcePoint, ...waypoints, targetPoint];
    let path = `M ${allPoints[0].x} ${allPoints[0].y}`;

    for (let i = 0; i < allPoints.length - 1; i++) {
      const pA = allPoints[i];
      const pB = allPoints[i + 1];
      const deltaX = Math.max(20, (pB.x - pA.x) * 0.5);

      path += ` C ${pA.x + deltaX} ${pA.y}, ${pB.x - deltaX} ${pB.y}, ${pB.x} ${pB.y}`;
    }

    return {
      id: edgeId,
      from: e.from,
      to: e.to,
      label: e.label,
      animated: e.animated ?? true,
      path,
      sourcePoint,
      targetPoint,
      waypoints,
    };
  });

  return {
    nodes: layoutNodes,
    edges: layoutEdges,
    width: Math.max(totalWidth, 400),
    height: Math.max(totalHeight, 200),
    hasCycle: false,
  };
}

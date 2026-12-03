import React from 'react';
import { BezierPath, PathNode, Point, BrushParams } from './types';

export const flattenCornerRadii = (path: BezierPath): BezierPath => {
  if (!path.nodes || path.nodes.length < 3) return path;

  const newNodes: PathNode[] = [];

  for (let i = 0; i < path.nodes.length; i++) {
    const node = path.nodes[i];
    if (!node.cornerRadius || node.cornerRadius <= 0) {
      newNodes.push(node);
      continue;
    }

    const prevNode = path.nodes[(i - 1 + path.nodes.length) % path.nodes.length];
    const nextNode = path.nodes[(i + 1) % path.nodes.length];

    if (!path.closed && (i === 0 || i === path.nodes.length - 1)) {
        newNodes.push(node);
        continue;
    }

    const r = node.cornerRadius;
    const prevDir = { x: prevNode.p.x - node.p.x, y: prevNode.p.y - node.p.y };
    const prevLen = Math.sqrt(prevDir.x * prevDir.x + prevDir.y * prevDir.y);
    const nextDir = { x: nextNode.p.x - node.p.x, y: nextNode.p.y - node.p.y };
    const nextLen = Math.sqrt(nextDir.x * nextDir.x + nextDir.y * nextDir.y);

    if (prevLen === 0 || nextLen === 0) {
       newNodes.push(node);
       continue;
    }

    const prevNorm = { x: prevDir.x / prevLen, y: prevDir.y / prevLen };
    const nextNorm = { x: nextDir.x / nextLen, y: nextDir.y / nextLen };

    const dot = prevNorm.x * nextNorm.x + prevNorm.y * nextNorm.y;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    
    // T is tangent distance, r is actual circle radius
    const T = r / Math.tan(angle / 2);
    const maxT = Math.min(T, prevLen / 2, nextLen / 2);
    const actualR = maxT * Math.tan(angle / 2);

    const p1 = { x: node.p.x + prevNorm.x * maxT, y: node.p.y + prevNorm.y * maxT };
    const p2 = { x: node.p.x + nextNorm.x * maxT, y: node.p.y + nextNorm.y * maxT };

    // Distance to control point for circular arc
    const L = actualR * (4/3) * Math.tan((Math.PI - angle) / 4);

    const cp_out = { x: p1.x - prevNorm.x * L, y: p1.y - prevNorm.y * L };
    const cp_in = { x: p2.x - nextNorm.x * L, y: p2.y - nextNorm.y * L };

    newNodes.push({
      ...node,
      id: `${node.id}_f1`,
      p: p1,
      cp1: node.cp1, // original cp1
      cp2: cp_out,
      cornerRadius: 0
    });
    newNodes.push({
      ...node,
      id: `${node.id}_f2`,
      p: p2,
      cp1: cp_in,
      cp2: node.cp2, // original cp2
      cornerRadius: 0
    });
  }

  return { ...path, nodes: newNodes };
};

export const generateSVGPath = (inputPath: BezierPath) => {
  const path = flattenCornerRadii(inputPath);
  if (!path.nodes || path.nodes.length === 0) return "";
  const segments = path.closed ? path.nodes.length : path.nodes.length - 1;
  if (segments === 0) {
    return `M ${path.nodes[0].p.x} ${path.nodes[0].p.y}`;
  }
  let d = `M ${path.nodes[0].p.x} ${path.nodes[0].p.y}`;
  for (let i = 0; i < segments; i++) {
    const n1 = path.nodes[i];
    const n2 = path.nodes[(i + 1) % path.nodes.length];
    d += ` C ${n1.cp2?.x || n1.p.x} ${n1.cp2?.y || n1.p.y}, ${n2.cp1?.x || n2.p.x} ${n2.cp1?.y || n2.p.y}, ${n2.p.x} ${n2.p.y}`;
  }
  if (path.closed) {
      d += ' Z';
  }
  return d;
};

export const getBezierPoint = (
  t: number,
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
): Point => {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const mt3 = mt2 * mt;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y,
  };
};

export const getBrushWidth = (t: number, brushObj: BrushParams, baseWidth = 48) => {
  let progress = t; // 0 to 1
  if (brushObj.transition === 'FRONT_F') {
     progress = 1 - Math.pow(1 - progress, 3);
  } else if (brushObj.transition === 'BACK_F') {
     progress = Math.pow(progress, 3);
  } else {
     // smooth
     progress = progress * progress * (3 - 2 * progress);
  }
  const ratio = brushObj.startWidthRatio + (brushObj.endWidthRatio - brushObj.startWidthRatio) * progress;
  return baseWidth * ratio;
};

export interface ResolvedStrokeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeWidth: number;
  radius: number;
}

export interface ResolvedStrokeGeometry {
  type: 'empty' | 'circle' | 'lines';
  circle?: {
    cx: number;
    cy: number;
    r: number;
    strokeWidth: number;
  };
  segments: ResolvedStrokeSegment[];
}

/**
 * Authoritative geometric resolution of a variable-width stroke into display primitives.
 * Shared by both the actual black glyph renderer (renderVariableWidthPath) and RenderedGlyphBounds.
 */
export const resolveVariableWidthStroke = (
  inputPath: BezierPath,
  defaultBrushParams: BrushParams,
  baseWidth: number = 48,
  extraWidth: number = 0
): ResolvedStrokeGeometry => {
  const path = flattenCornerRadii(inputPath);
  if (!path.nodes || path.nodes.length === 0) {
    return { type: 'empty', segments: [] };
  }
  const brushParams = path.brushParams || defaultBrushParams;
  const segments = path.closed ? path.nodes.length : path.nodes.length - 1;

  if (segments === 0) {
    const w = (typeof path.nodes[0].widthRatio === 'number' ? baseWidth * path.nodes[0].widthRatio : getBrushWidth(0, brushParams, baseWidth)) + extraWidth;
    return {
      type: 'circle',
      circle: {
        cx: path.nodes[0].p.x,
        cy: path.nodes[0].p.y,
        r: w / 2,
        strokeWidth: w
      },
      segments: []
    };
  }

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < segments; i++) {
    const n1 = path.nodes[i];
    const n2 = path.nodes[(i + 1) % path.nodes.length];
    const p0 = n1.p;
    const p1 = n1.cp2 || n1.p;
    const p2 = n2.cp1 || n2.p;
    const p3 = n2.p;
    const chordLen = Math.hypot(p3.x - p0.x, p3.y - p0.y);
    const ctrlNet = Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y) + Math.hypot(p3.x - p2.x, p3.y - p2.y);
    const len = (chordLen + ctrlNet) / 2;
    segmentLengths.push(len);
    totalLength += len;
  }

  const resolvedSegments: ResolvedStrokeSegment[] = [];
  let cumulativeLen = 0;
  const hasNodeWidths = path.nodes.some(n => typeof n.widthRatio === 'number');

  for (let i = 0; i < segments; i++) {
    const n1 = path.nodes[i];
    const n2 = path.nodes[(i + 1) % path.nodes.length];
    const p0 = n1.p;
    const p1 = n1.cp2 || n1.p;
    const p2 = n2.cp1 || n2.p;
    const p3 = n2.p;

    const rStart = typeof n1.widthRatio === 'number'
      ? n1.widthRatio
      : (i === 0 ? brushParams.startWidthRatio : (brushParams.startWidthRatio + (brushParams.endWidthRatio - brushParams.startWidthRatio) * (i / segments)));
    const nextIdx = (i + 1) % path.nodes.length;
    const rEnd = typeof n2.widthRatio === 'number'
      ? n2.widthRatio
      : (!path.closed && nextIdx === segments ? brushParams.endWidthRatio : (brushParams.startWidthRatio + (brushParams.endWidthRatio - brushParams.startWidthRatio) * ((i + 1) / segments)));

    const getSegmentWidthAtT = (t: number) => {
      let progress = t;
      if (brushParams.transition === 'FRONT_F') {
        progress = 1 - Math.pow(1 - progress, 3);
      } else if (brushParams.transition === 'BACK_F') {
        progress = Math.pow(progress, 3);
      } else {
        progress = progress * progress * (3 - 2 * progress);
      }
      return baseWidth * (rStart + (rEnd - rStart) * progress);
    };

    let prevPt = getBezierPoint(0, p0, p1, p2, p3);
    const len = segmentLengths[i];
    const steps = Math.max(5, Math.ceil(len / 3));

    for (let j = 1; j <= steps; j++) {
      const localT_prev = (j - 1) / steps;
      const localT = j / steps;

      const globalT_prev = totalLength > 0 ? ((cumulativeLen + localT_prev * len) / totalLength) : 0;
      const globalT = totalLength > 0 ? ((cumulativeLen + localT * len) / totalLength) : 0;

      const pt = getBezierPoint(localT, p0, p1, p2, p3);

      const w1 = (hasNodeWidths ? getSegmentWidthAtT(localT_prev) : getBrushWidth(globalT_prev, brushParams, baseWidth)) + extraWidth;
      const w2 = (hasNodeWidths ? getSegmentWidthAtT(localT) : getBrushWidth(globalT, brushParams, baseWidth)) + extraWidth;
      const avgW = (w1 + w2) / 2;

      resolvedSegments.push({
        x1: prevPt.x,
        y1: prevPt.y,
        x2: pt.x,
        y2: pt.y,
        strokeWidth: avgW,
        radius: avgW / 2
      });
      prevPt = pt;
    }
    cumulativeLen += len;
  }

  return {
    type: 'lines',
    segments: resolvedSegments
  };
};

export const renderVariableWidthPath = (
  inputPath: BezierPath,
  defaultBrushParams: BrushParams,
  color: string,
  extraWidth: number = 0,
  maskId?: string,
  baseWidth: number = 48
) => {
  const geometry = resolveVariableWidthStroke(inputPath, defaultBrushParams, baseWidth, extraWidth);
  if (geometry.type === 'empty') return null;

  if (geometry.type === 'circle' && geometry.circle) {
    return (
      <circle
        key="circle-0"
        cx={geometry.circle.cx}
        cy={geometry.circle.cy}
        r={geometry.circle.r}
        fill={color}
        mask={maskId ? `url(#${maskId})` : undefined}
      />
    );
  }

  return (
    <g mask={maskId ? `url(#${maskId})` : undefined}>
      {geometry.segments.map((seg, idx) => (
        <line
          key={`seg-${idx}`}
          x1={seg.x1}
          y1={seg.y1}
          x2={seg.x2}
          y2={seg.y2}
          stroke={color}
          strokeWidth={seg.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </g>
  );
};

/**
 * Reverses a BezierPath while strictly preserving visual width dynamics.
 * Mathematical invariants:
 * 1. Nodes order is reversed, with control points cp1 and cp2 swapped.
 * 2. startWidthRatio and endWidthRatio are swapped.
 * 3. Transition semantics are mirrored:
 *    - SMOOTH remains SMOOTH (symmetric Hermite cubic: 1 - S(1-u) = S(u))
 *    - FRONT_F becomes BACK_F (1 - (1 - (1-u))^3 = u^3)
 *    - BACK_F becomes FRONT_F ((1-u)^3 = 1 - (1 - (1-u)^3))
 * Raw 'nodes.reverse()' without brush parameter compensation is strictly forbidden.
 */
export const reversePathWithBrushSemantics = (path: BezierPath): BezierPath => {
  const reversedNodes = (path.nodes || []).map(n => ({
    ...n,
    cp1: n.cp2,
    cp2: n.cp1
  })).reverse();

  let nextBrushParams: BrushParams | undefined = undefined;
  if (path.brushParams) {
    let nextTransition: 'SMOOTH' | 'FRONT_F' | 'BACK_F' = path.brushParams.transition;
    if (path.brushParams.transition === 'FRONT_F') {
      nextTransition = 'BACK_F';
    } else if (path.brushParams.transition === 'BACK_F') {
      nextTransition = 'FRONT_F';
    }
    nextBrushParams = {
      startWidthRatio: path.brushParams.endWidthRatio,
      endWidthRatio: path.brushParams.startWidthRatio,
      transition: nextTransition
    };
  }

  return {
    ...path,
    nodes: reversedNodes,
    brushParams: nextBrushParams
  };
};

/**
 * Calculates parameter values t in (0, 1) where cubic Bezier has extrema (derivative = 0).
 */
export const getCubicBezierExtremaT = (p0: number, p1: number, p2: number, p3: number): number[] => {
  const a = 3 * (p3 - 3 * p2 + 3 * p1 - p0);
  const b = 6 * (p2 - 2 * p1 + p0);
  const c = 3 * (p1 - p0);

  const roots: number[] = [];
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) {
      const t = -c / b;
      if (t > 0 && t < 1) roots.push(t);
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-b + sqrtDisc) / (2 * a);
      const t2 = (-b - sqrtDisc) / (2 * a);
      if (t1 > 0 && t1 < 1) roots.push(t1);
      if (t2 > 0 && t2 < 1) roots.push(t2);
    }
  }
  return roots;
};

export interface BoundsBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/**
 * Computes exact mathematical bounds of a BezierPath's center-line skeleton.
 * Evaluates endpoints as well as all analytical cubic extrema in (0, 1).
 */
export const computePathCenterBounds = (inputPath: BezierPath): BoundsBox => {
  const path = flattenCornerRadii(inputPath);
  if (!path.nodes || path.nodes.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  const segments = path.closed ? path.nodes.length : path.nodes.length - 1;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  const update = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  if (segments === 0) {
    update(path.nodes[0].p.x, path.nodes[0].p.y);
  } else {
    for (let i = 0; i < segments; i++) {
      const n1 = path.nodes[i];
      const n2 = path.nodes[(i + 1) % path.nodes.length];
      const p0 = n1.p;
      const p1 = n1.cp2 || n1.p;
      const p2 = n2.cp1 || n2.p;
      const p3 = n2.p;

      update(p0.x, p0.y);
      update(p3.x, p3.y);

      const rootsX = getCubicBezierExtremaT(p0.x, p1.x, p2.x, p3.x);
      for (const t of rootsX) {
        const pt = getBezierPoint(t, p0, p1, p2, p3);
        update(pt.x, pt.y);
      }

      const rootsY = getCubicBezierExtremaT(p0.y, p1.y, p2.y, p3.y);
      for (const t of rootsY) {
        const pt = getBezierPoint(t, p0, p1, p2, p3);
        update(pt.x, pt.y);
      }
    }
  }

  return {
    minX: Math.round(minX * 10000) / 10000,
    minY: Math.round(minY * 10000) / 10000,
    maxX: Math.round(maxX * 10000) / 10000,
    maxY: Math.round(maxY * 10000) / 10000,
    width: Math.round(Math.max(0, maxX - minX) * 10000) / 10000,
    height: Math.round(Math.max(0, maxY - minY) * 10000) / 10000
  };
};

/**
 * Computes exact rendered bounds of a path including WidthProfile, Round Caps, and Round Joins.
 * Directly derived from the authoritative ResolvedStrokeGeometry rendered by renderVariableWidthPath.
 * Guarantees that every display primitive (<line strokeWidth={...} strokeLinecap="round"> or <circle>)
 * is 100% strictly enclosed within the returned bounding box with ZERO pixels outside.
 */
export const computePathRenderedBounds = (
  inputPath: BezierPath,
  defaultBrushParams: BrushParams,
  baseWidth: number = 80,
  extraWidth: number = 0
): BoundsBox => {
  const geometry = resolveVariableWidthStroke(inputPath, defaultBrushParams, baseWidth, extraWidth);
  if (geometry.type === 'empty') {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }

  if (geometry.type === 'circle' && geometry.circle) {
    const { cx, cy, r } = geometry.circle;
    return {
      minX: Math.round((cx - r) * 10000) / 10000,
      minY: Math.round((cy - r) * 10000) / 10000,
      maxX: Math.round((cx + r) * 10000) / 10000,
      maxY: Math.round((cy + r) * 10000) / 10000,
      width: Math.round((2 * r) * 10000) / 10000,
      height: Math.round((2 * r) * 10000) / 10000
    };
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const seg of geometry.segments) {
    const r = seg.radius; // strokeWidth / 2
    // Exact bounding box of a 2D line segment with round endcaps of radius r:
    // Every point in the capsule is within distance r from [P1, P2],
    // so x in [min(x1, x2) - r, max(x1, x2) + r] and y in [min(y1, y2) - r, max(y1, y2) + r].
    const segMinX = Math.min(seg.x1, seg.x2) - r;
    const segMaxX = Math.max(seg.x1, seg.x2) + r;
    const segMinY = Math.min(seg.y1, seg.y2) - r;
    const segMaxY = Math.max(seg.y1, seg.y2) + r;

    if (segMinX < minX) minX = segMinX;
    if (segMaxX > maxX) maxX = segMaxX;
    if (segMinY < minY) minY = segMinY;
    if (segMaxY > maxY) maxY = segMaxY;
  }

  return {
    minX: Math.round(minX * 10000) / 10000,
    minY: Math.round(minY * 10000) / 10000,
    maxX: Math.round(maxX * 10000) / 10000,
    maxY: Math.round(maxY * 10000) / 10000,
    width: Math.round(Math.max(0, maxX - minX) * 10000) / 10000,
    height: Math.round(Math.max(0, maxY - minY) * 10000) / 10000
  };
};

/**
 * Computes both CenterPathBounds and RenderedGlyphBounds for a glyph (union of all stroke paths).
 * Strictly operates in FONT_SPACE_1000 coordinate space with baseWidth = 80.
 */
export const computeGlyphBounds = (
  paths: BezierPath[],
  defaultBrushParams: BrushParams,
  baseWidth: number = 80,
  extraWidth: number = 0
): {
  center_path_bounds: BoundsBox;
  rendered_glyph_bounds: BoundsBox;
} => {
  if (!paths || paths.length === 0) {
    const emptyBox = { minX: 0, minY: 0, maxX: 1000, maxY: 1000, width: 1000, height: 1000 };
    return { center_path_bounds: emptyBox, rendered_glyph_bounds: emptyBox };
  }

  let cMinX = Infinity, cMinY = Infinity, cMaxX = -Infinity, cMaxY = -Infinity;
  let rMinX = Infinity, rMinY = Infinity, rMaxX = -Infinity, rMaxY = -Infinity;

  paths.forEach(p => {
    const cb = computePathCenterBounds(p);
    if (cb.minX < cMinX) cMinX = cb.minX;
    if (cb.minY < cMinY) cMinY = cb.minY;
    if (cb.maxX > cMaxX) cMaxX = cb.maxX;
    if (cb.maxY > cMaxY) cMaxY = cb.maxY;

    const rb = computePathRenderedBounds(p, defaultBrushParams, baseWidth, extraWidth);
    if (rb.minX < rMinX) rMinX = rb.minX;
    if (rb.minY < rMinY) rMinY = rb.minY;
    if (rb.maxX > rMaxX) rMaxX = rb.maxX;
    if (rb.maxY > rMaxY) rMaxY = rb.maxY;
  });

  return {
    center_path_bounds: {
      minX: Math.round(cMinX * 10000) / 10000,
      minY: Math.round(cMinY * 10000) / 10000,
      maxX: Math.round(cMaxX * 10000) / 10000,
      maxY: Math.round(cMaxY * 10000) / 10000,
      width: Math.round(Math.max(0, cMaxX - cMinX) * 10000) / 10000,
      height: Math.round(Math.max(0, cMaxY - cMinY) * 10000) / 10000
    },
    rendered_glyph_bounds: {
      minX: Math.round(rMinX * 10000) / 10000,
      minY: Math.round(rMinY * 10000) / 10000,
      maxX: Math.round(rMaxX * 10000) / 10000,
      maxY: Math.round(rMaxY * 10000) / 10000,
      width: Math.round(Math.max(0, rMaxX - rMinX) * 10000) / 10000,
      height: Math.round(Math.max(0, rMaxY - rMinY) * 10000) / 10000
    }
  };
};

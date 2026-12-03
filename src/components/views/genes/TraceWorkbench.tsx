import React, {
  useState,
  useRef,
  useMemo,
  useEffect,
  useCallback,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  MousePointer2,
  PenTool,
  Trash2,
  Unlink,
  Undo2,
  Redo2,
  Link,
  Eraser,
  Bomb,
  Combine,
  Hand,
  ZoomIn,
  ZoomOut,
  Maximize,
  Keyboard,
  PlusCircle,
  Wand2,
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Activity,
  PenLine,
  Target,
} from "lucide-react";
import {
  Save,
  LibraryBig,
  AlertCircle,
  Search,
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  RotateCcw,
  Edit2,
  Download,
  Upload,
} from "lucide-react";
import {
  GeneCard,
  BezierPath,
  PathNode,
  BrushParams,
  Point,
  SavedStroke,
  StrokeLayer,
} from "../../../types";
import { useStrokeLibrary } from "../../../hooks/useStrokeLibrary";
import { useRadicalLibrary } from "../../../hooks/useRadicalLibrary";
import {
  syncStrokeToCharacters,
  syncRadicalToCharacters,
} from "../../../utils/strokeRadicalSync";
import {
  getBezierPoint,
  getBrushWidth,
  renderVariableWidthPath,
  reversePathWithBrushSemantics,
  computeGlyphBounds,
} from "../../../svgUtils";
import * as opentype from "opentype.js";

interface TraceWorkbenchProps {
  key?: string | number;
  gene: GeneCard;
  onClose: () => void;
  onSave: (
    gene: GeneCard,
    action?: "close" | "next" | "prev" | "save" | "smart_next",
  ) => void;
  loadedFont?: opentype.Font | null;
  allGenes?: GeneCard[];
  onUpdateAllGenes?: (genes: GeneCard[]) => void;
}

const generateId = () => Math.random().toString(36).substring(2, 9);

const getPathsBBox = (paths: BezierPath[]) => {
  if (!paths || paths.length === 0) return null;
  const bounds = computeGlyphBounds(
    paths,
    { startWidthRatio: 0.5, endWidthRatio: 0.5, transition: "SMOOTH" },
    48,
  );
  const rb = bounds.rendered_glyph_bounds;
  if (!isFinite(rb.minX) || (rb.width === 0 && rb.height === 0)) return null;
  return {
    minX: rb.minX,
    minY: rb.minY,
    maxX: rb.maxX,
    maxY: rb.maxY,
    w: rb.width,
    h: rb.height,
  };
};

const flattenCornerRadii = (path: BezierPath): BezierPath => {
  if (!path.nodes || path.nodes.length < 3) return path;

  const newNodes: PathNode[] = [];

  for (let i = 0; i < path.nodes.length; i++) {
    const node = path.nodes[i];
    if (!node.cornerRadius || node.cornerRadius <= 0) {
      newNodes.push(node);
      continue;
    }

    const prevNode =
      path.nodes[(i - 1 + path.nodes.length) % path.nodes.length];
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

    const p1 = {
      x: node.p.x + prevNorm.x * maxT,
      y: node.p.y + prevNorm.y * maxT,
    };
    const p2 = {
      x: node.p.x + nextNorm.x * maxT,
      y: node.p.y + nextNorm.y * maxT,
    };

    // Distance to control point for circular arc
    const L = actualR * (4 / 3) * Math.tan((Math.PI - angle) / 4);

    const cp_out = { x: p1.x - prevNorm.x * L, y: p1.y - prevNorm.y * L };
    const cp_in = { x: p2.x - nextNorm.x * L, y: p2.y - nextNorm.y * L };

    newNodes.push({
      ...node,
      id: `${node.id}_f1`,
      p: p1,
      cp1: node.cp1, // original cp1
      cp2: cp_out,
      cornerRadius: 0,
    });
    newNodes.push({
      ...node,
      id: `${node.id}_f2`,
      p: p2,
      cp1: cp_in,
      cp2: node.cp2, // original cp2
      cornerRadius: 0,
    });
  }

  return { ...path, nodes: newNodes };
};

const snapToStraightAngle = (
  pt: { x: number; y: number },
  origin: { x: number; y: number },
): { x: number; y: number } => {
  const dx = pt.x - origin.x;
  const dy = pt.y - origin.y;
  if (dx === 0 && dy === 0) return { ...pt };

  const angle = Math.atan2(dy, dx);
  // Snap to increments of 45 degrees (PI / 4) -> 8 directions: 0°, 45°, 90°, 135°, 180°, etc.
  const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const dist = Math.sqrt(dx * dx + dy * dy);

  const cosVal = Math.cos(snappedAngle);
  const sinVal = Math.sin(snappedAngle);

  let newX = origin.x + cosVal * dist;
  let newY = origin.y + sinVal * dist;

  // Exact vertical line (dx is 0)
  if (Math.abs(cosVal) < 1e-5) {
    newX = origin.x;
  }
  // Exact horizontal line (dy is 0)
  if (Math.abs(sinVal) < 1e-5) {
    newY = origin.y;
  }
  // Exact 45-degree diagonal line (|dx| === |dy|)
  if (Math.abs(Math.abs(cosVal) - Math.abs(sinVal)) < 1e-5) {
    const d = Math.round(dist * Math.SQRT1_2 * 10) / 10;
    newX = origin.x + (cosVal > 0 ? d : -d);
    newY = origin.y + (sinVal > 0 ? d : -d);
  } else {
    newX = Math.round(newX * 10) / 10;
    newY = Math.round(newY * 10) / 10;
  }

  return { x: newX, y: newY };
};

const simplifyStroke = (
  pts: { x: number; y: number }[],
  epsilon: number,
): { x: number; y: number }[] => {
  if (pts.length <= 2) return pts;
  let dmax = 0;
  let index = 0;
  const end = pts.length - 1;
  const p1 = pts[0];
  const p2 = pts[end];

  for (let i = 1; i < end; i++) {
    const p = pts[i];
    const l2 = (p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2;
    let d = 0;
    if (l2 === 0) {
      d = Math.sqrt((p.x - p1.x) ** 2 + (p.y - p1.y) ** 2);
    } else {
      let t =
        ((p.x - p1.x) * (p2.x - p1.x) + (p.y - p1.y) * (p2.y - p1.y)) / l2;
      t = Math.max(0, Math.min(1, t));
      const projX = p1.x + t * (p2.x - p1.x);
      const projY = p1.y + t * (p2.y - p1.y);
      d = Math.sqrt((p.x - projX) ** 2 + (p.y - projY) ** 2);
    }
    if (d > dmax) {
      index = i;
      dmax = d;
    }
  }

  if (dmax > epsilon) {
    const recResults1 = simplifyStroke(pts.slice(0, index + 1), epsilon);
    const recResults2 = simplifyStroke(pts.slice(index), epsilon);
    return recResults1.slice(0, recResults1.length - 1).concat(recResults2);
  } else {
    return [p1, p2];
  }
};

/**
 * Fits a simplified set of stroke points into smooth Bezier path nodes
 * with tangentially continuous control points (cp1, cp2) for natural curves,
 * or minimal sharp endpoints for straight lines.
 */
const fitCurveToBezier = (
  pts: { x: number; y: number }[],
  isPureStraight: boolean,
): PathNode[] => {
  if (pts.length <= 1) {
    return pts.map((p) => ({
      id: generateId(),
      p: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 },
    }));
  }

  // Pure straight stroke: exactly two minimal endpoints without curve handles
  if (isPureStraight || pts.length === 2) {
    return [
      {
        id: generateId(),
        p: { x: Math.round(pts[0].x * 10) / 10, y: Math.round(pts[0].y * 10) / 10 },
      },
      {
        id: generateId(),
        p: {
          x: Math.round(pts[pts.length - 1].x * 10) / 10,
          y: Math.round(pts[pts.length - 1].y * 10) / 10,
        },
      },
    ];
  }

  const n = pts.length;
  // Compute Catmull-Rom style tangents for natural stroke curves
  const tangents: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      tangents.push({
        x: pts[1].x - pts[0].x,
        y: pts[1].y - pts[0].y,
      });
    } else if (i === n - 1) {
      tangents.push({
        x: pts[n - 1].x - pts[n - 2].x,
        y: pts[n - 1].y - pts[n - 2].y,
      });
    } else {
      tangents.push({
        x: (pts[i + 1].x - pts[i - 1].x) * 0.5,
        y: (pts[i + 1].y - pts[i - 1].y) * 0.5,
      });
    }
  }

  const nodes: PathNode[] = [];
  const smoothFactor = 0.33; // Standard cubic bezier tangent scale

  for (let i = 0; i < n; i++) {
    const pt = pts[i];
    const node: PathNode = {
      id: generateId(),
      p: { x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 },
    };

    // Incoming control point (cp1) from previous segment
    if (i > 0) {
      const tan = tangents[i];
      node.cp1 = {
        x: Math.round((pt.x - tan.x * smoothFactor) * 10) / 10,
        y: Math.round((pt.y - tan.y * smoothFactor) * 10) / 10,
      };
    }

    // Outgoing control point (cp2) to next segment
    if (i < n - 1) {
      const tan = tangents[i];
      node.cp2 = {
        x: Math.round((pt.x + tan.x * smoothFactor) * 10) / 10,
        y: Math.round((pt.y + tan.y * smoothFactor) * 10) / 10,
      };
    }

    nodes.push(node);
  }

  return nodes;
};

const PathDrops = React.memo(
  ({
    path: rawPath,
    pIndex,
    defaultBrushParams,
  }: {
    path: BezierPath;
    pIndex: number;
    defaultBrushParams: BrushParams;
  }) => {
    const path = flattenCornerRadii(rawPath);
    const segments = path.closed ? path.nodes.length : path.nodes.length - 1;
    if (segments < 1) return null;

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
      const ctrlNet =
        Math.hypot(p1.x - p0.x, p1.y - p0.y) +
        Math.hypot(p2.x - p1.x, p2.y - p1.y) +
        Math.hypot(p3.x - p2.x, p3.y - p2.y);
      const len = (chordLen + ctrlNet) / 2;
      segmentLengths.push(len);
      totalLength += len;
    }

    const rendered: React.ReactNode[] = [];
    let cumulativeLen = 0;

    for (let i = 0; i < segments; i++) {
      const n1 = path.nodes[i];
      const n2 = path.nodes[(i + 1) % path.nodes.length];

      const p0 = n1.p;
      const p1 = n1.cp2 || n1.p;
      const p2 = n2.cp1 || n2.p;
      const p3 = n2.p;

      const len = segmentLengths[i];
      const samplesPerSegment = Math.max(3, Math.ceil(len / 4));

      for (let j = 0; j <= samplesPerSegment; j++) {
        if (i === segments - 1 && j === samplesPerSegment && !path.closed)
          continue;
        const t = j / samplesPerSegment;
        const pt = getBezierPoint(t, p0, p1, p2, p3);

        const currentBrushParams = path.brushParams || defaultBrushParams;
        const rStart =
          typeof n1.widthRatioOut === "number"
            ? n1.widthRatioOut
            : typeof n1.widthRatio === "number"
            ? n1.widthRatio
            : i === 0
              ? currentBrushParams.startWidthRatio
              : currentBrushParams.startWidthRatio +
                (currentBrushParams.endWidthRatio -
                  currentBrushParams.startWidthRatio) *
                  (i / segments);
        const nextIdx = (i + 1) % path.nodes.length;
        const rEnd =
          typeof n2.widthRatioIn === "number"
            ? n2.widthRatioIn
            : typeof n2.widthRatio === "number"
            ? n2.widthRatio
            : !path.closed && nextIdx === segments
              ? currentBrushParams.endWidthRatio
              : currentBrushParams.startWidthRatio +
                (currentBrushParams.endWidthRatio -
                  currentBrushParams.startWidthRatio) *
                  ((i + 1) / segments);

        let prog = t;
        if (currentBrushParams.transition === "FRONT_F") {
          prog = 1 - Math.pow(1 - prog, 3);
        } else if (currentBrushParams.transition === "BACK_F") {
          prog = Math.pow(prog, 3);
        } else {
          prog = prog * prog * (3 - 2 * prog);
        }
        const strokeWidth = 48 * (rStart + (rEnd - rStart) * prog);
        const r = strokeWidth / 2;

        rendered.push(
          <circle
            key={`${pIndex}_${i}_${j}`}
            cx={pt.x}
            cy={pt.y}
            r={r}
            fill="#38bdf8"
            opacity={0.15}
            style={{ mixBlendMode: "screen" }}
            className="pointer-events-none"
          />,
        );
      }
      cumulativeLen += len;
    }

    return <g>{rendered}</g>;
  },
);

const generateSVGPath = (inputPath: BezierPath) => {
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
    d += " Z";
  }
  return d;
};

const samplePathPoints = (path: BezierPath, count: number = 10) => {
  if (path.nodes.length < 2) return [];
  const segments = path.closed ? path.nodes.length : path.nodes.length - 1;
  if (segments <= 0) return [];
  const pts = [];
  for (let i = 0; i < count; i++) {
    const globalT = i / (count - 1);
    let targetSegment = Math.floor(globalT * segments);
    if (targetSegment >= segments) targetSegment = segments - 1;
    const localT = globalT * segments - targetSegment;

    const n1 = path.nodes[targetSegment];
    const n2 = path.nodes[(targetSegment + 1) % path.nodes.length];
    const p = getBezierPoint(
      localT,
      n1.p,
      n1.cp2 || n1.p,
      n2.cp1 || n2.p,
      n2.p,
    );
    pts.push(p);
  }
  return pts;
};

const getPathFeatures = (path: BezierPath) => {
  if (path.nodes.length < 2) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  path.nodes.forEach((n) => {
    minX = Math.min(minX, n.p.x);
    minY = Math.min(minY, n.p.y);
    maxX = Math.max(maxX, n.p.x);
    maxY = Math.max(maxY, n.p.y);
  });
  const w = maxX - minX;
  const h = maxY - minY;
  const maxDim = Math.max(w, h, 1);

  const pts = samplePathPoints(path, 16); // 16 samples
  const normalizedPts = pts.map((p) => ({
    x: (p.x - minX) / maxDim,
    y: (p.y - minY) / maxDim,
  }));

  const startP = pts[0];
  const endP = pts[pts.length - 1];
  const globalAngle = Math.atan2(endP.y - startP.y, endP.x - startP.x);

  return { minX, minY, w, h, maxDim, normalizedPts, globalAngle };
};

const sampleBranchPoints = (pts: { x: number; y: number }[], count: number) => {
  let totalLen = 0;
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    totalLen += Math.sqrt(dx * dx + dy * dy);
    lengths.push(totalLen);
  }
  const samples = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const targetLen = t * totalLen;
    let idx = 0;
    while (idx < lengths.length - 1 && lengths[idx + 1] < targetLen) {
      idx++;
    }
    if (idx >= pts.length - 1) {
      samples.push({ ...pts[pts.length - 1] });
    } else {
      const segStart = lengths[idx];
      const segEnd = lengths[idx + 1];
      const frac = (targetLen - segStart) / (segEnd - segStart || 1);
      samples.push({
        x: pts[idx].x + frac * (pts[idx + 1].x - pts[idx].x),
        y: pts[idx].y + frac * (pts[idx + 1].y - pts[idx].y),
      });
    }
  }
  return samples;
};

const getBranchFeatures = (pts: { x: number; y: number }[]) => {
  if (pts.length < 2) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  pts.forEach((p) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  });
  const w = maxX - minX;
  const h = maxY - minY;
  const maxDim = Math.max(w, h, 1);

  const sampled = sampleBranchPoints(pts, 16);
  const normalizedPts = sampled.map((p) => ({
    x: (p.x - minX) / maxDim,
    y: (p.y - minY) / maxDim,
  }));

  const startP = sampled[0];
  const endP = sampled[sampled.length - 1];
  const globalAngle = Math.atan2(endP.y - startP.y, endP.x - startP.x);

  return { minX, minY, w, h, maxDim, normalizedPts, globalAngle };
};

const calculateSimilarity = (
  features1: ReturnType<typeof getPathFeatures>,
  features2: ReturnType<typeof getPathFeatures>,
) => {
  if (!features1 || !features2) return 0;

  let dist = 0;
  let distReverse = 0;
  let angleDiff = 0;
  let angleDiffReverse = 0;

  for (let i = 0; i < 16; i++) {
    const p1 = features1.normalizedPts[i];
    const p2 = features2.normalizedPts[i];
    const p2Rev = features2.normalizedPts[15 - i];

    dist += Math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2);
    distReverse += Math.sqrt((p1.x - p2Rev.x) ** 2 + (p1.y - p2Rev.y) ** 2);

    if (i > 0) {
      const p1Prev = features1.normalizedPts[i - 1];
      const p2Prev = features2.normalizedPts[i - 1];
      const p2RevPrev = features2.normalizedPts[16 - i];

      const v1x = p1.x - p1Prev.x;
      const v1y = p1.y - p1Prev.y;

      const v2x = p2.x - p2Prev.x;
      const v2y = p2.y - p2Prev.y;

      const v2Revx = p2Rev.x - p2RevPrev.x;
      const v2Revy = p2Rev.y - p2RevPrev.y;

      // Only calculate angle if the segment has some length
      if (Math.hypot(v1x, v1y) > 0.01 && Math.hypot(v2x, v2y) > 0.01) {
        const a1 = Math.atan2(v1y, v1x);
        const a2 = Math.atan2(v2y, v2x);
        let d = Math.abs(a1 - a2);
        angleDiff += Math.min(d, 2 * Math.PI - d);
      }

      if (Math.hypot(v1x, v1y) > 0.01 && Math.hypot(v2Revx, v2Revy) > 0.01) {
        const a1 = Math.atan2(v1y, v1x);
        const a2Rev = Math.atan2(v2Revy, v2Revx);
        let dRev = Math.abs(a1 - a2Rev);
        angleDiffReverse += Math.min(dRev, 2 * Math.PI - dRev);
      }
    }
  }

  const avgDist = dist / 16;
  const avgDistRev = distReverse / 16;

  const avgAngle = angleDiff / 15;
  const avgAngleRev = angleDiffReverse / 15;

  // Distance score
  const distScoreNormal = Math.max(0, 1 - avgDist * 3);
  const distScoreRev = Math.max(0, 1 - avgDistRev * 3);

  // Segment Angle score
  const angleScoreNormal = Math.max(0, 1 - avgAngle / Math.PI);
  const angleScoreRev = Math.max(0, 1 - avgAngleRev / Math.PI);

  // Global Angle score
  let globalAngleDiffNormal = Math.abs(
    features1.globalAngle - features2.globalAngle,
  );
  globalAngleDiffNormal = Math.min(
    globalAngleDiffNormal,
    2 * Math.PI - globalAngleDiffNormal,
  );

  let reversedGlobalAngle = features2.globalAngle + Math.PI;
  if (reversedGlobalAngle > Math.PI) reversedGlobalAngle -= 2 * Math.PI;
  let globalAngleDiffRev = Math.abs(
    features1.globalAngle - reversedGlobalAngle,
  );
  globalAngleDiffRev = Math.min(
    globalAngleDiffRev,
    2 * Math.PI - globalAngleDiffRev,
  );

  const globalAngleScoreNormal = Math.max(
    0,
    1 - globalAngleDiffNormal / (Math.PI / 2),
  ); // Stricter global angle requirement
  const globalAngleScoreRev = Math.max(
    0,
    1 - globalAngleDiffRev / (Math.PI / 2),
  );

  // Aspect Ratio score (same for normal and reversed since it's bounding box)
  const nw1 = features1.w / features1.maxDim;
  const nh1 = features1.h / features1.maxDim;
  const nw2 = features2.w / features2.maxDim;
  const nh2 = features2.h / features2.maxDim;
  const aspectDiff = Math.abs(nw1 - nw2) + Math.abs(nh1 - nh2);
  const aspectScore = Math.max(0, 1 - aspectDiff * 1.5);

  // Combine 40% distance, 20% aspect, 20% segment angle, 20% global angle
  const finalNormal =
    (distScoreNormal * 0.4 +
      aspectScore * 0.2 +
      angleScoreNormal * 0.2 +
      globalAngleScoreNormal * 0.2) *
    100;
  const finalRev =
    (distScoreRev * 0.4 +
      aspectScore * 0.2 +
      angleScoreRev * 0.2 +
      globalAngleScoreRev * 0.2) *
    100;

  let score = Math.max(finalNormal, finalRev);
  return Math.max(0, Math.min(100, Math.round(score)));
};

const RenderedPath = React.memo(
  ({ path, brushParams, color, maskId }: any) => {
    return renderVariableWidthPath(path, brushParams, color, 0, maskId);
  },
  (prev, next) => {
    return (
      prev.path === next.path &&
      prev.brushParams === next.brushParams &&
      prev.color === next.color &&
      prev.maskId === next.maskId
    );
  },
);

export function TraceWorkbench({
  gene,
  onClose,
  onSave,
  loadedFont,
  allGenes = [],
  onUpdateAllGenes,
}: TraceWorkbenchProps) {
  const {
    savedStrokes,
    saveStroke,
    removeStroke,
    updateStroke,
    clearAllStrokes,
    linkStrokeToChar,
    importStrokes,
  } = useStrokeLibrary();
  const [toolMode, setToolMode] = useState<
    | "SELECT"
    | "PEN"
    | "ERASER"
    | "HAND"
    | "ADD_POINT"
    | "TRANSFORM"
  >("PEN");
  const [freehandPts, setFreehandPts] = useState<{ x: number; y: number }[]>(
    [],
  );
  const [freehandHoverPt, setFreehandHoverPt] = useState<{
    x: number;
    y: number;
    isShiftSnapped?: boolean;
  } | null>(null);
  const [penHoverPt, setPenHoverPt] = useState<{
    x: number;
    y: number;
    isShiftSnapped?: boolean;
  } | null>(null);
  const freehandDragStartRef = useRef<{
    x: number;
    y: number;
    isShift: boolean;
  } | null>(null);

  // High-frequency drawing refs for RAF batching and main-thread decoupling
  const freehandPtsRef = useRef<{ x: number; y: number }[]>([]);
  const freehandHoverPtRef = useRef<{
    x: number;
    y: number;
    isShiftSnapped?: boolean;
  } | null>(null);
  const penHoverPtRef = useRef<{
    x: number;
    y: number;
    isShiftSnapped?: boolean;
  } | null>(null);
  const isPointerInteractingRef = useRef<boolean>(false);
  const rafHandleRef = useRef<number | null>(null);
  const pendingRafUpdatesRef = useRef<{
    freehandPts?: { x: number; y: number }[];
    freehandHoverPt?: { x: number; y: number; isShiftSnapped?: boolean } | null;
    penHoverPt?: { x: number; y: number; isShiftSnapped?: boolean } | null;
  }>({});

  // Flush any pending RAF updates immediately to React state
  const flushPendingRafUpdates = useCallback(() => {
    if (rafHandleRef.current !== null) {
      cancelAnimationFrame(rafHandleRef.current);
      rafHandleRef.current = null;
    }
    const pending = pendingRafUpdatesRef.current;
    if (pending.freehandPts !== undefined) {
      setFreehandPts(pending.freehandPts);
    }
    if (pending.freehandHoverPt !== undefined) {
      setFreehandHoverPt(pending.freehandHoverPt);
    }
    if (pending.penHoverPt !== undefined) {
      setPenHoverPt(pending.penHoverPt);
    }
    pendingRafUpdatesRef.current = {};
  }, []);

  // Schedule updates on next animation frame
  const scheduleRafUpdate = useCallback(
    (updates: {
      freehandPts?: { x: number; y: number }[];
      freehandHoverPt?: { x: number; y: number; isShiftSnapped?: boolean } | null;
      penHoverPt?: { x: number; y: number; isShiftSnapped?: boolean } | null;
    }) => {
      Object.assign(pendingRafUpdatesRef.current, updates);
      if (rafHandleRef.current === null) {
        rafHandleRef.current = requestAnimationFrame(() => {
          rafHandleRef.current = null;
          const pending = pendingRafUpdatesRef.current;
          if (pending.freehandPts !== undefined) {
            setFreehandPts(pending.freehandPts);
          }
          if (pending.freehandHoverPt !== undefined) {
            setFreehandHoverPt(pending.freehandHoverPt);
          }
          if (pending.penHoverPt !== undefined) {
            setPenHoverPt(pending.penHoverPt);
          }
          pendingRafUpdatesRef.current = {};
        });
      }
    },
    [],
  );

  // Sync state to ref when freehandPts or hover changes externally
  useEffect(() => {
    freehandPtsRef.current = freehandPts;
  }, [freehandPts]);
  useEffect(() => {
    freehandHoverPtRef.current = freehandHoverPt;
  }, [freehandHoverPt]);
  useEffect(() => {
    penHoverPtRef.current = penHoverPt;
  }, [penHoverPt]);

  // Clean up RAF on unmount
  useEffect(() => {
    return () => {
      if (rafHandleRef.current !== null) {
        cancelAnimationFrame(rafHandleRef.current);
      }
    };
  }, []);

  const [arrowStepSize, setArrowStepSize] = useState<number>(5);

  const {
    radicals,
    addRadical,
    updateRadical,
    deleteRadical,
    markRadicalUsed,
    linkRadicalToChar,
    importRadicals,
  } = useRadicalLibrary();
  const [editingRadicalId, setEditingRadicalId] = useState<string | null>(null);
  const [preRadicalState, setPreRadicalState] = useState<{
    paths: BezierPath[];
    layers: StrokeLayer[];
    activeLayerId: string | null;
  } | null>(null);
  const [editingStrokeId, setEditingStrokeId] = useState<string | null>(null);
  const [preStrokeState, setPreStrokeState] = useState<{
    paths: BezierPath[];
    layers: StrokeLayer[];
    activeLayerId: string | null;
  } | null>(null);

  // const [autoMatchMessage, setAutoMatchMessage] = useState("");

  const [radicalSearchQuery, setRadicalSearchQuery] = useState("");
  const [isRadicalSearchOpen, setIsRadicalSearchOpen] = useState(false);

  const enterStrokeEditMode = (strokeId: string) => {
    const stroke = savedStrokes.find((s) => s.id === strokeId);
    if (!stroke) return;

    setPreStrokeState({ paths, layers, activeLayerId });
    setEditingStrokeId(strokeId);

    const sPath = { ...stroke.path };
    const strokeLayer = layers.find((l) => l.id === sPath.layerId);

    let targetLayer = strokeLayer;
    if (!targetLayer) {
      const nextNum = Math.max(
        0,
        ...layers.map((l) => {
          const m = l.name.match(/图层\s*(\d+)/);
          return m ? parseInt(m[1]) : 0;
        })
      ) + 1;
      targetLayer = {
        id: sPath.layerId || generateId(),
        name: `图层 ${nextNum}`,
        orderIndex: 1,
        visible: true,
        locked: false,
      };
      sPath.layerId = targetLayer.id;
    }

    setPaths([sPath]);
    setLayers(strokeLayer ? [strokeLayer] : [targetLayer]);
    setActiveLayerId(targetLayer.id);
    setSelectedPathId(null);
  };

  const handleSaveStrokeMaster = () => {
    if (!editingStrokeId) return;
    const updatedPath = paths[0]; // Master stroke path
    if (updatedPath) {
      updateStroke(editingStrokeId, updatedPath);
    }

    let updatedPrePaths = preStrokeState ? [...preStrokeState.paths] : [];

    if (onUpdateAllGenes && allGenes && updatedPath) {
      const strokeObj = savedStrokes.find((s) => s.id === editingStrokeId);
      const strokeName = strokeObj?.character || "";
      const { updatedGenes } = syncStrokeToCharacters(
        editingStrokeId,
        strokeName,
        updatedPath,
        allGenes,
      );
      onUpdateAllGenes(updatedGenes);

      const thisGeneUpdated = updatedGenes.find((g) => g.id === gene.id);
      if (thisGeneUpdated) {
        updatedPrePaths = thisGeneUpdated.paths;
      }
    }

    setPaths(updatedPrePaths);
    setLayers(preStrokeState ? preStrokeState.layers : []);
    setActiveLayerId(preStrokeState?.activeLayerId || null);
    setPreStrokeState(null);
    setEditingStrokeId(null);
  };

  const cancelStrokeEditMode = () => {
    if (!preStrokeState) return;
    setPaths(preStrokeState.paths);
    setLayers(preStrokeState.layers);
    setActiveLayerId(preStrokeState.activeLayerId);
    setPreStrokeState(null);
    setEditingStrokeId(null);
  };
  const enterRadicalEditMode = (radicalId: string) => {
    const radical = radicals.find((r) => r.id === radicalId);
    if (!radical) return;

    setPreRadicalState({ paths, layers, activeLayerId });
    setEditingRadicalId(radicalId);

    // Deep clone paths so we don't accidentally mutate the library data
    const radPaths = radical.paths.map((p) => ({ ...p }));

    const usedLayerIds = new Set(radPaths.map((p) => p.layerId || "default"));
    const existingLayerIds = new Set(layers.map((l) => l.id));

    let radicalLayers = layers.filter((layer) => usedLayerIds.has(layer.id));

    // Create dummy layers for those that are missing in the current document
    let tempLayerNum = Math.max(
      0,
      ...layers.map((l) => {
        const m = l.name.match(/图层\s*(\d+)/);
        return m ? parseInt(m[1]) : 0;
      })
    ) + 1;
    for (const lid of usedLayerIds) {
      if (!existingLayerIds.has(lid)) {
        radicalLayers.push({
          id: lid !== "default" ? lid : generateId(),
          name: `图层 ${tempLayerNum++}`,
          orderIndex: radicalLayers.length + 1,
          visible: true,
          locked: false,
        });
      }
    }

    // Assign missing layer ids to the generic ones
    radPaths.forEach((p) => {
      if (!p.layerId) {
        p.layerId =
          radicalLayers.find((l) => !existingLayerIds.has(l.id))?.id ||
          radicalLayers[0].id;
      }
    });

    setPaths(radPaths);
    setLayers(radicalLayers);
    setActiveLayerId(radicalLayers[0].id);
    setSelectedPathId(null);
  };

  const handleSaveRadicalMaster = () => {
    if (!editingRadicalId) return;
    updateRadical(editingRadicalId, paths);

    let updatedPrePaths = preRadicalState ? [...preRadicalState.paths] : [];

    if (onUpdateAllGenes && allGenes) {
      const radObj = radicals.find((r) => r.id === editingRadicalId);
      const radName = radObj?.name || "";
      const { updatedGenes } = syncRadicalToCharacters(
        editingRadicalId,
        radName,
        paths,
        allGenes,
      );
      onUpdateAllGenes(updatedGenes);

      const thisGeneUpdated = updatedGenes.find((g) => g.id === gene.id);
      if (thisGeneUpdated) {
        updatedPrePaths = thisGeneUpdated.paths;
      }
    }

    // Restore state
    if (preRadicalState) {
      setPaths(updatedPrePaths);
      setLayers(preRadicalState.layers);
      setActiveLayerId(preRadicalState.activeLayerId);
    }
    setEditingRadicalId(null);
    setPreRadicalState(null);
  };

  const handleExitRadicalEditMode = () => {
    if (preRadicalState) {
      setPaths(preRadicalState.paths);
      setLayers(preRadicalState.layers);
      setActiveLayerId(preRadicalState.activeLayerId);
    }
    setEditingRadicalId(null);
    setPreRadicalState(null);
  };

  const insertRadical = (radicalId: string) => {
    const radical = radicals.find((r) => r.id === radicalId);
    if (!radical) return;

    markRadicalUsed(radical.id);
    linkRadicalToChar(radical.id, gene.displayText);

    const cloned = radical.paths.map((p) => ({
      ...p,
      id: generateId(),
      radicalId: radical.id,
    }));

    // Auto layer creation: always treat imported layers as missing to avoid merging with existing ones
    let currentMaxLayerNum = Math.max(
      0,
      ...layers.map((l) => {
        const m = l.name.match(/图层\s*(\d+)/);
        return m ? parseInt(m[1]) : 0;
      }),
    );

    const missingLayers = new Map<string, string>(); // old layer IDs -> new layer IDs

    cloned.forEach((p) => {
      const oldLayerId = p.layerId || "default";
      if (!missingLayers.has(oldLayerId)) {
        missingLayers.set(oldLayerId, generateId());
      }
      p.layerId = missingLayers.get(oldLayerId);
    });

    if (missingLayers.size > 0) {
      const newLayersToAdd = Array.from(missingLayers.entries()).map(
        ([, newId], index) => {
          currentMaxLayerNum++;
          return {
            id: newId,
            name: `图层 ${currentMaxLayerNum}`,
            orderIndex: layers.length + index + 1,
            visible: true,
            locked: false,
          };
        },
      );
      setLayers((prev) => [...prev, ...newLayersToAdd]);
    }

    setPaths((prev) => [...prev, ...cloned]);
  };

  const [viewTransform, setViewTransform] = useState({ scale: 1, x: 0, y: 0 });

  const [layers, setLayers] = useState<StrokeLayer[]>(
    gene.layers?.length ? gene.layers : []
  );
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [transformPivot, setTransformPivot] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const [isLibraryExpanded, setIsLibraryExpanded] = useState(true);
  const [librarySaveSuccess, setLibrarySaveSuccess] = useState(false);
  const [isRadicalLibraryExpanded, setIsRadicalLibraryExpanded] = useState(false);
  const [radicalSaveSuccess, setRadicalSaveSuccess] = useState(false);

  useEffect(() => {
    if (layers.length > 0 && !activeLayerId) {
      setActiveLayerId(layers[0].id);
    }
  }, [layers, activeLayerId]);

  const [pathState, setPathState] = useState<{
    past: BezierPath[][];
    present: BezierPath[];
    future: BezierPath[][];
  }>({ past: [], present: gene.paths || [], future: [] });

  React.useEffect(() => {
    setToolMode("PEN");
  }, [gene.id]);

  React.useEffect(() => {
    if (toolMode !== "PEN") {
      setPenHoverPt(null);
    }
  }, [toolMode]);

  const paths = pathState.present;

  const setPaths = React.useCallback(
    (action: BezierPath[] | ((prev: BezierPath[]) => BezierPath[])) => {
      setPathState((prev) => {
        const newPresent =
          typeof action === "function" ? action(prev.present) : action;
        if (newPresent === prev.present) return prev;
        const past = [...prev.past, prev.present].slice(-50);
        return { past, present: newPresent, future: [] };
      });
    },
    [],
  );

  const setPathsTransient = React.useCallback(
    (action: BezierPath[] | ((prev: BezierPath[]) => BezierPath[])) => {
      setPathState((prev) => {
        const newPresent =
          typeof action === "function" ? action(prev.present) : action;
        if (newPresent === prev.present) return prev;
        return { ...prev, present: newPresent };
      });
    },
    [],
  );

  const commitDragHistory = React.useCallback(
    (dragStartState: BezierPath[]) => {
      setPathState((prev) => {
        if (prev.present === dragStartState) return prev;
        const past = [...prev.past, dragStartState].slice(-50);
        return { ...prev, past, future: [] };
      });
    },
    [],
  );

  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [multiSelectedPathIds, setMultiSelectedPathIds] = useState<string[]>(
    [],
  );

  useEffect(() => {
    setTransformPivot(null);
  }, [selectedPathId, multiSelectedPathIds, toolMode]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodes, setSelectedNodes] = useState<
    { pathId: string; nodeId: string }[]
  >([]);

  const [brushParams, setBrushParams] = useState<BrushParams>(gene.brushParams);
  const [semanticName, setSemanticName] = useState(gene.semanticName);
  const [scaleXMax, setScaleXMax] = useState(gene.scaleXMax);
  const [category, setCategory] = useState(gene.category);

  useEffect(() => {
    let initialLayers = gene.layers?.length ? gene.layers : [];
    let initialPaths = gene.paths || [];

    // Migration: If paths have no layerId or point to a deleted layer, assign them to the first layer
    initialPaths = initialPaths.map((p) => {
      const layerExists = initialLayers.some((l) => l.id === p.layerId);
      if (layerExists) return p;
      if (initialLayers.length === 0) {
        const newLayerId = generateId();
        initialLayers.push({ id: newLayerId, name: "图层 1", orderIndex: 1, visible: true, locked: false });
      }
      return { ...p, layerId: initialLayers[0].id };
    });

    setPathState({ past: [], present: initialPaths, future: [] });
    setLayers(initialLayers);
    setActiveLayerId((prev) => {
      if (initialLayers.length === 0) return null;
      if (!prev) return initialLayers[0].id;
      const exists = initialLayers.some((l) => l.id === prev);
      return exists ? prev : initialLayers[0].id;
    });
    setSelectedPathId(null);
    setSelectedNodeId(null);
    setBrushParams(gene.brushParams);
    setSemanticName(gene.semanticName);
    setScaleXMax(gene.scaleXMax);
    setCategory(gene.category);
    setToolMode("PEN");
    draggingRef.current = null;
    dragStartSnapshotRef.current = null;
    setSnapTarget(null);
  }, [gene]);

  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef<{
    pathId: string;
    nodeId: string | null;
    type:
      | "p"
      | "cp1"
      | "cp2"
      | "new_p"
      | "path_drag"
      | "multi_p"
      | "transform_nw"
      | "transform_ne"
      | "transform_sw"
      | "transform_se"
      | "transform_move"
      | "transform_rotate"
      | "transform_pivot";
    startX?: number;
    startY?: number;
    isClone?: boolean;
    originalPath?: BezierPath;
  } | null>(null);
  const dragStartSnapshotRef = useRef<BezierPath[] | null>(null);

  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, startTx: 0, startTy: 0 });
  const [snapTarget, setSnapTarget] = useState<{
    pathId: string;
    nodeId: string;
  } | null>(null);

  const handleUndo = React.useCallback(() => {
    setPathState((prev) => {
      if (prev.past.length === 0) return prev;
      const newPast = [...prev.past];
      const newPresent = newPast.pop()!;
      return {
        past: newPast,
        present: newPresent,
        future: [prev.present, ...prev.future],
      };
    });
    setSelectedNodeId(null);
    setSelectedPathId(null);
  }, []);

  const handleRedo = React.useCallback(() => {
    setPathState((prev) => {
      if (prev.future.length === 0) return prev;
      const newFuture = [...prev.future];
      const newPresent = newFuture.shift()!;
      return {
        past: [...prev.past, prev.present],
        present: newPresent,
        future: newFuture,
      };
    });
    setSelectedNodeId(null);
    setSelectedPathId(null);
  }, []);

  // Compute ghost letter
  const ghostLayer = useMemo(() => {
    if (!loadedFont) return null;
    try {
      const glyph = loadedFont.charToGlyph(gene.displayText);
      if (!glyph) return null;

      const fontSize = 400;
      const path = glyph.getPath(0, 0, fontSize);
      const bbox = path.getBoundingBox();

      const width = bbox.x2 - bbox.x1;
      const height = bbox.y2 - bbox.y1;
      if (width === 0 || height === 0) return null;

      const TARGET_SIZE = 480;
      const scale = TARGET_SIZE / Math.max(width, height);

      const cx = (bbox.x1 + bbox.x2) / 2;
      const cy = (bbox.y1 + bbox.y2) / 2;

      const dx = 300 - cx * scale;
      const dy = 300 - cy * scale;

      return {
        d: path.toPathData(2),
        transform: `translate(${dx}, ${dy}) scale(${scale})`,
      };
    } catch (e) {
      console.error("Ghost layer extraction failed:", e);
      return null;
    }
  }, [loadedFont, gene.displayText]);

  // Hooks and functions continued

  const handleDeleteNode = React.useCallback(() => {
    if (selectedNodeId && selectedPathId) {
      setPaths((prev) =>
        prev
          .map((p) => {
            if (p.id === selectedPathId) {
              if (p.nodes.length <= 2) return p;
              return {
                ...p,
                nodes: p.nodes.filter((n) => n.id !== selectedNodeId),
              };
            }
            return p;
          })
          .filter((p) => p.nodes.length > 1),
      );
      setSelectedNodeId(null);
    }
  }, [selectedNodeId, selectedPathId, setPaths]);

  const handleDeletePath = React.useCallback(() => {
    if (multiSelectedPathIds.length > 0) {
      setPaths((prev) =>
        prev.filter((p) => !multiSelectedPathIds.includes(p.id)),
      );
      setMultiSelectedPathIds([]);
      setSelectedPathId(null);
      setSelectedNodeId(null);
      setSelectedNodes([]);
    } else if (selectedPathId) {
      setPaths((prev) => prev.filter((p) => p.id !== selectedPathId));
      setSelectedPathId(null);
      setSelectedNodeId(null);
      setSelectedNodes([]);
    }
  }, [selectedPathId, multiSelectedPathIds, setPaths]);

  const handleClearPaths = React.useCallback(() => {
    setPaths([]);
    setLayers([]);
    setActiveLayerId(null);
    setSelectedPathId(null);
    setSelectedNodeId(null);
    setSelectedNodes([]);
  }, [setPaths]);

  const handleWeldNodes = React.useCallback(() => {
    if (selectedNodes.length !== 2) return;

    setPaths((prev) => {
      const [sel1, sel2] = selectedNodes;
      const path1Idx = prev.findIndex((p) => p.id === sel1.pathId);
      const path2Idx = prev.findIndex((p) => p.id === sel2.pathId);
      if (path1Idx === -1 || path2Idx === -1) return prev;

      const path1 = prev[path1Idx];
      const path2 = prev[path2Idx];

      const node1 = path1.nodes.find((n) => n.id === sel1.nodeId);
      const node2 = path2.nodes.find((n) => n.id === sel2.nodeId);
      if (!node1 || !node2) return prev;

      const midX = (node1.p.x + node2.p.x) / 2;
      const midY = (node1.p.y + node2.p.y) / 2;
      const newPoint = { x: midX, y: midY };

      let newPaths = [...prev];

      if (path1.id === path2.id) {
        const idx1 = path1.nodes.findIndex((n) => n.id === sel1.nodeId);
        const idx2 = path1.nodes.findIndex((n) => n.id === sel2.nodeId);
        const startIdx = Math.min(idx1, idx2);
        const endIdx = Math.max(idx1, idx2);

        if (
          startIdx === 0 &&
          endIdx === path1.nodes.length - 1 &&
          !path1.closed &&
          path1.nodes.length > 2
        ) {
          const newNodes = path1.nodes.filter(
            (n) => n.id !== path1.nodes[endIdx].id,
          );
          newNodes[0] = { ...newNodes[0], p: newPoint };
          newPaths[path1Idx] = { ...path1, closed: true, nodes: newNodes };
        } else {
          const mergedNode: PathNode = {
            ...path1.nodes[startIdx],
            p: newPoint,
            cp2: path1.nodes[endIdx].cp2 || path1.nodes[startIdx].cp2,
          };
          const newNodes = [
            ...path1.nodes.slice(0, startIdx),
            mergedNode,
            ...path1.nodes.slice(endIdx + 1),
          ];
          newPaths[path1Idx] = { ...path1, nodes: newNodes };
        }
      } else {
        const isEnd1 =
          path1.nodes[0].id === sel1.nodeId ||
          path1.nodes[path1.nodes.length - 1].id === sel1.nodeId;
        const isEnd2 =
          path2.nodes[0].id === sel2.nodeId ||
          path2.nodes[path2.nodes.length - 1].id === sel2.nodeId;

        if (isEnd1 && isEnd2) {
          let p1 = path1;
          let p2 = path2;

          if (p1.nodes[0].id === sel1.nodeId) {
            p1 = reversePathWithBrushSemantics(p1);
          }
          if (p2.nodes[p2.nodes.length - 1].id === sel2.nodeId) {
            p2 = reversePathWithBrushSemantics(p2);
          }

          let nodes1 = [...p1.nodes];
          let nodes2 = [...p2.nodes];

          const first2 = nodes2[0];
          nodes2[0] = {
            ...first2,
            p: newPoint,
            cp1: first2.cp1 || nodes1[nodes1.length - 1].cp1,
          };
          nodes1.pop();

          const mergedBrushParams = {
            startWidthRatio: p1.brushParams?.startWidthRatio ?? 0.4,
            endWidthRatio: p2.brushParams?.endWidthRatio ?? 0.6,
            transition: p1.brushParams?.transition || "SMOOTH",
          };

          newPaths[path1Idx] = {
            ...p1,
            nodes: [...nodes1, ...nodes2],
            brushParams: mergedBrushParams,
          };
          newPaths = newPaths.filter((p) => p.id !== path2.id);
        } else {
          const idx1 = path1.nodes.findIndex((n) => n.id === sel1.nodeId);
          const idx2 = path2.nodes.findIndex((n) => n.id === sel2.nodeId);

          const mergedNode: PathNode = {
            ...node1,
            p: newPoint,
            id: node1.id,
          };

          const newNodes1 = [
            ...path1.nodes.slice(0, idx1),
            mergedNode,
            ...path2.nodes.slice(idx2 + 1),
          ];
          const newNodes2 = [
            ...path2.nodes.slice(0, idx2),
            { ...node2, p: newPoint, id: node2.id },
            ...path1.nodes.slice(idx1 + 1),
          ];

          newPaths[path1Idx] = { ...path1, nodes: newNodes1 };
          if (newNodes2.length > 1) {
            newPaths[path2Idx] = { ...path2, nodes: newNodes2 };
          } else {
            newPaths = newPaths.filter((p) => p.id !== path2.id);
          }
        }
      }

      return newPaths;
    });
    setSelectedNodes([]);
    setSelectedPathId(null);
    setSelectedNodeId(null);
  }, [selectedNodes, setPaths]);

  const handleUpdateRadius = useCallback(
    (val: number) => {
      setPaths((prev) =>
        prev.map((p) => {
          if (!selectedNodes.some((sn) => sn.pathId === p.id)) return p;
          return {
            ...p,
            nodes: p.nodes.map((n) => {
              if (selectedNodes.some((sn) => sn.nodeId === n.id)) {
                return { ...n, cornerRadius: val };
              }
              return n;
            }),
          };
        }),
      );
    },
    [selectedNodes],
  );

  const handleBakeCorner = useCallback(() => {
    setPaths((prev) =>
      prev.map((p) => {
        if (!selectedNodes.some((sn) => sn.pathId === p.id)) return p;

        const newNodes: PathNode[] = [];
        let mappedSelectedNodes = [...selectedNodes];
        let didChange = false;

        for (let i = 0; i < p.nodes.length; i++) {
          const node = p.nodes[i];
          const isSelected = selectedNodes.some(
            (sn) => sn.nodeId === node.id && sn.pathId === p.id,
          );

          if (
            !isSelected ||
            !node.cornerRadius ||
            node.cornerRadius <= 0 ||
            p.nodes.length < 3
          ) {
            newNodes.push(node);
            continue;
          }

          const prevNode = p.nodes[(i - 1 + p.nodes.length) % p.nodes.length];
          const nextNode = p.nodes[(i + 1) % p.nodes.length];

          if (!p.closed && (i === 0 || i === p.nodes.length - 1)) {
            newNodes.push(node);
            continue;
          }

          const r = node.cornerRadius;
          const prevDir = {
            x: prevNode.p.x - node.p.x,
            y: prevNode.p.y - node.p.y,
          };
          const prevLen = Math.sqrt(
            prevDir.x * prevDir.x + prevDir.y * prevDir.y,
          );
          const nextDir = {
            x: nextNode.p.x - node.p.x,
            y: nextNode.p.y - node.p.y,
          };
          const nextLen = Math.sqrt(
            nextDir.x * nextDir.x + nextDir.y * nextDir.y,
          );

          if (prevLen === 0 || nextLen === 0) {
            newNodes.push(node);
            continue;
          }

          const prevNorm = { x: prevDir.x / prevLen, y: prevDir.y / prevLen };
          const nextNorm = { x: nextDir.x / nextLen, y: nextDir.y / nextLen };

          const dot = prevNorm.x * nextNorm.x + prevNorm.y * nextNorm.y;
          const angle = Math.acos(Math.max(-1, Math.min(1, dot)));

          const T = r / Math.tan(angle / 2);
          const maxT = Math.min(T, prevLen / 2, nextLen / 2);
          const actualR = maxT * Math.tan(angle / 2);

          const p1 = {
            x: node.p.x + prevNorm.x * maxT,
            y: node.p.y + prevNorm.y * maxT,
          };
          const p2 = {
            x: node.p.x + nextNorm.x * maxT,
            y: node.p.y + nextNorm.y * maxT,
          };

          const L = actualR * (4 / 3) * Math.tan((Math.PI - angle) / 4);

          const cp_out = { x: p1.x - prevNorm.x * L, y: p1.y - prevNorm.y * L };
          const cp_in = { x: p2.x - nextNorm.x * L, y: p2.y - nextNorm.y * L };

          const id1 = generateId();
          const id2 = generateId();

          newNodes.push({
            ...node,
            id: id1,
            p: p1,
            cp1: node.cp1,
            cp2: cp_out,
            cornerRadius: 0,
          });
          newNodes.push({
            ...node,
            id: id2,
            p: p2,
            cp1: cp_in,
            cp2: node.cp2,
            cornerRadius: 0,
          });

          // Update selected node IDs so they remain selected
          mappedSelectedNodes = mappedSelectedNodes.filter(
            (sn) => sn.nodeId !== node.id,
          );
          mappedSelectedNodes.push(
            { pathId: p.id, nodeId: id1 },
            { pathId: p.id, nodeId: id2 },
          );
          didChange = true;
        }

        if (didChange) {
          setSelectedNodes(mappedSelectedNodes);
          if (
            mappedSelectedNodes.length > 0 &&
            selectedPathId === p.id &&
            !mappedSelectedNodes.some((sn) => sn.nodeId === selectedNodeId)
          ) {
            setSelectedNodeId(
              mappedSelectedNodes[mappedSelectedNodes.length - 1].nodeId,
            );
          }
        }

        return { ...p, nodes: newNodes };
      }),
    );
  }, [selectedNodes, selectedPathId, selectedNodeId]);

  const handleSaveToLibraryRef = React.useRef<() => void>(() => {});

  // Keyboard events for deleting nodes
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (toolMode === "PEN" && selectedNodeId) {
          handleDeleteNode();
        } else if (toolMode === "SELECT" && selectedPathId) {
          handleDeletePath();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if (
        (e.key === "Escape" || e.key.toLowerCase() === "a") &&
        toolMode === "PEN"
      ) {
        setPaths((prev) =>
          prev.filter((p) => p.id !== selectedPathId || p.nodes.length > 1),
        );
        setSelectedPathId(null);
        setSelectedNodeId(null);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (toolMode === "PEN" && selectedPathId) {
          setPaths((prev) =>
            prev.filter((p) => p.id !== selectedPathId || p.nodes.length > 1),
          );
          setSelectedPathId(null);
          setSelectedNodeId(null);
        }
        let newId = generateId();
        setLayers((prev) => {
          const nextNum =
            Math.max(
              0,
              ...prev.map((l) => {
                const m = l.name.match(/图层\s*(\d+)/);
                return m ? parseInt(m[1]) : 0;
              }),
            ) + 1;
          const newLayer = {
            id: newId,
            name: `图层 ${nextNum}`,
            orderIndex:
              prev.length > 0
                ? Math.max(...prev.map((l) => l.orderIndex)) + 1
                : 1,
            visible: true,
            locked: false,
          };
          return [...prev, newLayer];
        });
        setActiveLayerId(newId);
      } else if (e.key.toLowerCase() === "q") {
        e.preventDefault();
        setToolMode("PEN");
      } else if (e.key.toLowerCase() === "v") {
        e.preventDefault();
        setToolMode("SELECT");
      } else if (e.key.toLowerCase() === "t" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setToolMode("TRANSFORM");
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveToLibraryRef.current();
      } else if (e.key === "1" && selectedNodes.length > 0) {
        e.preventDefault();
        handleUpdateRadius(10);
      } else if (e.key === "2" && selectedNodes.length > 0) {
        e.preventDefault();
        handleUpdateRadius(20);
      } else if (e.key === "3" && selectedNodes.length > 0) {
        e.preventDefault();
        handleUpdateRadius(30);
      } else if (
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight") &&
        selectedPathId
      ) {
        if (
          toolMode === "SELECT" ||
          toolMode === "PEN" ||
          toolMode === "TRANSFORM"
        ) {
          e.preventDefault();
          const step = arrowStepSize;
          const dx =
            e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          const dy =
            e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;

          if (selectedNodes.length > 0) {
            setPaths((prev) =>
              prev.map((p) => {
                if (!selectedNodes.some((sn) => sn.pathId === p.id)) return p;
                return {
                  ...p,
                  nodes: p.nodes.map((n) => {
                    if (
                      selectedNodes.some(
                        (sn) => sn.nodeId === n.id && sn.pathId === p.id,
                      )
                    ) {
                      return {
                        ...n,
                        p: { x: n.p.x + dx, y: n.p.y + dy },
                        cp1: n.cp1
                          ? { x: n.cp1.x + dx, y: n.cp1.y + dy }
                          : undefined,
                        cp2: n.cp2
                          ? { x: n.cp2.x + dx, y: n.cp2.y + dy }
                          : undefined,
                      };
                    }
                    return n;
                  }),
                };
              }),
            );
          } else if (selectedNodeId) {
            setPaths((prev) =>
              prev.map((p) => {
                if (p.id !== selectedPathId) return p;
                return {
                  ...p,
                  nodes: p.nodes.map((n) => {
                    if (n.id === selectedNodeId) {
                      return {
                        ...n,
                        p: { x: n.p.x + dx, y: n.p.y + dy },
                        cp1: n.cp1
                          ? { x: n.cp1.x + dx, y: n.cp1.y + dy }
                          : undefined,
                        cp2: n.cp2
                          ? { x: n.cp2.x + dx, y: n.cp2.y + dy }
                          : undefined,
                      };
                    }
                    return n;
                  }),
                };
              }),
            );
          } else {
            setPaths((prev) =>
              prev.map((p) => {
                if (p.id !== selectedPathId) return p;
                return {
                  ...p,
                  nodes: p.nodes.map((n) => ({
                    ...n,
                    p: { x: n.p.x + dx, y: n.p.y + dy },
                    cp1: n.cp1
                      ? { x: n.cp1.x + dx, y: n.cp1.y + dy }
                      : undefined,
                    cp2: n.cp2
                      ? { x: n.cp2.x + dx, y: n.cp2.y + dy }
                      : undefined,
                  })),
                };
              }),
            );
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedNodeId,
    selectedPathId,
    selectedNodes,
    toolMode,
    handleUndo,
    handleRedo,
    handleDeleteNode,
    handleDeletePath,
    handleUpdateRadius,
    setPaths,
    arrowStepSize,
  ]);

  const getSVGCoords = (e: React.PointerEvent) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const pt = svgRef.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svgRef.current.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const transformed = pt.matrixTransform(ctm.inverse());
    return { x: transformed.x, y: transformed.y };
  };

  const handleCanvasWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || toolMode === "HAND") {
      e.preventDefault();
      const zoomSpeed = 0.002;
      const delta = -e.deltaY * zoomSpeed;
      setViewTransform((prev) => {
        let newScale = Math.min(Math.max(0.1, prev.scale * (1 + delta)), 5);
        return { ...prev, scale: newScale };
      });
    }
  };

  const startTransformDrag = (
    e: React.PointerEvent,
    corner:
      | "transform_nw"
      | "transform_ne"
      | "transform_sw"
      | "transform_se"
      | "transform_move"
      | "transform_rotate"
      | "transform_pivot",
  ) => {
    e.stopPropagation();
    const targetIds =
      multiSelectedPathIds.length > 0
        ? multiSelectedPathIds
        : selectedPathId
          ? [selectedPathId]
          : [];
    if (targetIds.length === 0) return;

    // Check if alt is pressed for clone
    let finalTargetIds = [...targetIds];
    let newPathsToInject: BezierPath[] = [];
    dragStartSnapshotRef.current = paths;

    if (e.altKey) {
      const newLayerId = generateId();
      let nextOrderIndex: number;
      setLayers((prev) => {
        const nextNum =
          Math.max(
            0,
            ...prev.map((l) => {
              const m = l.name.match(/图层\s*(\d+)/);
              return m ? parseInt(m[1]) : 0;
            }),
          ) + 1;
        nextOrderIndex =
          prev.length > 0 ? Math.max(...prev.map((l) => l.orderIndex)) + 1 : 1;
        return [
          ...prev,
          {
            id: newLayerId,
            name: `图层 ${nextNum}`,
            orderIndex: nextOrderIndex,
            visible: true,
            locked: false,
          },
        ];
      });
      setActiveLayerId(newLayerId);

      finalTargetIds = [];

      targetIds.forEach((tId) => {
        const original = paths.find((p) => p.id === tId);
        if (original) {
          const cloneNodes = original.nodes.map((n) => ({
            ...n,
            id: generateId(),
          }));
          const clonePath = {
            ...original,
            id: generateId(),
            layerId: newLayerId,
            nodes: cloneNodes,
          };
          newPathsToInject.push(clonePath);
          finalTargetIds.push(clonePath.id);
        }
      });

      if (finalTargetIds.length === 1) {
        setSelectedPathId(finalTargetIds[0]);
        setMultiSelectedPathIds([]);
      } else {
        setMultiSelectedPathIds(finalTargetIds);
        setSelectedPathId(null);
      }

      setSelectedNodes([]);
      setSelectedNodeId(null);
      setPathsTransient([...paths, ...newPathsToInject]);
    }

    draggingRef.current = {
      pathId: finalTargetIds[0], // Keep pathId for compatibility, but we use multiSelectedPathIds in handlePointerMove
      nodeId: null,
      type: corner,
      startX: getSVGCoords(e).x,
      startY: getSVGCoords(e).y,
      isClone: e.altKey,
      originalPath:
        newPathsToInject.length > 0
          ? newPathsToInject[0]
          : paths.find((p) => p.id === finalTargetIds[0]),
    };
  };

  const handlePointerDownSVG = (e: React.PointerEvent) => {
    if (toolMode === "HAND" || e.button === 1 || e.altKey || e.button === 2) {
      e.stopPropagation();
      isPanningRef.current = true;
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        startTx: viewTransform.x,
        startTy: viewTransform.y,
      };
      return;
    }
    if (draggingRef.current) return;
    if (toolMode === "PEN") {
      let pt = getSVGCoords(e);
      const activePath = paths.find((p) => p.id === selectedPathId);

      if (
        e.shiftKey &&
        activePath &&
        !activePath.closed &&
        activePath.nodes.length > 0
      ) {
        const prevNode = activePath.nodes[activePath.nodes.length - 1];
        pt = snapToStraightAngle(pt, prevNode.p);
      }

      const newNode: PathNode = {
        id: generateId(),
        p: pt,
      };

      let targetPathId = selectedPathId;
      let newPaths: BezierPath[];

      if (activePath && !activePath.closed) {
        newPaths = paths.map((p) =>
          p.id === targetPathId
            ? {
                ...p,
                nodes: [...p.nodes, newNode],
              }
            : p,
        );
      } else {
        targetPathId = generateId();
        let targetLayerId = activeLayerId;
        if (!targetLayerId && layers.length > 0) {
          targetLayerId = layers[0].id;
        }
        if (!targetLayerId) {
          const newId = generateId();
          targetLayerId = newId;
          setLayers([{ id: newId, name: "图层 1", orderIndex: 1, visible: true, locked: false }]);
          setActiveLayerId(newId);
        }

        const newPath: BezierPath = {
          id: targetPathId,
          closed: false,
          nodes: [newNode],
          layerId: targetLayerId,
        };
        newPaths = [...paths, newPath];
      }

      setSelectedPathId(targetPathId);
      setSelectedNodeId(newNode.id);

      dragStartSnapshotRef.current = paths;
      setPathsTransient(newPaths);
      draggingRef.current = {
        pathId: targetPathId!,
        nodeId: newNode.id,
        type: "new_p",
      };
    } else {
      setSelectedPathId(null);
      setSelectedNodeId(null);
      setSelectedNodes([]);
    }
  };

  const startDrag = (
    e: React.PointerEvent,
    pathId: string,
    nodeId: string,
    type: "p" | "cp1" | "cp2",
  ) => {
    e.stopPropagation();

    if (toolMode === "ERASER" && type === "p") {
      setPaths((prev) =>
        prev
          .map((p) => {
            if (p.id === pathId) {
              if (p.nodes.length <= 2) return p;
              return {
                ...p,
                nodes: p.nodes.filter((n) => n.id !== nodeId),
              };
            }
            return p;
          })
          .filter((p) => p.nodes.length > 1),
      );
      setSelectedNodeId(null);
      setSelectedNodes([]);
      return;
    }

    const pt = getSVGCoords(e);

    if (e.altKey && type === "p") {
      setSelectedNodes((prev) =>
        prev.filter((p) => !(p.pathId === pathId && p.nodeId === nodeId)),
      );
      if (selectedNodeId === nodeId) {
        setSelectedNodeId(null);
      }
      return;
    }

    if (e.shiftKey && type === "p") {
      setSelectedNodes((prev) => {
        const exists = prev.some(
          (p) => p.pathId === pathId && p.nodeId === nodeId,
        );
        if (exists) return prev;
        return [...prev, { pathId, nodeId }];
      });
      setSelectedPathId(pathId);
      setSelectedNodeId(nodeId);
      return;
    }

    const isCurrentlySelected = selectedNodes.some(
      (sn) => sn.pathId === pathId && sn.nodeId === nodeId,
    );
    const isMultiDrag =
      isCurrentlySelected && selectedNodes.length > 1 && type === "p";

    setSelectedPathId(pathId);
    setSelectedNodeId(nodeId);
    if (!isCurrentlySelected || type !== "p") {
      setSelectedNodes([{ pathId, nodeId }]);
    }

    let activeType: "p" | "cp1" | "cp2" | "new_p" | "multi_p" = type;

    if (isMultiDrag) {
      activeType = "multi_p";
    } else if (
      toolMode === "PEN" &&
      type === "p" &&
      !paths.find((p) => p.id === pathId)?.nodes.find((n) => n.id === nodeId)
        ?.cp1
    ) {
      activeType = "new_p";
    }

    draggingRef.current = {
      pathId,
      nodeId,
      type: activeType,
      startX: pt.x,
      startY: pt.y,
    };
    dragStartSnapshotRef.current = paths;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isPanningRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setViewTransform((prev) => ({
        ...prev,
        x: panStartRef.current.startTx + dx,
        y: panStartRef.current.startTy + dy,
      }));
      return;
    }

    const pt = getSVGCoords(e);

    if (!draggingRef.current) {
      if (toolMode === "PEN" && selectedPathId) {
        const activePath = paths.find((p) => p.id === selectedPathId);
        if (activePath && !activePath.closed && activePath.nodes.length > 0) {
          const lastNode = activePath.nodes[activePath.nodes.length - 1];
          let hoverPt = pt;
          let isShiftSnapped = false;
          if (e.shiftKey) {
            hoverPt = snapToStraightAngle(pt, lastNode.p);
            isShiftSnapped = true;
          }
          const nextPenHover = { ...hoverPt, isShiftSnapped };
          penHoverPtRef.current = nextPenHover;
          scheduleRafUpdate({ penHoverPt: nextPenHover });
        } else {
          if (penHoverPtRef.current !== null) {
            penHoverPtRef.current = null;
            scheduleRafUpdate({ penHoverPt: null });
          }
        }
      } else {
        if (penHoverPtRef.current !== null) {
          penHoverPtRef.current = null;
          scheduleRafUpdate({ penHoverPt: null });
        }
      }
      return;
    }

    isPointerInteractingRef.current = true;

    const dragInfo = draggingRef.current;
    let foundSnap = false;
    if (
      (dragInfo.type === "p" || dragInfo.type === "new_p") &&
      toolMode === "PEN"
    ) {
      paths.forEach((p) => {
        p.nodes.forEach((n) => {
          if (p.id === dragInfo.pathId && n.id === dragInfo.nodeId) return;
          const dx = n.p.x - pt.x;
          const dy = n.p.y - pt.y;
          if (dx * dx + dy * dy < 64) {
            setSnapTarget({ pathId: p.id, nodeId: n.id });
            foundSnap = true;
            pt.x = n.p.x;
            pt.y = n.p.y;
          }
        });
      });
    }
    if (!foundSnap && snapTarget) setSnapTarget(null);

    let finalPt = pt;

    if (
      dragInfo.type === "path_drag" &&
      dragInfo.startX !== undefined &&
      dragInfo.startY !== undefined
    ) {
      const dx = finalPt.x - dragInfo.startX;
      const dy = finalPt.y - dragInfo.startY;

      const pathsToMove = multiSelectedPathIds.includes(dragInfo.pathId)
        ? multiSelectedPathIds
        : [dragInfo.pathId];
      const snapshot = dragStartSnapshotRef.current || paths;

      setPathsTransient((prev) =>
        prev.map((p) => {
          if (!pathsToMove.includes(p.id)) return p;
          const originalPath = snapshot.find((op) => op.id === p.id);
          if (!originalPath) return p;

          return {
            ...p,
            nodes: originalPath.nodes.map((n) => {
              const updated = { ...n };
              updated.p = { x: n.p.x + dx, y: n.p.y + dy };
              if (updated.cp1)
                updated.cp1 = { x: updated.cp1.x + dx, y: updated.cp1.y + dy };
              if (updated.cp2)
                updated.cp2 = { x: updated.cp2.x + dx, y: updated.cp2.y + dy };
              return updated;
            }),
          };
        }),
      );
      return;
    }

    if (
      dragInfo.type.startsWith("transform_") &&
      dragInfo.startX !== undefined &&
      dragInfo.startY !== undefined
    ) {
      if (!activePathBBox) return;
      const corner = dragInfo.type;

      if (corner === "transform_pivot") {
        setTransformPivot({ x: finalPt.x, y: finalPt.y });
        return;
      }

      const oW = activePathBBox.w;
      const oH = activePathBBox.h;
      if (oW === 0 || oH === 0) return;

      const oMinX = activePathBBox.minX;
      const oMinY = activePathBBox.minY;
      const oMaxX = activePathBBox.maxX;
      const oMaxY = activePathBBox.maxY;

      const dx = finalPt.x - dragInfo.startX;
      const dy = finalPt.y - dragInfo.startY;

      const pathsToTransform =
        multiSelectedPathIds.length > 0
          ? multiSelectedPathIds
          : [dragInfo.pathId];
      const snapshot = dragStartSnapshotRef.current || paths;

      if (corner === "transform_rotate") {
        const pivotX = transformPivot ? transformPivot.x : oMinX + oW / 2;
        const pivotY = transformPivot ? transformPivot.y : oMinY + oH / 2;
        const startAngle = Math.atan2(
          dragInfo.startY - pivotY,
          dragInfo.startX - pivotX,
        );
        const currentAngle = Math.atan2(finalPt.y - pivotY, finalPt.x - pivotX);
        const deltaAngle = currentAngle - startAngle;
        const cosA = Math.cos(deltaAngle);
        const sinA = Math.sin(deltaAngle);

        setPathsTransient((prev) =>
          prev.map((p) => {
            if (!pathsToTransform.includes(p.id)) return p;
            const originalPath = snapshot.find((op) => op.id === p.id);
            if (!originalPath) return p;
            return {
              ...p,
              nodes: originalPath.nodes.map((n) => {
                const transform = (pnt: { x: number; y: number }) => {
                  const pX = pnt.x - pivotX;
                  const pY = pnt.y - pivotY;
                  return {
                    x: pivotX + pX * cosA - pY * sinA,
                    y: pivotY + pX * sinA + pY * cosA,
                  };
                };
                return {
                  ...n,
                  p: transform(n.p),
                  cp1: n.cp1 ? transform(n.cp1) : undefined,
                  cp2: n.cp2 ? transform(n.cp2) : undefined,
                };
              }),
            };
          }),
        );
        return;
      }

      let newMinX = oMinX;
      let newMinY = oMinY;
      let newMaxX = oMaxX;
      let newMaxY = oMaxY;

      if (corner === "transform_nw") {
        newMinX += dx;
        newMinY += dy;
      } else if (corner === "transform_ne") {
        newMaxX += dx;
        newMinY += dy;
      } else if (corner === "transform_sw") {
        newMinX += dx;
        newMaxY += dy;
      } else if (corner === "transform_se") {
        newMaxX += dx;
        newMaxY += dy;
      } else if (corner === "transform_move") {
        newMinX += dx;
        newMinY += dy;
        newMaxX += dx;
        newMaxY += dy;
      }

      const scaleX = (newMaxX - newMinX) / oW;
      const scaleY = (newMaxY - newMinY) / oH;

      setPathsTransient((prev) =>
        prev.map((p) => {
          if (!pathsToTransform.includes(p.id)) return p;
          const originalPath = snapshot.find((op) => op.id === p.id);
          if (!originalPath) return p;

          return {
            ...p,
            nodes: originalPath.nodes.map((n) => {
              const transform = (pnt: { x: number; y: number }) => ({
                x: newMinX + (pnt.x - oMinX) * scaleX,
                y: newMinY + (pnt.y - oMinY) * scaleY,
              });
              return {
                ...n,
                p: transform(n.p),
                cp1: n.cp1 ? transform(n.cp1) : undefined,
                cp2: n.cp2 ? transform(n.cp2) : undefined,
              };
            }),
          };
        }),
      );
      return;
    }

    if (
      dragInfo.type === "multi_p" &&
      dragInfo.startX !== undefined &&
      dragInfo.startY !== undefined
    ) {
      const dx = pt.x - dragInfo.startX;
      const dy = pt.y - dragInfo.startY;

      setPathsTransient((prev) => {
        const originalPaths = dragStartSnapshotRef.current || prev;
        return prev.map((p) => {
          const pathSelectedNodes = selectedNodes.filter(
            (sn) => sn.pathId === p.id,
          );
          if (pathSelectedNodes.length === 0) return p;

          const originalPath = originalPaths.find((op) => op.id === p.id) || p;

          return {
            ...p,
            nodes: originalPath.nodes.map((n) => {
              const isSelected = pathSelectedNodes.some(
                (sn) => sn.nodeId === n.id,
              );
              if (!isSelected) {
                return (
                  prev
                    .find((prevP) => prevP.id === p.id)
                    ?.nodes.find((prevN) => prevN.id === n.id) || n
                );
              }
              const updated = { ...n };
              updated.p = { x: n.p.x + dx, y: n.p.y + dy };
              if (updated.cp1)
                updated.cp1 = { x: updated.cp1.x + dx, y: updated.cp1.y + dy };
              if (updated.cp2)
                updated.cp2 = { x: updated.cp2.x + dx, y: updated.cp2.y + dy };
              return updated;
            }),
          };
        });
      });
      return;
    }

    setPathsTransient((prev) =>
      prev.map((p) => {
        if (p.id !== dragInfo.pathId) return p;
        return {
          ...p,
          nodes: p.nodes.map((n) => {
            if (n.id !== dragInfo.nodeId) return n;
            const updated = { ...n };
            if (dragInfo.type === "p") {
              if (e.shiftKey) {
                const origin = {
                  x: dragInfo.startX ?? n.p.x,
                  y: dragInfo.startY ?? n.p.y,
                };
                finalPt = snapToStraightAngle(finalPt, origin);
              }
              const dx = finalPt.x - n.p.x;
              const dy = finalPt.y - n.p.y;
              updated.p = finalPt;
              if (updated.cp1) {
                updated.cp1 = { x: updated.cp1.x + dx, y: updated.cp1.y + dy };
              }
              if (updated.cp2) {
                updated.cp2 = { x: updated.cp2.x + dx, y: updated.cp2.y + dy };
              }
            } else if (dragInfo.type === "new_p") {
              if (e.shiftKey) {
                // Holding Shift when creating point forces a straight line (no bezier handles)
                updated.cp1 = undefined;
                updated.cp2 = undefined;
              } else {
                let dx = finalPt.x - n.p.x;
                let dy = finalPt.y - n.p.y;
                if (dx * dx + dy * dy > 4) {
                  updated.cp2 = finalPt;
                  updated.cp1 = { x: n.p.x - dx, y: n.p.y - dy };
                }
              }
            } else if (dragInfo.type === "cp1") {
              if (e.shiftKey) {
                finalPt = snapToStraightAngle(finalPt, n.p);
              }
              updated.cp1 = finalPt;
            } else if (dragInfo.type === "cp2") {
              if (e.shiftKey) {
                finalPt = snapToStraightAngle(finalPt, n.p);
              }
              updated.cp2 = finalPt;
            }
            return updated;
          }),
        };
      }),
    );
  };

  const handleDoubleClick = (e: React.MouseEvent) => {};

  const handlePointerUp = (e?: React.PointerEvent) => {
    if (
      e &&
      e.currentTarget &&
      e.currentTarget.hasPointerCapture &&
      e.currentTarget.hasPointerCapture(e.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      return;
    }

    if (draggingRef.current && snapTarget && toolMode === "PEN") {
      const dragPathId = draggingRef.current.pathId;
      const dragNodeId = draggingRef.current.nodeId;
      const targetPathId = snapTarget.pathId;
      const targetNodeId = snapTarget.nodeId;

      setPathsTransient((prev) => {
        let newPaths = [...prev];
        const dragPathIdx = newPaths.findIndex((p) => p.id === dragPathId);
        if (dragPathIdx === -1) return newPaths;
        const dragPath = newPaths[dragPathIdx];

        if (dragPath.id === targetPathId) {
          // Closing the same path
          const isStart1 = dragPath.nodes[0].id === dragNodeId;
          const isEnd1 =
            dragPath.nodes[dragPath.nodes.length - 1].id === dragNodeId;
          const isStart2 = dragPath.nodes[0].id === targetNodeId;
          const isEnd2 =
            dragPath.nodes[dragPath.nodes.length - 1].id === targetNodeId;

          if ((isStart1 && isEnd2) || (isEnd1 && isStart2)) {
            const dragNode = dragPath.nodes.find((n) => n.id === dragNodeId);
            const targetNode = dragPath.nodes.find(
              (n) => n.id === targetNodeId,
            );

            const newNodes = dragPath.nodes.filter((n) => n.id !== dragNodeId);
            if (dragNode && targetNode) {
              const targetIdx = newNodes.findIndex(
                (n) => n.id === targetNodeId,
              );
              if (targetIdx !== -1) {
                newNodes[targetIdx] = {
                  ...targetNode,
                  cp1: targetNode.cp1 || dragNode.cp1,
                  cp2: targetNode.cp2 || dragNode.cp2,
                };
              }
            }

            newPaths[dragPathIdx] = {
              ...dragPath,
              closed: true,
              nodes: newNodes,
            };
          }
        } else {
          // Merging two distinct open paths
          const targetPathIdx = newPaths.findIndex(
            (p) => p.id === targetPathId,
          );
          if (targetPathIdx !== -1) {
            const targetPath = newPaths[targetPathIdx];

            const isDragStart = dragPath.nodes[0].id === dragNodeId;
            const isDragEnd =
              dragPath.nodes[dragPath.nodes.length - 1].id === dragNodeId;
            const isTargetStart = targetPath.nodes[0].id === targetNodeId;
            const isTargetEnd =
              targetPath.nodes[targetPath.nodes.length - 1].id === targetNodeId;

            if ((isDragStart || isDragEnd) && (isTargetStart || isTargetEnd)) {
              // Can merge
              let p1 = dragPath;
              let p2 = targetPath;

              if (isDragStart) {
                p1 = reversePathWithBrushSemantics(p1);
              }
              if (isTargetEnd) {
                p2 = reversePathWithBrushSemantics(p2);
              }

              let nodes1 = [...p1.nodes];
              let nodes2 = [...p2.nodes];

              const dragNodeEquivalent = nodes1[nodes1.length - 1];
              const targetNodeEquivalent = nodes2[0];

              if (dragNodeEquivalent && targetNodeEquivalent) {
                nodes2[0] = {
                  ...targetNodeEquivalent,
                  cp1: targetNodeEquivalent.cp1 || dragNodeEquivalent.cp1,
                  cp2: targetNodeEquivalent.cp2 || dragNodeEquivalent.cp2,
                };
              }

              // Now nodes1 ends at the merged point, nodes2 starts at the merged point
              nodes1.pop(); // Remove the drag node
              const mergedNodes = [...nodes1, ...nodes2];

              const mergedBrushParams = {
                startWidthRatio: p1.brushParams?.startWidthRatio ?? 0.4,
                endWidthRatio: p2.brushParams?.endWidthRatio ?? 0.6,
                transition: p1.brushParams?.transition || "SMOOTH",
              };

              newPaths[targetPathIdx] = {
                ...p2,
                nodes: mergedNodes,
                brushParams: mergedBrushParams,
              };
              newPaths.splice(dragPathIdx, 1);
            }
          }
        }
        return newPaths;
      });

      setSelectedNodeId(targetNodeId);
      setSelectedPathId(targetPathId);
    }

    if (dragStartSnapshotRef.current) {
      commitDragHistory(dragStartSnapshotRef.current);
      dragStartSnapshotRef.current = null;
    }

    draggingRef.current = null;
    setSnapTarget(null);
    isPointerInteractingRef.current = false;
  };

  const handleSegmentClick = (
    e: React.PointerEvent,
    pathId: string,
    segIndex: number,
  ) => {
    e.stopPropagation();

    if (toolMode === "SELECT" || toolMode === "TRANSFORM") {
      if (e.altKey) {
        // ALT减选：从当前选集中移除该路径
        const newMulti = multiSelectedPathIds.filter((id) => id !== pathId);
        setMultiSelectedPathIds(newMulti);
        if (selectedPathId === pathId) {
          setSelectedPathId(newMulti.length > 0 ? newMulti[newMulti.length - 1] : null);
        }
        return;
      }

      if (e.shiftKey) {
        // SHIFT加选：确保原有路径保持选中并加入当前路径
        const baseSelected = new Set(multiSelectedPathIds);
        if (selectedPathId) {
          baseSelected.add(selectedPathId);
        }
        baseSelected.add(pathId);
        const updatedList = Array.from(baseSelected);
        setMultiSelectedPathIds(updatedList);
        setSelectedPathId(pathId);
      } else {
        // 普通单击：单独选中
        setMultiSelectedPathIds([]);
        setSelectedPathId(pathId);
      }
      startDragPath(e, pathId);
      return;
    }

    setSelectedPathId(pathId);
    if (toolMode !== "PEN" && toolMode !== "ADD_POINT") {
      startDragPath(e, pathId);
      return;
    }
    const pt = getSVGCoords(e);
    setPaths((prev) =>
      prev.map((p) => {
        if (p.id !== pathId) return p;
        const prevNode = p.nodes[segIndex];
        const nextNode = p.nodes[(segIndex + 1) % p.nodes.length];

        let vx = 1,
          vy = 0;
        if (prevNode && nextNode) {
          const dx = nextNode.p.x - prevNode.p.x;
          const dy = nextNode.p.y - prevNode.p.y;
          const length = Math.sqrt(dx * dx + dy * dy) || 1;
          vx = dx / length;
          vy = dy / length;
        }

        const newNode: PathNode = {
          id: generateId(),
          p: pt,
          cp1: { x: pt.x - vx * 15, y: pt.y - vy * 15 },
          cp2: { x: pt.x + vx * 15, y: pt.y + vy * 15 },
        };
        const newNodes = [...p.nodes];
        newNodes.splice(segIndex + 1, 0, newNode);
        return { ...p, nodes: newNodes };
      }),
    );
  };

  const startDragPath = (e: React.PointerEvent, pathId: string) => {
    if (toolMode !== "SELECT" && toolMode !== "TRANSFORM") return;

    const pt = getSVGCoords(e);
    dragStartSnapshotRef.current = paths;

    let targetPathId = pathId;
    let actualOriginalPath = paths.find((p) => p.id === pathId);

    if (e.altKey && actualOriginalPath && toolMode === "SELECT") {
      const cloneNodes = actualOriginalPath.nodes.map((n) => ({
        ...n,
        id: generateId(),
      }));

      const newLayerId = generateId();
      let nextOrderIndex: number;
      setLayers((prev) => {
        const nextNum =
          Math.max(
            0,
            ...prev.map((l) => {
              const m = l.name.match(/图层\s*(\d+)/);
              return m ? parseInt(m[1]) : 0;
            }),
          ) + 1;
        nextOrderIndex =
          prev.length > 0 ? Math.max(...prev.map((l) => l.orderIndex)) + 1 : 1;
        return [
          ...prev,
          {
            id: newLayerId,
            name: `图层 ${nextNum}`,
            orderIndex: nextOrderIndex,
            visible: true,
            locked: false,
          },
        ];
      });
      setActiveLayerId(newLayerId);

      const clonePath = {
        ...actualOriginalPath,
        id: generateId(),
        layerId: newLayerId,
        nodes: cloneNodes,
      };
      targetPathId = clonePath.id;
      actualOriginalPath = clonePath;
      setSelectedPathId(targetPathId);
      setSelectedNodes([]);
      setSelectedNodeId(null);
      setPathsTransient([...paths, clonePath]);
    }

    draggingRef.current = {
      pathId: targetPathId,
      nodeId: null,
      type: "path_drag",
      startX: pt.x,
      startY: pt.y,
      isClone: e.altKey,
      originalPath: actualOriginalPath,
    };
  };

  const handleBreakPath = () => {
    if (selectedPathId && selectedNodeId) {
      setPaths((prev) => {
        const p = prev.find((path) => path.id === selectedPathId);
        if (!p) return prev;
        const idx = p.nodes.findIndex((n) => n.id === selectedNodeId);
        if (idx === -1) return prev;

        if (p.closed) {
          // Break closed path at this node
          const newNodes = [
            ...p.nodes.slice(idx),
            ...p.nodes.slice(0, idx + 1),
          ];
          // Give the duplicate node a new id
          newNodes[newNodes.length - 1] = {
            ...newNodes[newNodes.length - 1],
            id: generateId(),
          };
          const newPaths = [...prev];
          const pIdx = newPaths.findIndex((x) => x.id === p.id);
          newPaths[pIdx] = { ...p, closed: false, nodes: newNodes };
          return newPaths;
        } else if (idx > 0 && idx < p.nodes.length - 1) {
          // Split open path into two
          const nodes1 = p.nodes.slice(0, idx + 1);
          const nodes2 = p.nodes.slice(idx);
          nodes2[0] = { ...nodes2[0], id: generateId() };

          const p1 = { ...p, nodes: nodes1 };
          const p2 = { id: generateId(), closed: false, nodes: nodes2 };

          return prev.map((x) => (x.id === p.id ? p1 : x)).concat(p2);
        }
        return prev;
      });
    }
  };

  const handleAutoClosePath = React.useCallback(() => {
    if (selectedPathId) {
      setPaths((prev) =>
        prev.map((p) => {
          if (p.id === selectedPathId && !p.closed && p.nodes.length >= 2) {
            return { ...p, closed: true };
          }
          return p;
        }),
      );
    }
  }, [selectedPathId, setPaths]);

  const getSavePayload = (status: "completed" | "draft" = "completed") => {
    const { printOverrides: _, ...restGene } = gene as any;
    const usedLayerIds = new Set(paths.map((p) => p.layerId));
    let cleanedLayers = layers.filter((layer) => usedLayerIds.has(layer.id));
    // If all layers are empty but we had layers, keep at least one to prevent missing layer issues
    if (cleanedLayers.length === 0 && layers.length > 0) {
      cleanedLayers = [layers[0]];
    }
    cleanedLayers = cleanedLayers.map((l, i) => ({
      ...l,
      orderIndex: i + 1,
      name: `图层 ${i + 1}`,
    }));

    return {
      ...restGene,
      paths,
      layers: cleanedLayers,
      brushParams,
      semanticName,
      scaleXMax,
      category,
      status: status,
    };
  };

  const handleSaveNext = () => {
    onSave(getSavePayload("completed"), "next");
  };

  const handleSavePrev = () => {
    onSave(getSavePayload("completed"), "prev");
  };

  const handleSaveCurrent = () => {
    onSave(getSavePayload("completed"), "save");
  };

  const handleSaveSmartNext = () => {
    onSave(getSavePayload("completed"), "smart_next");
  };

  const handleCloneSelectedPath = React.useCallback(() => {
    if (toolMode !== "SELECT" || !selectedPathId) return;

    const path = paths.find((p) => p.id === selectedPathId);
    if (!path) return;

    const newLayerId = generateId();
    const originalLayer = layers.find((l) => l.id === path.layerId);

    // Create new layer based on original
    const newLayer: StrokeLayer = {
      id: newLayerId,
      name: `${originalLayer?.name || "图层"} 复制`,
      orderIndex: layers.length + 1,
      visible: true,
      locked: false,
    };

    // Create new path
    const newPath = {
      ...path,
      id: generateId(),
      layerId: newLayerId,
      nodes: path.nodes.map((n) => ({ ...n, id: generateId() })),
    };

    setLayers((prev) => [...prev, newLayer]);
    setPaths((prev) => [...prev, newPath]);

    // Select the new path
    setSelectedPathId(newPath.id);
  }, [toolMode, selectedPathId, setPaths, paths, layers, setLayers]);

  const handleSaveNextRef = React.useRef(handleSaveNext);
  handleSaveNextRef.current = handleSaveNext;

  const handleSaveSmartNextRef = React.useRef(handleSaveSmartNext);
  handleSaveSmartNextRef.current = handleSaveSmartNext;

  const handleCloneSelectedPathRef = React.useRef(handleCloneSelectedPath);
  handleCloneSelectedPathRef.current = handleCloneSelectedPath;

  React.useEffect(() => {
    const handleKeyShortcut = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;

      if (
        e.code === "Space" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        handleSaveSmartNextRef.current();
      }

      if (
        e.key.toLowerCase() === "j" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        handleSaveNextRef.current();
      }

      if (
        (e.key === "+" || e.key === "=") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        handleCloneSelectedPathRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyShortcut);
    return () => window.removeEventListener("keydown", handleKeyShortcut);
  }, []);

  const activePathStats = paths.find((p) => p.id === selectedPathId);
  const activeBrushParams = activePathStats?.brushParams || brushParams;

  const activePathBBox = useMemo(() => {
    const targetPaths = [];
    if (multiSelectedPathIds.length > 0) {
      targetPaths.push(
        ...paths.filter((p) => multiSelectedPathIds.includes(p.id)),
      );
    } else if (activePathStats) {
      targetPaths.push(activePathStats);
    }

    if (targetPaths.length === 0) return null;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    targetPaths.forEach((p) => {
      if (p.nodes.length === 0) return;
      p.nodes.forEach((n) => {
        minX = Math.min(minX, n.p.x);
        minY = Math.min(minY, n.p.y);
        maxX = Math.max(maxX, n.p.x);
        maxY = Math.max(maxY, n.p.y);
      });
    });

    if (minX === Infinity) return null;
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }, [activePathStats, multiSelectedPathIds, paths]);

  const prevSuggestionsRef = useRef<any[]>([]);
  const featureCacheRef = useRef(
    new Map<string, ReturnType<typeof getPathFeatures>>(),
  );

  interface SuggestionItem {
    stroke: { path: BezierPath; id: string; tags: string[] };
    score: number;
    sMinX: number;
    sMinY: number;
    sW: number;
    sH: number;
    mockBBox: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number } | null;
  }

  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);

  useEffect(() => {
    // If active pointer interaction or dragging is occurring, suspend computation to prioritize 100% CPU for drawing
    if (isPointerInteractingRef.current || draggingRef.current) {
      return;
    }

    const timer = setTimeout(() => {
      if (isPointerInteractingRef.current || draggingRef.current) {
        return;
      }

      let mockPathStats = activePathStats;
      let mockBBox = activePathBBox;

      if (
        !mockPathStats ||
        !mockBBox ||
        (toolMode !== "PEN" &&
          toolMode !== "DOT_MATCH")
      ) {
        prevSuggestionsRef.current = [];
        setSuggestions([]);
        return;
      }
      if (mockPathStats.nodes.length < 2) {
        prevSuggestionsRef.current = [];
        setSuggestions([]);
        return;
      }

      const activeFeatures = getPathFeatures(mockPathStats);
      if (!activeFeatures) {
        prevSuggestionsRef.current = [];
        setSuggestions([]);
        return;
      }

      let extraPaths: BezierPath[] = [];
      allGenes.forEach((g) => {
        if (g.id !== gene.id && g.paths && g.paths.length > 0) {
          extraPaths.push(...g.paths.filter((p) => p.nodes.length >= 2));
        }
      });

      const candidates = [
        ...savedStrokes.map((s) => s.path),
        ...paths.filter((p) => p.nodes.length >= 2 && p.id !== mockPathStats.id),
        ...extraPaths,
      ];

      const uniqueCandidates = candidates.filter(
        (c, i, a) => a.findIndex((x) => x.id === c.id) === i,
      );

      const result = uniqueCandidates
        .map((c) => {
          let sFeatures = featureCacheRef.current.get(c.id);
          if (!sFeatures) {
            sFeatures = getPathFeatures(c);
            if (sFeatures) featureCacheRef.current.set(c.id, sFeatures);
          }

          let sMinX = sFeatures?.minX ?? 0,
            sMinY = sFeatures?.minY ?? 0;
          let sW = sFeatures?.w ?? 0,
            sH = sFeatures?.h ?? 0;
          let score = sFeatures
            ? calculateSimilarity(activeFeatures, sFeatures)
            : 0;

          if (toolMode === "DOT_MATCH" && mockBBox) {
            const activeAr = mockBBox.w / (mockBBox.w + mockBBox.h || 1);
            const candidateAr = sW / (sW + sH || 1);
            const arDiff = Math.abs(activeAr - candidateAr);
            score -= arDiff * 100;
          }

          const mockedStroke = { path: c, id: c.id, tags: [] } as any;
          return { stroke: mockedStroke, score, sMinX, sMinY, sW, sH, mockBBox };
        })
        .filter((s) => s.score > 60) // Require at least 60% similarity
        .sort((a, b) => b.score - a.score) // Sort by highest score first
        .slice(0, 3);

      prevSuggestionsRef.current = result;
      setSuggestions(result);
    }, 180);

    return () => clearTimeout(timer);
  }, [
    activePathBBox,
    savedStrokes,
    paths,
    allGenes,
    gene.id,
    toolMode,
    activePathStats,
  ]);

  const handleApplySuggestion = (suggestion: (typeof suggestions)[0]) => {
    const targetBBox = suggestion.mockBBox || activePathBBox;
    if (!targetBBox) return;

    // Scale and translate the suggested stroke to match targetBBox
    const scaleX = targetBBox.w / (suggestion.sW || 1);
    const scaleY = targetBBox.h / (suggestion.sH || 1);
    const scale = Math.min(scaleX, scaleY) || 1;

    const transformedNodes = suggestion.stroke.path.nodes.map((n) => {
      const transform = (pt: Point) => ({
        x: targetBBox.minX + (pt.x - suggestion.sMinX) * scale,
        y: targetBBox.minY + (pt.y - suggestion.sMinY) * scale,
      });
      return {
        ...n,
        id: generateId(),
        p: transform(n.p),
        cp1: n.cp1 ? transform(n.cp1) : undefined,
        cp2: n.cp2 ? transform(n.cp2) : undefined,
      };
    });

    if (toolMode === "DOT_MATCH") {
      let targetLayerId = activeLayerId;
      if (!targetLayerId && layers.length > 0) {
        targetLayerId = layers[0].id;
      }
      if (!targetLayerId) {
        const newId = generateId();
        targetLayerId = newId;
        setLayers([{ id: newId, name: "图层 1", orderIndex: 1, visible: true, locked: false }]);
        setActiveLayerId(newId);
      }
      const newPath: BezierPath = {
        ...suggestion.stroke.path,
        id: generateId(),
        layerId: targetLayerId,
        nodes: transformedNodes,
        strokeId: suggestion.stroke.id,
      };
      setPaths((prev) => [...prev, newPath]);
      setSelectedPathId(newPath.id);
      setToolMode("SELECT");
    } else {
      if (!selectedPathId) return;
      setPaths((prev) =>
        prev.map((p) => {
          if (p.id !== selectedPathId) return p;
          return {
            ...suggestion.stroke.path,
            id: p.id, // keep original ID
            layerId: p.layerId, // keep original layer ID
            nodes: transformedNodes,
            strokeId: suggestion.stroke.id,
          };
        }),
      );
      // 替换候选笔画时不应该自动新建图层，它只是替换当前选中的笔画
    }

    // setSelectedPathId(null); // maybe don't clear if we just created it?
    setSelectedPathId(null);
    setSelectedNodeId(null);
  };

  const handleSaveToLibrary = () => {
    if (!activePathStats) return;

    // Check if it already exists in the library by path ID
    const existingStrokeIndex = savedStrokes.findIndex(
      (s) => s.path.id === activePathStats.id,
    );

    if (existingStrokeIndex !== -1) {
      const existingStroke = savedStrokes[existingStrokeIndex];
      updateStroke(existingStroke.id, activePathStats);
    } else {
      // 找出当前最大的默认序列号
      let maxIndex = 0;
      savedStrokes.forEach((s) => {
        const match = s.character.match(/^笔画-(\d+)$/);
        if (match) {
          const idx = parseInt(match[1], 10);
          if (idx > maxIndex) maxIndex = idx;
        }
      });

      const nextName = `笔画-${maxIndex + 1}`;

      saveStroke({
        id: generateId(),
        character: nextName,
        path: activePathStats,
        usedInChars: [gene.displayText],
      });
    }

    setLibrarySaveSuccess(true);
    setTimeout(() => {
      setLibrarySaveSuccess(false);
    }, 1500);
  };
  handleSaveToLibraryRef.current = handleSaveToLibrary;

  const drops = useMemo(
    () =>
      paths.map((path, pIndex) => (
        <PathDrops
          key={path.id}
          path={path}
          pIndex={pIndex}
          defaultBrushParams={brushParams}
        />
      )),
    [paths, brushParams],
  );

  const handleSaveRadical = () => {
    let pathsToSave = [];
    if (multiSelectedPathIds.length > 0) {
      pathsToSave = paths.filter((p) => multiSelectedPathIds.includes(p.id));
    } else if (selectedPathId) {
      pathsToSave = paths.filter((p) => p.id === selectedPathId);
    } else {
      const visibleLayerIds = new Set(
        layers.filter((l) => l.visible).map((l) => l.id),
      );
      pathsToSave = paths.filter(
        (p) => !p.layerId || visibleLayerIds.has(p.layerId),
      );
    }

    if (pathsToSave.length === 0) {
      alert("请先选中要保存的路径，或确保有可见路径");
      return;
    }
    const name = `偏旁 ${radicals.length + 1}`;
    addRadical(name, pathsToSave, gene.displayText);
    setMultiSelectedPathIds([]);
    setSelectedPathId(null);
    setRadicalSaveSuccess(true);
    setTimeout(() => {
      setRadicalSaveSuccess(false);
    }, 1500);
  };

  const handleExportRadicals = () => {
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(radicals, null, 2));
    const dl = document.createElement("a");
    dl.setAttribute("href", dataStr);
    dl.setAttribute("download", "siyuan_radical_library.json");
    dl.click();
  };

  const handleImportRadicals = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const content = evt.target?.result as string;
        const data = JSON.parse(content);
        if (Array.isArray(data)) {
          importRadicals(data);
        } else {
          alert("导入失败：JSON 根节点必须为数组");
        }
      } catch (err) {
        alert("导入失败：非有效 JSON 格式");
      }
    };
    reader.readAsText(file);
    e.target.value = ""; // Reset
  };

  const handleExportStrokes = () => {
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(savedStrokes, null, 2));
    const dl = document.createElement("a");
    dl.setAttribute("href", dataStr);
    dl.setAttribute("download", "siyuan_stroke_library.json");
    dl.click();
  };

  const handleImportStrokes = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const content = evt.target?.result as string;
        const data = JSON.parse(content);
        if (Array.isArray(data)) {
          importStrokes(data);
        } else {
          alert("导入失败：JSON 根节点必须为数组");
        }
      } catch (err) {
        alert("导入失败：非有效 JSON 格式");
      }
    };
    reader.readAsText(file);
    e.target.value = ""; // Reset
  };

  const handleUpdateBrushParams = (
    updater: (prev: BrushParams) => BrushParams,
  ) => {
    if (selectedPathId) {
      setPaths((prev) =>
        prev.map((p) => {
          if (p.id === selectedPathId) {
            return { ...p, brushParams: updater(p.brushParams || brushParams) };
          }
          return p;
        }),
      );
    }
  };

  const handleUpdateNodeWidthRatio = (nodeIndex: number, newRatio: number, side?: 'in' | 'out' | 'both') => {
    if (!selectedPathId) return;
    const clamped = Math.max(
      0.1,
      Math.min(2.0, Math.round(newRatio * 100) / 100),
    );
    setPaths((prev) =>
      prev.map((p) => {
        if (p.id !== selectedPathId) return p;
        const newNodes = p.nodes.map((n, idx) => {
          if (idx === nodeIndex) {
            if (side === 'in') {
              return { ...n, widthRatioIn: clamped };
            } else if (side === 'out') {
              return { ...n, widthRatioOut: clamped };
            } else {
              return { ...n, widthRatio: clamped, widthRatioIn: clamped, widthRatioOut: clamped };
            }
          }
          return n;
        });
        const currentBp = p.brushParams || brushParams;
        const nextBp = { ...currentBp };
        if (nodeIndex === 0) {
          nextBp.startWidthRatio = clamped;
        }
        if (nodeIndex === p.nodes.length - 1 && !p.closed) {
          nextBp.endWidthRatio = clamped;
        }
        return {
          ...p,
          nodes: newNodes,
          brushParams: nextBp,
        };
      }),
    );
  };

  const handleToggleNodeSplitRatio = (nodeIndex: number, split: boolean) => {
    if (!selectedPathId) return;
    setPaths((prev) =>
      prev.map((p) => {
        if (p.id !== selectedPathId) return p;
        const newNodes = p.nodes.map((n, idx) => {
          if (idx === nodeIndex) {
            if (split) {
              const ratio = typeof n.widthRatio === 'number' ? n.widthRatio : 1.0;
              return { ...n, splitRatio: true, widthRatioIn: ratio, widthRatioOut: ratio };
            } else {
              const ratioIn = typeof n.widthRatioIn === 'number' ? n.widthRatioIn : (n.widthRatio ?? 1.0);
              const ratioOut = typeof n.widthRatioOut === 'number' ? n.widthRatioOut : (n.widthRatio ?? 1.0);
              const avg = Math.round(((ratioIn + ratioOut) / 2) * 100) / 100;
              return { ...n, splitRatio: false, widthRatio: avg, widthRatioIn: avg, widthRatioOut: avg };
            }
          }
          return n;
        });
        return { ...p, nodes: newNodes };
      })
    );
  };


  const [customRotationStr, setCustomRotationStr] = useState("45");

  const applyGeometryTransform = (transformFn: (pt: Point) => Point) => {
    const targetIds =
      multiSelectedPathIds.length > 0
        ? multiSelectedPathIds
        : selectedPathId
          ? [selectedPathId]
          : [];
    if (targetIds.length === 0) return;

    setPaths((prev) =>
      prev.map((p) => {
        if (!targetIds.includes(p.id)) return p;
        return {
          ...p,
          nodes: p.nodes.map((n) => ({
            ...n,
            p: transformFn(n.p),
            ...(n.cp1 ? { cp1: transformFn(n.cp1) } : {}),
            ...(n.cp2 ? { cp2: transformFn(n.cp2) } : {}),
          })),
        };
      }),
    );
  };

  const handleMirrorHorizontal = () => {
    if (
      (!selectedPathId && multiSelectedPathIds.length === 0) ||
      !activePathBBox
    )
      return;
    const cx = activePathBBox.minX + activePathBBox.w / 2;
    applyGeometryTransform((pt) => ({ x: cx - (pt.x - cx), y: pt.y }));
  };

  const handleMirrorVertical = () => {
    if (
      (!selectedPathId && multiSelectedPathIds.length === 0) ||
      !activePathBBox
    )
      return;
    const cy = activePathBBox.minY + activePathBBox.h / 2;
    applyGeometryTransform((pt) => ({ x: pt.x, y: cy - (pt.y - cy) }));
  };

  const handleRotate = (angleDegrees: number) => {
    if (
      (!selectedPathId && multiSelectedPathIds.length === 0) ||
      !activePathBBox
    )
      return;
    const radians = (angleDegrees * Math.PI) / 180;
    const cx = activePathBBox.minX + activePathBBox.w / 2;
    const cy = activePathBBox.minY + activePathBBox.h / 2;
    applyGeometryTransform((pt) => {
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      return {
        x: cx + dx * Math.cos(radians) - dy * Math.sin(radians),
        y: cy + dx * Math.sin(radians) + dy * Math.cos(radians),
      };
    });
  };

  const [customScalePercentStr, setCustomScalePercentStr] = useState("120");

  const handleScalePercent = (percent: number) => {
    if (
      (!selectedPathId && multiSelectedPathIds.length === 0) ||
      !activePathBBox
    )
      return;
    const factor = percent / 100;
    const cx = activePathBBox.minX + activePathBBox.w / 2;
    const cy = activePathBBox.minY + activePathBBox.h / 2;
    applyGeometryTransform((pt) => {
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      return {
        x: cx + dx * factor,
        y: cy + dy * factor,
      };
    });
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950 isolate font-sans">
      <div className="h-10 border-b border-zinc-800 flex items-center px-4 justify-between shrink-0 bg-zinc-950 z-10">
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={onClose}
            className="p-1 hover:bg-zinc-800 rounded-md text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-zinc-500 ml-1">字体与基因采集</span>
          <span className="text-zinc-700">/</span>
          <span className="text-zinc-100 font-medium">
            文字基因临摹工作台: {gene.displayText}
          </span>
        </div>

        <div className="flex gap-2 items-center">
          <button
            onClick={() => {
              onSave(getSavePayload("completed"), "smart_next");
            }}
            className="px-3 py-1 text-[11px] rounded bg-fuchsia-600/20 hover:bg-fuchsia-600/30 text-fuchsia-400 font-medium transition-colors border border-fuchsia-700/50 flex items-center gap-1 shadow-sm"
          >
            保存并智能下一个
          </button>

          <button
            onClick={() => {
              onSave(getSavePayload("draft"), "close");
            }}
            className="px-3 py-1 text-[11px] rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-medium transition-colors border border-zinc-700 shadow-sm"
          >
            暂存并返回
          </button>

          <div className="flex bg-zinc-900 border border-zinc-700 rounded overflow-hidden shadow-sm">
            <button
              onClick={handleSavePrev}
              className="px-3 py-1 text-[11px] hover:bg-zinc-800 text-zinc-300 font-medium transition-colors border-r border-zinc-700"
              title="保存并处理上一个"
            >
              ← 上一个
            </button>
            <button
              onClick={handleSaveCurrent}
              className="px-3 py-1 text-[11px] hover:bg-zinc-800 text-sky-400 font-medium transition-colors border-r border-zinc-700"
              title="单独保存当前"
            >
              💾 单独保存
            </button>
            <button
              onClick={handleSaveNext}
              className="px-3 py-1 text-[11px] bg-sky-600 hover:bg-sky-500 text-white font-bold transition-colors"
            >
              保存并下一个 →
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden min-h-0 bg-zinc-950">
        <div
          className="flex-1 flex items-center justify-center bg-zinc-950 relative overflow-hidden"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={(e) => {
            setPenHoverPt(null);
            setFreehandHoverPt(null);
            handlePointerUp(e);
          }}
          onWheel={handleCanvasWheel}
        >
          {/* Quick Actions (Floating Bottom Left) */}
          <div className="absolute bottom-4 left-4 z-20 flex gap-2">
            <div className="flex bg-zinc-900/90 backdrop-blur rounded-lg border border-zinc-800 shadow-xl p-1">
              <div className="w-px bg-zinc-800 my-1 mx-1" />
              <button
                onClick={handleUndo}
                disabled={pathState.past.length === 0}
                className="p-2 rounded-md hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent text-zinc-300 transition-colors"
                title="撤销 (Ctrl+Z)"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <div className="w-px bg-zinc-800 my-1 mx-1" />
              <button
                onClick={handleRedo}
                disabled={pathState.future.length === 0}
                className="p-2 rounded-md hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent text-zinc-300 transition-colors"
                title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              <div className="w-px bg-zinc-800 my-1 mx-1" />
              <div className="group relative">
                <button className="p-2 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-300 transition-colors cursor-help">
                  <Keyboard className="w-4 h-4" />
                </button>
                <div className="absolute bottom-full left-0 mb-2 w-64 bg-zinc-900/95 backdrop-blur-md border border-zinc-700 p-3 rounded-lg shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity">
                  <div className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-3 border-b border-zinc-800 pb-2">
                    常用快捷键
                  </div>
                  <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-xs text-zinc-300">
                    <span>钢笔工具</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Q
                    </span>
                    <span>选择工具</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      V
                    </span>
                    <span>加选路径/锚点</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Shift+点击
                    </span>
                    <span>减选路径/锚点</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Alt+点击
                    </span>
                    <span>撤销修改</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Ctrl+Z
                    </span>
                    <span>重做修改</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Ctrl+Y
                    </span>
                    <span>删除选中</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Delete / Backspace
                    </span>
                    <span>快速复制</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      +
                    </span>
                    <span>结束路径</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      A / Esc
                    </span>
                    <span>保存并下一个</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      Space
                    </span>
                    <span>新建图层</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      F
                    </span>
                    <span>保存为笔画</span>
                    <span className="text-sky-400 font-mono bg-sky-950/30 px-1 rounded">
                      S
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Transform Panel (Floating Bottom Right) */}
          {toolMode === "TRANSFORM" &&
            (selectedPathId || multiSelectedPathIds.length > 0) && (
              <div className="absolute bottom-24 right-4 z-20 flex bg-zinc-900/90 backdrop-blur rounded-lg border border-zinc-800 shadow-xl p-1 gap-1">
                <button
                  onClick={handleMirrorHorizontal}
                  className="p-2 rounded-md hover:bg-zinc-800 text-zinc-300 transition-colors"
                  title="水平翻转镜像"
                >
                  <FlipHorizontal className="w-4 h-4" />
                </button>
                <button
                  onClick={handleMirrorVertical}
                  className="p-2 rounded-md hover:bg-zinc-800 text-zinc-300 transition-colors"
                  title="垂直翻转镜像"
                >
                  <FlipVertical className="w-4 h-4" />
                </button>
                <div className="w-px bg-zinc-800 my-1 mx-1" />
                <button
                  onClick={() => handleRotate(180)}
                  className="relative p-2 rounded-md hover:bg-zinc-800 text-zinc-300 transition-colors"
                  title="旋转180°"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="text-[9px] absolute bottom-0 right-0 font-mono text-zinc-500 font-bold scale-75">
                    180
                  </span>
                </button>
                <button
                  onClick={() => handleRotate(90)}
                  className="relative p-2 rounded-md hover:bg-zinc-800 text-zinc-300 transition-colors"
                  title="顺时针旋转90°"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="text-[9px] absolute bottom-0 right-0 font-mono text-zinc-500 font-bold scale-75">
                    90
                  </span>
                </button>
                <div className="w-px bg-zinc-800 my-1 mx-1" />
                <div className="flex items-center mx-1 gap-1 h-8 self-center">
                  <input
                    type="text"
                    value={customRotationStr}
                    onChange={(e) => setCustomRotationStr(e.target.value)}
                    className="w-10 h-7 bg-zinc-950 border border-zinc-700 rounded text-center text-xs text-zinc-300 focus:outline-none focus:border-sky-500"
                    placeholder="角度"
                    title="自定义旋转角度"
                  />
                  <button
                    onClick={() => {
                      const deg = parseFloat(customRotationStr);
                      if (!isNaN(deg)) handleRotate(deg);
                    }}
                    className="h-7 px-2 bg-zinc-800 hover:bg-sky-600 hover:text-white text-zinc-300 rounded text-[10px] transition-colors"
                  >
                    旋转
                  </button>
                </div>
                <div className="w-px bg-zinc-800 my-1 mx-1" />
                <div className="flex items-center mx-1 gap-1 h-8 self-center">
                  <input
                    type="text"
                    value={customScalePercentStr}
                    onChange={(e) => setCustomScalePercentStr(e.target.value)}
                    className="w-12 h-7 bg-zinc-950 border border-zinc-700 rounded text-center text-xs text-zinc-300 focus:outline-none focus:border-sky-500"
                    placeholder="120%"
                    title="放大缩小百分比(e.g., 120)"
                  />
                  <button
                    onClick={() => {
                      const scale = parseFloat(customScalePercentStr);
                      if (!isNaN(scale)) handleScalePercent(scale);
                    }}
                    className="h-7 px-2 bg-zinc-800 hover:bg-sky-600 hover:text-white text-zinc-300 rounded text-[10px] transition-colors"
                  >
                    缩放
                  </button>
                </div>
              </div>
            )}

          {/* Right Floating Panels Container */}
          <div className="absolute top-4 right-4 flex flex-col gap-4 items-end pointer-events-none z-20">
            {/* 笔画库自动匹配推荐 (Floating suggestions) */}
            {suggestions.length > 0 &&
              (selectedPathId || toolMode === "DOT_MATCH") && (
                <div className="flex flex-col gap-4 pointer-events-auto shrink-0">
                  {suggestions.slice(0, 3).map((sug, i) => (
                    <button
                      key={i}
                      onClick={() => handleApplySuggestion(sug)}
                      className="group flex flex-col items-center hover:-translate-y-1 transition-transform"
                      title="点击替换"
                    >
                      <div className="w-[140px] h-[140px] bg-zinc-950 rounded shadow-2xl border border-zinc-800 group-hover:border-sky-500 relative flex items-center justify-center overflow-hidden shrink-0 cursor-pointer">
                        {/* Tian Zi Ge */}
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                          <div className="w-full h-full border border-rose-900/40 relative">
                            <div className="absolute top-1/2 left-0 w-full h-px border-t border-dashed border-rose-900/40"></div>
                            <div className="absolute top-0 left-1/2 w-px h-full border-l border-dashed border-rose-900/40"></div>
                          </div>
                        </div>
                        <svg
                          viewBox="0 0 600 600"
                          className="w-[120%] h-[120%] -left-[10%] -top-[10%] absolute"
                        >
                          <RenderedPath
                            path={sug.stroke.path}
                            brushParams={
                              sug.stroke.path.brushParams || brushParams
                            }
                            color="#38bdf8"
                          />
                        </svg>
                        <div className="absolute top-1.5 right-1.5 bg-zinc-900/80 backdrop-blur-sm border border-zinc-700/50 text-[10px] font-mono px-1.5 py-0.5 rounded text-sky-300">
                          {sug.score}%
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
          </div>

          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage: "radial-gradient(#3f3f46 1px, transparent 1px)",
              backgroundSize: `${20 * viewTransform.scale}px ${20 * viewTransform.scale}px`,
              backgroundPosition: `${viewTransform.x}px ${viewTransform.y}px`,
            }}
          ></div>

          <div
            className="relative w-[700px] h-[700px] border border-zinc-800/50 shadow-2xl"
            style={{
              cursor:
                toolMode === "HAND"
                  ? isPanningRef.current
                    ? "grabbing"
                    : "grab"
                  : toolMode === "PEN"
                    ? "crosshair"
                    : toolMode === "ERASER" || toolMode === "ADD_POINT"
                      ? "cell"
                      : "default",
              transform: `translate(${viewTransform.x}px, ${viewTransform.y}px) scale(${viewTransform.scale})`,
              transformOrigin: "center",
            }}
          >
            {/* Tian Zi Ge (田字格) */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-[660px] h-[660px] border border-rose-900/50 relative">
                <div className="absolute top-1/2 left-0 w-full h-px border-t border-dashed border-rose-900/50 fade-lines"></div>
                <div className="absolute left-1/2 top-0 h-full w-px border-l border-dashed border-rose-900/50 fade-lines"></div>
              </div>
            </div>

            <div className="absolute inset-0 flex items-center justify-center">
              {/* Dummy div to keep structure if needed */}
            </div>

            <svg
              ref={svgRef}
              viewBox="0 0 600 600"
              onPointerDown={handlePointerDownSVG}
              onDoubleClick={handleDoubleClick}
              className="absolute w-[120%] h-[120%] -left-[10%] -top-[10%] overflow-visible"
            >
              <rect width="600" height="600" fill="transparent" />

              {/* Ghost Layer Background Font */}
              {!editingRadicalId &&
                !editingStrokeId &&
                gene.category !== "笔画" &&
                gene.category !== "偏旁/部件" &&
                (ghostLayer ? (
                  <path
                    d={ghostLayer.d}
                    transform={ghostLayer.transform}
                    fill="rgba(255, 255, 255, 0.12)"
                    stroke="none"
                    className="pointer-events-none"
                  />
                ) : (
                  <text
                    x="300"
                    y="300"
                    fontSize="360"
                    fontFamily="serif"
                    fill="rgba(244, 244, 245, 0.1)"
                    textAnchor="middle"
                    dominantBaseline="central"
                    pointerEvents="none"
                    className="select-none"
                  >
                    {gene.displayText}
                  </text>
                ))}

              {drops}

              {/* Paths outline & interaction layers */}
              {paths.map((path) => {
                const segments = path.closed
                  ? path.nodes.length
                  : path.nodes.length - 1;
                const renderLayers = [];

                // Visual Skeleton (flattened shape)
                renderLayers.push(
                  <path
                    key={`skel_${path.id}`}
                    d={generateSVGPath(path)}
                    fill="none"
                    stroke={
                      selectedPathId === path.id ||
                      multiSelectedPathIds.includes(path.id)
                        ? "#ffffff"
                        : "rgba(255,255,255,0.2)"
                    }
                    strokeWidth="2"
                    strokeDasharray="6 6"
                    className="pointer-events-none"
                  />,
                );

                for (let i = 0; i < segments; i++) {
                  const n1 = path.nodes[i];
                  const n2 = path.nodes[(i + 1) % path.nodes.length];

                  // Interaction hit area (raw segments)
                  const dHit = `M ${n1.p.x},${n1.p.y} C ${n1.cp2?.x || n1.p.x},${n1.cp2?.y || n1.p.y} ${n2.cp1?.x || n2.p.x},${n2.cp1?.y || n2.p.y} ${n2.p.x},${n2.p.y}`;
                  renderLayers.push(
                    <path
                      key={`hit_${path.id}_${i}`}
                      d={dHit}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="20"
                      onPointerDown={(e) => handleSegmentClick(e, path.id, i)}
                      style={{
                        cursor:
                          toolMode === "PEN" || toolMode === "ADD_POINT"
                            ? "cell"
                            : "pointer",
                      }}
                    />,
                  );
                }

                // Add Layer Number Indicator
                const curLayer = layers.find((l) => l.id === path.layerId);
                if (curLayer && path.nodes.length > 0) {
                  const firstNode = path.nodes[0];
                  renderLayers.push(
                    <g
                      key={`layer_num_${path.id}`}
                      className="pointer-events-none select-none"
                    >
                      <circle
                        cx={firstNode.p.x - 12}
                        cy={firstNode.p.y - 12}
                        r="8"
                        fill="#38bdf8"
                      />
                      <text
                        x={firstNode.p.x - 12}
                        y={firstNode.p.y - 12}
                        fill="#09090b"
                        fontSize="10"
                        fontWeight="bold"
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {curLayer.orderIndex}
                      </text>
                    </g>,
                  );
                }

                return <g key={`path_${path.id}`}>{renderLayers}</g>;
              })}

              {/* Nodes & Handles for selected path */}
              {paths.map((p) => {
                if (p.id !== selectedPathId && toolMode !== "ERASER")
                  return null;
                if (toolMode === "TRANSFORM") return null;
                return p.nodes.map((n) => (
                  <g key={`node_${p.id}_${n.id}`}>
                    {n.cp1 && toolMode !== "ERASER" && (
                      <>
                        <line
                          x1={n.p.x}
                          y1={n.p.y}
                          x2={n.cp1.x}
                          y2={n.cp1.y}
                          stroke="#0ea5e9"
                          strokeWidth="1"
                          opacity="0.5"
                          className="pointer-events-none"
                        />
                        <circle
                          cx={n.cp1.x}
                          cy={n.cp1.y}
                          r="4"
                          fill="#0ea5e9"
                          onPointerDown={(e) => startDrag(e, p.id, n.id, "cp1")}
                          style={{
                            cursor: toolMode === "SELECT" ? "move" : "default",
                          }}
                        />
                      </>
                    )}
                    {n.cp2 && toolMode !== "ERASER" && (
                      <>
                        <line
                          x1={n.p.x}
                          y1={n.p.y}
                          x2={n.cp2.x}
                          y2={n.cp2.y}
                          stroke="#0ea5e9"
                          strokeWidth="1"
                          opacity="0.5"
                          className="pointer-events-none"
                        />
                        <circle
                          cx={n.cp2.x}
                          cy={n.cp2.y}
                          r="4"
                          fill="#0ea5e9"
                          onPointerDown={(e) => startDrag(e, p.id, n.id, "cp2")}
                          style={{
                            cursor: toolMode === "SELECT" ? "move" : "default",
                          }}
                        />
                      </>
                    )}
                    <circle
                      cx={n.p.x}
                      cy={n.p.y}
                      r={
                        selectedNodes.some((sn) => sn.nodeId === n.id)
                          ? "6"
                          : "5"
                      }
                      fill={
                        selectedNodes.some((sn) => sn.nodeId === n.id)
                          ? selectedNodeId === n.id
                            ? "#ffffff"
                            : "#3b82f6"
                          : toolMode === "ERASER"
                            ? "#f43f5e"
                            : "#eab308"
                      }
                      stroke="#27272a"
                      strokeWidth="2"
                      onPointerDown={(e) => startDrag(e, p.id, n.id, "p")}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setPaths((prev) =>
                          prev.map((path) => {
                            if (path.id !== p.id) return path;
                            return {
                              ...path,
                              nodes: path.nodes.map((node) => {
                                if (node.id !== n.id) return node;
                                if (node.cp1 || node.cp2) {
                                  // remove handles
                                  const { cp1, cp2, ...rest } = node;
                                  return rest;
                                } else {
                                  // generate handles
                                  return {
                                    ...node,
                                    cp1: { x: node.p.x - 20, y: node.p.y },
                                    cp2: { x: node.p.x + 20, y: node.p.y },
                                  };
                                }
                              }),
                            };
                          }),
                        );
                      }}
                      style={{
                        cursor: toolMode === "ERASER" ? "cell" : "move",
                      }}
                    />
                  </g>
                ));
              })}

              {toolMode === "TRANSFORM" &&
                activePathBBox &&
                (selectedPathId || multiSelectedPathIds.length > 0) && (
                  <g>
                    <rect
                      x={activePathBBox.minX}
                      y={activePathBBox.minY}
                      width={activePathBBox.w}
                      height={activePathBBox.h}
                      fill="transparent"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                      className="cursor-move outline-none"
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_move")
                      }
                    />
                    <rect
                      x={activePathBBox.minX - 5}
                      y={activePathBBox.minY - 5}
                      width="10"
                      height="10"
                      fill="#09090b"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      style={{ cursor: "nwse-resize" }}
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_nw")
                      }
                    />
                    <rect
                      x={activePathBBox.maxX - 5}
                      y={activePathBBox.minY - 5}
                      width="10"
                      height="10"
                      fill="#09090b"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      style={{ cursor: "nesw-resize" }}
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_ne")
                      }
                    />
                    <rect
                      x={activePathBBox.minX - 5}
                      y={activePathBBox.maxY - 5}
                      width="10"
                      height="10"
                      fill="#09090b"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      style={{ cursor: "nesw-resize" }}
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_sw")
                      }
                    />
                    <rect
                      x={activePathBBox.maxX - 5}
                      y={activePathBBox.maxY - 5}
                      width="10"
                      height="10"
                      fill="#09090b"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      style={{ cursor: "nwse-resize" }}
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_se")
                      }
                    />

                    {/* Rotation Handle */}
                    <circle
                      cx={activePathBBox.minX + activePathBBox.w / 2}
                      cy={activePathBBox.minY - 20}
                      r="5"
                      fill="#09090b"
                      stroke="#f59e0b"
                      strokeWidth="2"
                      style={{ cursor: "pointer" }}
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_rotate")
                      }
                    />
                    {/* Rotation Connection Line */}
                    <line
                      x1={activePathBBox.minX + activePathBBox.w / 2}
                      y1={activePathBBox.minY}
                      x2={activePathBBox.minX + activePathBBox.w / 2}
                      y2={activePathBBox.minY - 15}
                      stroke="#f59e0b"
                      strokeWidth="1.5"
                    />

                    {/* Pivot Handle */}
                    <circle
                      cx={
                        transformPivot
                          ? transformPivot.x
                          : activePathBBox.minX + activePathBBox.w / 2
                      }
                      cy={
                        transformPivot
                          ? transformPivot.y
                          : activePathBBox.minY + activePathBBox.h / 2
                      }
                      r="4"
                      fill="#f59e0b"
                      stroke="#09090b"
                      strokeWidth="1"
                      style={{ cursor: "move" }}
                      onPointerDown={(e) =>
                        startTransformDrag(e, "transform_pivot")
                      }
                    />
                  </g>
                )}

              {/* PEN Tool Rubberband Preview */}
              {toolMode === "PEN" && penHoverPt && selectedPathId && (() => {
                const activePath = paths.find((p) => p.id === selectedPathId);
                if (!activePath || activePath.closed || activePath.nodes.length === 0) return null;
                const lastNode = activePath.nodes[activePath.nodes.length - 1];
                return (
                  <g className="pointer-events-none">
                    <line
                      x1={lastNode.p.x}
                      y1={lastNode.p.y}
                      x2={penHoverPt.x}
                      y2={penHoverPt.y}
                      stroke={penHoverPt.isShiftSnapped ? "#38bdf8" : "rgba(56, 189, 248, 0.7)"}
                      strokeWidth={penHoverPt.isShiftSnapped ? "2" : "1.5"}
                      strokeDasharray="4 4"
                    />
                    <circle
                      cx={penHoverPt.x}
                      cy={penHoverPt.y}
                      r={penHoverPt.isShiftSnapped ? "5" : "3.5"}
                      fill={penHoverPt.isShiftSnapped ? "#38bdf8" : "#0284c7"}
                      fillOpacity={penHoverPt.isShiftSnapped ? 1 : 0.4}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    {penHoverPt.isShiftSnapped && (
                      <g transform={`translate(${penHoverPt.x + 8}, ${penHoverPt.y - 8})`}>
                        <rect
                          x="-2"
                          y="-10"
                          width="58"
                          height="14"
                          rx="3"
                          fill="rgba(14, 165, 233, 0.9)"
                        />
                        <text
                          x="2"
                          y="0"
                          fill="#ffffff"
                          fontSize="9"
                          fontWeight="bold"
                          className="select-none font-sans"
                        >
                          SHIFT 直线
                        </text>
                      </g>
                    )}
                  </g>
                );
              })()}

              {freehandPts.length > 0 && (
                <g className="pointer-events-none">
                  <polyline
                    points={[
                      ...freehandPts,
                      ...(freehandHoverPt ? [freehandHoverPt] : []),
                    ]
                      .map((p) => `${p.x},${p.y}`)
                      .join(" ")}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="shadow-sm drop-shadow-md"
                  />
                  {freehandHoverPt && (
                    <>
                      <circle
                        cx={freehandHoverPt.x}
                        cy={freehandHoverPt.y}
                        r="4"
                        fill="#ef4444"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                      {freehandHoverPt.isShiftSnapped && (
                        <g transform={`translate(${freehandHoverPt.x + 8}, ${freehandHoverPt.y - 8})`}>
                          <rect
                            x="-2"
                            y="-10"
                            width="58"
                            height="14"
                            rx="3"
                            fill="rgba(239, 68, 68, 0.9)"
                          />
                          <text
                            x="2"
                            y="0"
                            fill="#ffffff"
                            fontSize="9"
                            fontWeight="bold"
                            className="select-none font-sans"
                          >
                            SHIFT 直线
                          </text>
                        </g>
                      )}
                    </>
                  )}
                </g>
              )}


              {snapTarget && (
                <circle
                  cx={
                    paths
                      .find((p) => p.id === snapTarget.pathId)
                      ?.nodes.find((n) => n.id === snapTarget.nodeId)?.p.x || 0
                  }
                  cy={
                    paths
                      .find((p) => p.id === snapTarget.pathId)
                      ?.nodes.find((n) => n.id === snapTarget.nodeId)?.p.y || 0
                  }
                  r="10"
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="2"
                  className="pointer-events-none"
                />
              )}
            </svg>
          </div>

          <div className="absolute top-1/2 -translate-y-1/2 left-4 flex flex-col gap-3 z-10">
            <div className="bg-zinc-900/80 border border-zinc-800 p-1.5 rounded-lg backdrop-blur-sm flex flex-col gap-1 shadow-lg">
              <button
                title="选择 (Shift加选, Alt减选)"
                onClick={() => setToolMode("SELECT")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${toolMode === "SELECT" ? "bg-sky-500 text-zinc-950" : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300"}`}
              >
                <MousePointer2 className="w-4 h-4 fill-current" />
              </button>
              <button
                title="选择放大缩小工具 (自由变换)"
                onClick={() => setToolMode("TRANSFORM")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${toolMode === "TRANSFORM" ? "bg-sky-500 text-zinc-950" : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300"}`}
              >
                <Maximize className="w-4 h-4 fill-current" />
              </button>
              <button
                title="平移视图 (或按住鼠标中键)"
                onClick={() => setToolMode("HAND")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${toolMode === "HAND" ? "bg-sky-500 text-zinc-950" : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300"}`}
              >
                <Hand className="w-4 h-4 fill-current" />
              </button>
              <button
                title="钢笔工具 (精细勾边，按住Shift强制正交/45°直线)"
                onClick={() => setToolMode("PEN")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${toolMode === "PEN" ? "bg-sky-500 text-zinc-950" : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300"}`}
              >
                <PenTool className="w-4 h-4 fill-current" />
              </button>
              <button
                title="加点 (在路径上点击添加节点)"
                onClick={() => setToolMode("ADD_POINT")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${toolMode === "ADD_POINT" ? "bg-sky-500 text-zinc-950" : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300"}`}
              >
                <PlusCircle className="w-4 h-4 fill-current" />
              </button>
              <button
                title="橡皮擦 (点对点删除)"
                onClick={() => setToolMode("ERASER")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${toolMode === "ERASER" ? "bg-sky-500 text-zinc-950" : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-300"}`}
              >
                <Eraser className="w-4 h-4 fill-current" />
              </button>
            </div>

            <div className="bg-zinc-900/80 border border-zinc-800 p-1.5 rounded-lg backdrop-blur-sm flex flex-col gap-1 shadow-lg">
              <button
                title="放大 (Ctrl+滚轮上)"
                onClick={() =>
                  setViewTransform((prev) => ({
                    ...prev,
                    scale: Math.min(prev.scale * 1.2, 5),
                  }))
                }
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-sky-400 transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                title="缩小 (Ctrl+滚轮下)"
                onClick={() =>
                  setViewTransform((prev) => ({
                    ...prev,
                    scale: Math.max(prev.scale / 1.2, 0.1),
                  }))
                }
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-sky-400 transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                title="适应屏幕"
                onClick={() => setViewTransform({ scale: 1, x: 0, y: 0 })}
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-sky-400 transition-colors"
              >
                <Maximize className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-zinc-900/80 border border-zinc-800 p-1.5 rounded-lg backdrop-blur-sm flex flex-col gap-1 shadow-lg">
              <button
                title="删除路径"
                onClick={handleDeletePath}
                disabled={!selectedPathId}
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-rose-900/60 disabled:opacity-40 disabled:hover:bg-zinc-800 text-zinc-400 hover:text-rose-400 disabled:text-zinc-600 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                title="清空当前所有路径"
                onClick={handleClearPaths}
                disabled={paths.length === 0}
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-rose-900/60 disabled:opacity-40 disabled:hover:bg-zinc-800 text-zinc-400 hover:text-rose-400 disabled:text-zinc-600 transition-colors"
              >
                <Bomb className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-zinc-900/80 border border-zinc-800 p-1.5 rounded-lg backdrop-blur-sm flex flex-col gap-1 shadow-lg">
              <button
                title="在选中节点处断开"
                onClick={handleBreakPath}
                disabled={!selectedNodeId}
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-sky-900/60 disabled:opacity-40 disabled:hover:bg-zinc-800 text-zinc-400 hover:text-sky-400 disabled:text-zinc-600 transition-colors"
              >
                <Unlink className="w-4 h-4" />
              </button>
              <button
                title="自动闭合选中路径"
                onClick={handleAutoClosePath}
                disabled={!selectedPathId || activePathStats?.closed !== false}
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-emerald-900/60 disabled:opacity-40 disabled:hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 disabled:text-zinc-600 transition-colors"
              >
                <Link className="w-4 h-4" />
              </button>
              <button
                title="焊接两处选中的节点"
                onClick={handleWeldNodes}
                disabled={selectedNodes.length !== 2}
                className="w-8 h-8 rounded flex items-center justify-center bg-zinc-800 hover:bg-fuchsia-900/60 disabled:opacity-40 disabled:hover:bg-zinc-800 text-zinc-400 hover:text-fuchsia-400 disabled:text-zinc-600 transition-colors"
              >
                <Combine className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2 z-20">
            <div className="flex items-center gap-2">
              <div className="flex bg-zinc-900/90 backdrop-blur rounded-lg border border-zinc-800 shadow-xl p-1 gap-1">
                {[5, 10, 20].map((step) => (
                  <button
                    key={step}
                    onClick={() =>
                      setArrowStepSize(arrowStepSize === step ? 1 : step)
                    }
                    className={`px-2 py-1 rounded text-[10px] font-mono transition-colors ${arrowStepSize === step ? "bg-sky-500/20 text-sky-400" : "hover:bg-zinc-800 text-zinc-400 hover:text-zinc-300"}`}
                    title={`移动 ${step} 像素`}
                  >
                    {step}px
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <aside className="w-72 border-l border-zinc-800 bg-zinc-900 p-4 shrink-0 flex flex-col gap-6 overflow-y-auto custom-scrollbar">
          <section>
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-3 flex items-center justify-between">
              <span>图层</span>
              <button
                onClick={() => {
                  if (toolMode === "PEN" && selectedPathId) {
                    setPaths((prev) =>
                      prev.filter(
                        (p) => p.id !== selectedPathId || p.nodes.length > 1,
                      ),
                    );
                    setSelectedPathId(null);
                    setSelectedNodeId(null);
                  }
                  let newId = generateId();
                  setLayers((prev) => {
                    const nextNum =
                      Math.max(
                        0,
                        ...prev.map((l) => {
                          const m = l.name.match(/图层\s*(\d+)/);
                          return m ? parseInt(m[1]) : 0;
                        }),
                      ) + 1;
                    const newLayer = {
                      id: newId,
                      name: `图层 ${nextNum}`,
                      orderIndex:
                        prev.length > 0
                          ? Math.max(...prev.map((l) => l.orderIndex)) + 1
                          : 1,
                      visible: true,
                      locked: false,
                    };
                    return [...prev, newLayer];
                  });
                  setActiveLayerId(newId);
                }}
                className="text-[10px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-2 py-0.5 rounded transition-colors"
              >
                + 新建
              </button>
            </h3>
            <div className="space-y-1">
              {layers.map((layer) => (
                <div
                  key={layer.id}
                  className={`flex flex-col gap-1 p-2 rounded text-xs cursor-pointer transition-colors ${activeLayerId === layer.id ? "bg-sky-500/20 border border-sky-500/50 text-sky-400" : "bg-zinc-950 border border-zinc-800 text-zinc-400 hover:bg-zinc-800"}`}
                  onClick={() => setActiveLayerId(layer.id)}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{layer.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] bg-zinc-900 border border-zinc-700 w-5 h-5 flex items-center justify-center rounded">
                        {layer.orderIndex}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (layers.length === 1) return;

                          const newLayers = layers.filter(
                            (l) => l.id !== layer.id,
                          );
                          newLayers.forEach((l, i) => {
                            l.orderIndex = i + 1;
                            l.name = `图层 ${i + 1}`;
                          });
                          setLayers(newLayers);
                          if (activeLayerId === layer.id) {
                            setActiveLayerId(newLayers[0].id);
                          }

                          setPaths((prev) =>
                            prev.filter((p) => p.layerId !== layer.id),
                          );
                        }}
                        disabled={layers.length === 1}
                        className="p-1 hover:text-rose-400 disabled:opacity-30 disabled:hover:text-zinc-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {activeLayerId === layer.id &&
                    selectedPathId &&
                    paths.find((p) => p.id === selectedPathId)?.layerId !==
                      layer.id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setPaths((prev) =>
                            prev.map((p) =>
                              p.id === selectedPathId
                                ? { ...p, layerId: layer.id }
                                : p,
                            ),
                          );
                        }}
                        className="mt-1 text-[9px] bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 py-1 rounded transition-colors text-center"
                      >
                        将选中路径移至此图层
                      </button>
                    )}
                </div>
              ))}
            </div>
          </section>

          <section
            className={`pt-4 border-t border-zinc-800 transition-opacity ${!selectedPathId ? "opacity-40 pointer-events-none" : ""}`}
          >
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-3 flex items-center justify-between">
              <span>参数化笔锋渲染</span>
              {!selectedPathId && (
                <span className="text-[10px] text-zinc-600 bg-zinc-800 px-1 py-0.5 rounded">
                  未选中路径
                </span>
              )}
              {selectedPathId && (
                <span className="text-[10px] text-sky-400 bg-sky-500/10 px-1 py-0.5 rounded">
                  针对选中路径
                </span>
              )}
            </h3>
            {(() => {
              const activePath = paths.find((p) => p.id === selectedPathId);
              const pathNodes = activePath?.nodes || [];

              return (
                <div className="space-y-4">
                  {/* Multi-point control */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[10px] font-bold text-zinc-300 flex items-center gap-1.5">
                        <span>多点宽度控制</span>
                        <span className="text-[9px] font-normal text-sky-400 bg-sky-500/10 px-1.5 py-0.5 rounded">
                          {pathNodes.length} 点可调
                        </span>
                      </label>
                      <span className="text-[9px] text-zinc-500">
                        点击节点可在画布定位
                      </span>
                    </div>

                    {pathNodes.length === 0 ? (
                      <div className="text-[10px] text-zinc-500 text-center py-4 bg-zinc-900/50 rounded border border-zinc-800">
                        当前路径暂无节点，请在画布上绘制
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {pathNodes.map((node, idx) => {
                          const isStart = idx === 0;
                          const isEnd =
                            !activePath?.closed && idx === pathNodes.length - 1;
                          const isMid = pathNodes.length === 3 && idx === 1;
                          const nodeRole = isStart
                            ? "起笔"
                            : isEnd
                              ? "收笔"
                              : isMid
                                ? "转折/居中"
                                : `节点 ${idx + 1}`;

                          const rawRatio =
                            typeof node.widthRatio === "number"
                              ? node.widthRatio
                              : isStart
                                ? activeBrushParams.startWidthRatio
                                : isEnd
                                  ? activeBrushParams.endWidthRatio
                                  : activeBrushParams.startWidthRatio +
                                    (activeBrushParams.endWidthRatio -
                                      activeBrushParams.startWidthRatio) *
                                      (idx / Math.max(1, pathNodes.length - 1));

                          const ratio = Math.max(
                            0.1,
                            Math.min(2.0, Math.round(rawRatio * 100) / 100),
                          );
                          const rawRatioIn = typeof node.widthRatioIn === "number" ? node.widthRatioIn : ratio;
                          const rawRatioOut = typeof node.widthRatioOut === "number" ? node.widthRatioOut : ratio;
                          const ratioIn = Math.max(0.1, Math.min(2.0, Math.round(rawRatioIn * 100) / 100));
                          const ratioOut = Math.max(0.1, Math.min(2.0, Math.round(rawRatioOut * 100) / 100));
                          const isNodeSelected = selectedNodeId === node.id;
                          return (
                            <div
                              key={node.id}
                              onClick={() => {
                                setSelectedNodeId(node.id);
                                if (activePath) {
                                  setSelectedNodes([
                                    { pathId: activePath.id, nodeId: node.id },
                                  ]);
                                }
                              }}
                              className={`p-2 rounded border transition-all cursor-pointer ${
                                isNodeSelected
                                  ? "bg-zinc-900 border-sky-500/70 ring-1 ring-sky-500/30"
                                  : "bg-zinc-900/60 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900/80"
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                      isNodeSelected
                                        ? "bg-sky-500 text-zinc-950"
                                        : "bg-zinc-800 text-zinc-400"
                                    }`}
                                  >
                                    P{idx + 1}
                                  </span>
                                  <span className="text-[10px] font-medium text-zinc-200">
                                    点 {idx + 1} ({nodeRole})
                                  </span>
                                  <span className="text-[9px] font-mono text-zinc-500">
                                    ({Math.round(node.p.x)},{" "}
                                    {Math.round(node.p.y)})
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {((!isStart && !isEnd) || activePath?.closed) && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleNodeSplitRatio(idx, !node.splitRatio);
                                      }}
                                      className={`text-[9px] px-1.5 py-0.5 rounded border transition-colors ${
                                        node.splitRatio
                                          ? "bg-sky-500/20 border-sky-500/40 text-sky-300"
                                          : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-300 hover:bg-zinc-700"
                                      }`}
                                    >
                                      {node.splitRatio ? "合" : "分"}
                                    </button>
                                  )}
                                  {isStart || isEnd || (!node.splitRatio && !((!isStart && !isEnd) || activePath?.closed)) ? (
                                    <div className="flex items-center gap-1">
                                      <span className="text-[11px] font-mono font-bold text-sky-400">
                                        {ratio.toFixed(2)}
                                      </span>
                                      <span className="text-[9px] text-zinc-500">
                                        x
                                      </span>
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                              {((!isStart && !isEnd) || activePath?.closed) && node.splitRatio ? (
                                <div className="space-y-2 mb-1 mt-2">
                                  <div className="flex flex-col gap-1.5 border-b border-zinc-800/50 pb-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[10px] text-zinc-400 w-8">向左</span>
                                      <input
                                        type="range"
                                        min="0.1"
                                        max="2.0"
                                        step="0.01"
                                        value={ratioIn}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) =>
                                          handleUpdateNodeWidthRatio(idx, parseFloat(e.target.value), 'in')
                                        }
                                        className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                      />
                                      <span className="text-[10px] font-mono text-sky-400 w-6 text-right">{ratioIn.toFixed(2)}</span>
                                    </div>
                                    <div className="flex gap-1 ml-10" onClick={(e) => e.stopPropagation()}>
                                      {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                        <button
                                          key={v}
                                          onClick={() => handleUpdateNodeWidthRatio(idx, v, 'in')}
                                          className={`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                                            Math.abs(ratioIn - v) < 0.01
                                              ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                              : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                          }`}
                                        >
                                          {v.toFixed(1)}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  
                                  <div className="flex flex-col gap-1.5 pt-1">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[10px] text-zinc-400 w-8">向右</span>
                                      <input
                                        type="range"
                                        min="0.1"
                                        max="2.0"
                                        step="0.01"
                                        value={ratioOut}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) =>
                                          handleUpdateNodeWidthRatio(idx, parseFloat(e.target.value), 'out')
                                        }
                                        className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                      />
                                      <span className="text-[10px] font-mono text-sky-400 w-6 text-right">{ratioOut.toFixed(2)}</span>
                                    </div>
                                    <div className="flex gap-1 ml-10" onClick={(e) => e.stopPropagation()}>
                                      {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                        <button
                                          key={v}
                                          onClick={() => handleUpdateNodeWidthRatio(idx, v, 'out')}
                                          className={`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                                            Math.abs(ratioOut - v) < 0.01
                                              ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                              : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                          }`}
                                        >
                                          {v.toFixed(1)}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-2 mb-1 mt-2">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="text-[10px] text-zinc-400 w-8">大小</span>
                                    <input
                                      type="range"
                                      min="0.1"
                                      max="2.0"
                                      step="0.01"
                                      value={ratio}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        handleUpdateNodeWidthRatio(idx, parseFloat(e.target.value), 'both')
                                      }
                                      className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                    />
                                    <span className="text-[10px] font-mono text-sky-400 w-6 text-right">{ratio.toFixed(2)}</span>
                                  </div>
                                  <div className="flex gap-1 ml-10" onClick={(e) => e.stopPropagation()}>
                                    {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                      <button
                                        key={v}
                                        onClick={() => handleUpdateNodeWidthRatio(idx, v, 'both')}
                                        className={`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors ${
                                          Math.abs(ratio - v) < 0.01
                                            ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                            : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                        }`}
                                      >
                                        {v.toFixed(1)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>

          <section
            className={`pt-4 border-t border-zinc-800 transition-opacity ${selectedNodes.length === 0 ? "opacity-40 pointer-events-none" : ""}`}
          >
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-3 flex items-center justify-between">
              <span>节点圆角设置</span>
              {selectedNodes.length === 0 && (
                <span className="text-[10px] text-zinc-600 bg-zinc-800 px-1 py-0.5 rounded">
                  未选节点
                </span>
              )}
            </h3>

            {(() => {
              const activeNode =
                selectedNodes.length > 0
                  ? paths
                      .find((p) => p.id === selectedNodes[0].pathId)
                      ?.nodes.find((n) => n.id === selectedNodes[0].nodeId)
                  : null;

              const currentRadius = activeNode?.cornerRadius || 0;

              return (
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="text-[10px] text-zinc-400">
                        圆角半径 (Radius)
                      </label>
                      <div className="flex items-center text-[10px] border border-zinc-800 bg-zinc-900 rounded overflow-hidden">
                        <input
                          type="number"
                          className="bg-transparent w-12 px-1 py-0.5 text-sky-400 outline-none font-mono text-right"
                          value={currentRadius}
                          onChange={(e) =>
                            handleUpdateRadius(
                              Math.max(0, Number(e.target.value)),
                            )
                          }
                          min="0"
                        />
                        <span className="px-1.5 py-0.5 bg-zinc-800 text-zinc-500 cursor-default">
                          px
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="150"
                      step="1"
                      value={currentRadius}
                      onChange={(e) =>
                        handleUpdateRadius(Number(e.target.value))
                      }
                      className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500 mb-3"
                    />
                    <div className="flex gap-1.5">
                      {[10, 20, 30].map((v, i) => (
                        <button
                          key={v}
                          onClick={() => handleUpdateRadius(v)}
                          className="flex-1 py-1 text-[9px] bg-zinc-800/50 hover:bg-zinc-800 border border-zinc-800 rounded text-zinc-400 hover:text-zinc-300 transition-colors font-mono relative"
                          title={`快捷键: ${i + 1}`}
                        >
                          <span className="absolute top-0.5 left-1 text-[7px] text-zinc-600 font-bold">
                            {i + 1}
                          </span>
                          {v}px
                        </button>
                      ))}
                    </div>
                    {currentRadius > 0 && (
                      <button
                        onClick={handleBakeCorner}
                        className="w-full mt-2 py-1.5 text-[10px] bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/20 rounded transition-colors"
                      >
                        转为圆弧折点
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>

          <section className="pt-4 border-t border-zinc-800 mt-auto">
            <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-3">
              操作提示
            </h3>
            <p className="text-[9px] text-zinc-600 leading-relaxed">
              * 使用<span className="font-bold text-sky-500/80">选择工具</span>
              点击路径选定，拖拽节点形变。
              <br />* 使用
              <span className="font-bold text-sky-500/80">钢笔工具</span>
              点断线加点，拖节点相遇可闭合/合并。
            </p>
          </section>
        </aside>

        {/* 笔画库 Sidebar */}
        <aside
          className={`border-l border-zinc-800 bg-zinc-950 p-4 shrink-0 flex flex-col gap-4 overflow-y-auto custom-scrollbar transition-all duration-300 ${isLibraryExpanded ? "w-80" : "w-16"}`}
        >
          {isLibraryExpanded ? (
            <>
              <div className="flex items-center justify-between">
                <h3
                  className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2 cursor-pointer hover:text-zinc-300"
                  onClick={() => setIsLibraryExpanded(false)}
                >
                  <ChevronRight className="w-4 h-4" />
                  笔画库 (Stroke Library)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportStrokes}
                    className="text-zinc-500 hover:text-sky-400 transition-colors"
                    title="导出笔画库为 JSON"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <label
                    className="text-zinc-500 hover:text-sky-400 transition-colors cursor-pointer flex items-center justify-center"
                    title="从 JSON 导入笔画库"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={handleImportStrokes}
                    />
                  </label>
                  {savedStrokes.length > 0 && (
                    <button
                      onClick={() => clearAllStrokes()}
                      className="text-zinc-500 hover:text-rose-400 transition-colors"
                      title="一键清空全部笔画"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <span className="text-[10px] bg-sky-500/10 text-sky-400 px-1.5 py-0.5 rounded font-mono">
                    {savedStrokes.length}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  onClick={handleSaveToLibrary}
                  disabled={!activePathStats}
                  className={`w-full flex items-center justify-center gap-2 ${librarySaveSuccess ? "bg-emerald-600 hover:bg-emerald-500 text-emerald-50" : "bg-sky-600 hover:bg-sky-500 text-zinc-50"} disabled:bg-zinc-800 disabled:text-zinc-600 text-xs font-medium py-2 rounded transition-colors`}
                >
                  {librarySaveSuccess ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  {librarySaveSuccess ? "保存成功" : "将选中路径保存为笔画"}
                </button>
              </div>

              {editingStrokeId && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded p-3 mt-4 flex flex-col gap-2">
                  <div className="text-[10px] text-amber-500 font-bold flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> 母版编辑模式
                  </div>
                  <div className="text-[9px] text-zinc-400 leading-relaxed">
                    正在隔离编辑笔画母版。
                    <br />
                    保存后将更新笔画库中的此笔画。
                  </div>
                  <div className="flex gap-2 mt-1">
                    <button
                      onClick={handleSaveStrokeMaster}
                      className="flex-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 text-[10px] py-1.5 rounded transition-colors border border-amber-500/20"
                    >
                      保存并退出
                    </button>
                    <button
                      onClick={cancelStrokeEditMode}
                      className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] py-1.5 rounded transition-colors border border-zinc-700"
                    >
                      取消编辑
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 mt-4">
                {savedStrokes.map((stroke) => (
                  <div
                    key={stroke.id}
                    onClick={() => {
                      if (editingStrokeId) return;
                      linkStrokeToChar(stroke.id, gene.displayText);

                      const newLayerId = generateId();
                      let nextOrderIndex =
                        layers.length > 0
                          ? Math.max(...layers.map((l) => l.orderIndex)) + 1
                          : 1;

                      setLayers((prev) => [
                        ...prev,
                        {
                          id: newLayerId,
                          name: `图层 ${nextOrderIndex}`,
                          orderIndex: nextOrderIndex,
                          visible: true,
                          locked: false,
                        },
                      ]);
                      setActiveLayerId(newLayerId);

                      setPaths((prev) => [
                        ...prev,
                        {
                          ...stroke.path,
                          id: generateId(),
                          layerId: newLayerId,
                          strokeId: stroke.id,
                        },
                      ]);
                    }}
                    className={`bg-zinc-900 border ${editingStrokeId === stroke.id ? "border-amber-500/50" : "border-zinc-800 hover:border-sky-500/50"} rounded-lg p-2 flex flex-col gap-2 relative group cursor-pointer transition-colors`}
                    title={editingStrokeId ? "正在编辑该母版" : "单击插入画布"}
                  >
                    {!editingStrokeId && (
                      <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity z-10 flex gap-1 bg-zinc-950/80 rounded p-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            enterStrokeEditMode(stroke.id);
                          }}
                          className="p-1 hover:text-amber-400 text-zinc-500 rounded"
                          title="编辑母版"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeStroke(stroke.id);
                          }}
                          className="p-1 hover:text-rose-400 text-zinc-500 rounded"
                          title="删除笔画"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div className="text-[10px] text-zinc-400 flex items-center justify-between px-1">
                      <span className="font-medium text-zinc-300 truncate pr-4">
                        {stroke.character}
                      </span>
                      {editingStrokeId === stroke.id && (
                        <div className="text-[8px] bg-amber-500/20 text-amber-500 px-1 py-0.5 rounded ml-1">
                          编辑中
                        </div>
                      )}
                    </div>
                    {/* SVG representing the saved stroke path in a mini box */}
                    <div className="aspect-square bg-zinc-950 rounded border border-zinc-800 relative flex items-center justify-center overflow-hidden">
                      {/* Tian Zi Ge */}
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-full h-full border border-rose-900/30 relative">
                          <div className="absolute top-1/2 left-0 w-full h-px border-t border-dashed border-rose-900/30"></div>
                          <div className="absolute top-0 left-1/2 w-px h-full border-l border-dashed border-rose-900/30"></div>
                        </div>
                      </div>

                      <svg
                        viewBox="0 0 600 600"
                        className="w-[120%] h-[120%] -left-[10%] -top-[10%] absolute pointer-events-none"
                      >
                        <RenderedPath
                          path={stroke.path}
                          brushParams={stroke.path.brushParams || brushParams}
                          color="#38bdf8"
                        />
                      </svg>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 h-full">
              <button
                onClick={() => setIsLibraryExpanded(true)}
                className="p-1.5 hover:bg-zinc-800 rounded text-zinc-500 hover:text-zinc-300 transition-colors"
                title="展开笔画库"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <button
                onClick={handleSaveToLibrary}
                disabled={!activePathStats}
                className={`p-2 rounded-xl flex items-center justify-center transition-colors ${
                  librarySaveSuccess
                    ? "bg-emerald-500/20 text-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.3)]"
                    : "bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 disabled:bg-zinc-800 disabled:text-zinc-600"
                }`}
                title={librarySaveSuccess ? "保存成功" : "将选中路径保存为笔画"}
              >
                {librarySaveSuccess ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Save className="w-5 h-5" />
                )}
              </button>

              <div className="mt-auto flex flex-col items-center gap-2 w-full pt-4 border-t border-zinc-800">
                <button
                  onClick={() => setIsLibraryExpanded(true)}
                  className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
                  title="展开笔画库"
                >
                  <PenTool className="w-4 h-4" />
                </button>
                <span
                  className="text-[9px] text-zinc-500 font-mono rotate-180 select-none tracking-widest"
                  style={{ writingMode: "vertical-rl" }}
                >
                  {savedStrokes.length}
                </span>
              </div>
            </div>
          )}
        </aside>

        {/* 偏旁库 Sidebar (Radical Library) */}
        <aside
          className={`border-l border-zinc-800 bg-[#0c0c0e] p-4 shrink-0 flex flex-col gap-4 overflow-y-auto custom-scrollbar transition-all duration-300 ${
            isRadicalLibraryExpanded ? "w-72" : "w-16"
          }`}
        >
          {isRadicalLibraryExpanded ? (
            <>
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <h3
                  className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5 cursor-pointer hover:text-zinc-300 transition-colors"
                  onClick={() => setIsRadicalLibraryExpanded(false)}
                >
                  <ChevronRight className="w-4 h-4" />
                  <LibraryBig className="w-3.5 h-3.5 text-sky-400" /> 偏旁库
                </h3>
                <div className="flex items-center gap-1">
                  <button
                    onClick={handleExportRadicals}
                    className="p-1 hover:bg-zinc-800 rounded text-zinc-400 hover:text-zinc-200 transition-colors"
                    title="导出偏旁库为 JSON"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                  <label
                    className="p-1 hover:bg-zinc-800 rounded text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                    title="从 JSON 导入偏旁库"
                  >
                    <Upload className="w-3 h-3" />
                    <input
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={handleImportRadicals}
                    />
                  </label>
                  <button
                    onClick={handleSaveRadical}
                    className={`text-[10px] flex items-center gap-1 px-2 py-1 rounded transition-colors ml-1 font-medium ${
                      radicalSaveSuccess
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                        : "bg-sky-500/20 text-sky-400 hover:bg-sky-500/30"
                    }`}
                    title="将当前选定或可见路径保存为偏旁"
                  >
                    {radicalSaveSuccess ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> 已保存
                      </>
                    ) : (
                      <>
                        <Save className="w-3 h-3" /> 保存偏旁
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 absolute left-2 top-2 text-zinc-500" />
                <input
                  type="text"
                  value={radicalSearchQuery}
                  onChange={(e) => setRadicalSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-2 text-xs bg-zinc-900 border border-zinc-800 rounded outline-none text-zinc-200 placeholder-zinc-600 focus:border-sky-500/50 transition-colors"
                  placeholder="搜索偏旁或关联字..."
                />
              </div>

              {editingRadicalId && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded p-3 mb-2 flex flex-col gap-2">
                  <div className="text-[10px] text-amber-500 font-bold flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> 母版编辑模式
                  </div>
                  <div className="text-[9px] text-zinc-400 leading-relaxed">
                    正在隔离编辑偏旁母版。
                    <br />
                    保存后将自动更新所有使用此偏旁的已保存基因。
                  </div>
                  <div className="flex gap-2 mt-1">
                    <button
                      onClick={handleSaveRadicalMaster}
                      className="text-[10px] bg-sky-600 hover:bg-sky-500 text-white px-2 py-1 rounded flex-1"
                    >
                      保存应用
                    </button>
                    <button
                      onClick={handleExitRadicalEditMode}
                      className="text-[10px] bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-2 py-1 rounded flex-1"
                    >
                      取消退出
                    </button>
                  </div>
                </div>
              )}

              {radicals.length === 0 ? (
                <div className="text-xs text-zinc-600 text-center py-4">
                  无自定义偏旁
                </div>
              ) : (
                <div className="space-y-2 flex-1 relative">
                  <div className="absolute inset-0 overflow-y-auto custom-scrollbar pr-1 pb-4">
                    <div className="space-y-2">
                      {radicals.filter(
                        (r) =>
                          !radicalSearchQuery ||
                          r.name.includes(radicalSearchQuery) ||
                          (r.usedInChars &&
                            r.usedInChars.some((c) =>
                              c.includes(radicalSearchQuery),
                            )),
                      ).length === 0 ? (
                        <div className="text-center py-4 text-xs text-zinc-600 flex flex-col items-center gap-1">
                          <Search className="w-4 h-4 opacity-30" />
                          未找到相关偏旁
                        </div>
                      ) : (
                        radicals
                          .filter(
                            (r) =>
                              !radicalSearchQuery ||
                              r.name.includes(radicalSearchQuery) ||
                              (r.usedInChars &&
                                r.usedInChars.some((c) =>
                                  c.includes(radicalSearchQuery),
                                )),
                          )
                          .map((r) => {
                            const bbox = getPathsBBox(r.paths);
                            const padding = 20;
                            const vBox = bbox
                              ? `${bbox.minX - padding} ${bbox.minY - padding} ${bbox.w + 2 * padding} ${bbox.h + 2 * padding}`
                              : "0 0 100 100";

                            return (
                              <div
                                key={r.id}
                                className={`bg-zinc-900 border ${editingRadicalId === r.id ? "border-amber-500/50" : "border-zinc-800 hover:border-sky-500/30"} rounded p-2 flex flex-col gap-2 relative group cursor-pointer transition-colors`}
                                onClick={() =>
                                  !editingRadicalId && insertRadical(r.id)
                                }
                                title={
                                  editingRadicalId
                                    ? "正在编辑该母版"
                                    : "单击插入画布"
                                }
                              >
                                <div className="flex justify-between items-center mb-1">
                                  <div className="text-xs text-zinc-300 font-medium truncate max-w-[120px]">
                                    {r.name}
                                  </div>
                                  {editingRadicalId === r.id && (
                                    <div className="text-[8px] bg-amber-500/20 text-amber-500 px-1 py-0.5 rounded ml-1">
                                      编辑中
                                    </div>
                                  )}
                                </div>
                                <div className="w-full h-24 bg-zinc-800 rounded flex items-center justify-center p-1 overflow-hidden relative">
                                  {bbox ? (
                                    <svg
                                      viewBox={vBox}
                                      preserveAspectRatio="xMidYMid meet"
                                      className="w-full h-full pointer-events-none"
                                    >
                                      {r.paths.map((p, i) => (
                                        <g key={i}>
                                          {renderVariableWidthPath(
                                            p,
                                            p.brushParams || brushParams,
                                            "#ffffff",
                                            0,
                                          )}
                                        </g>
                                      ))}
                                    </svg>
                                  ) : (
                                    <span className="text-[9px] text-zinc-600">
                                      无内容
                                    </span>
                                  )}
                                </div>
                                <div className="flex justify-between items-center mt-1">
                                  <div className="text-[9px] text-zinc-500">
                                    路径数: {r.paths.length}
                                  </div>
                                  {!editingRadicalId && (
                                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          enterRadicalEditMode(r.id);
                                        }}
                                        className="text-zinc-500 hover:text-amber-400 p-0.5"
                                        title="编辑母版"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          deleteRadical(r.id);
                                        }}
                                        className="text-rose-500 hover:text-rose-400 p-0.5"
                                        title="删除偏旁"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 h-full">
              <button
                onClick={() => setIsRadicalLibraryExpanded(true)}
                className="p-1.5 hover:bg-zinc-800 rounded text-zinc-500 hover:text-zinc-300 transition-colors"
                title="展开偏旁库"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <button
                onClick={handleSaveRadical}
                className={`p-2 rounded-xl flex items-center justify-center transition-colors ${
                  radicalSaveSuccess
                    ? "bg-emerald-500/20 text-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.3)]"
                    : "bg-sky-500/10 text-sky-400 hover:bg-sky-500/20"
                }`}
                title={radicalSaveSuccess ? "保存成功" : "保存为偏旁"}
              >
                {radicalSaveSuccess ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Save className="w-5 h-5" />
                )}
              </button>

              <div className="mt-auto flex flex-col items-center gap-2 w-full pt-4 border-t border-zinc-800">
                <button
                  onClick={() => setIsRadicalLibraryExpanded(true)}
                  className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
                  title="展开偏旁库"
                >
                  <LibraryBig className="w-4 h-4" />
                </button>
                <span
                  className="text-[9px] text-zinc-500 font-mono rotate-180 select-none tracking-widest"
                  style={{ writingMode: "vertical-rl" }}
                >
                  {radicals.length}
                </span>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

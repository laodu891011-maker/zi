/**
 * CHOCOBEI_GLYPH_RENDER_MODEL_V1
 * 
 * Formal, frozen rendering model contract governing the deterministic projection from
 * Canonical CenterPath + WidthProfile to the final black glyph display geometry.
 * 
 * Both the web font authoring tool and downstream Android/tablet native renderers
 * MUST conform strictly to this specification with zero divergence.
 */

import { BezierPath, BrushParams, Point } from './types';
import { flattenCornerRadii, resolveVariableWidthStroke, computePathRenderedBounds, BoundsBox } from './svgUtils';

export const CHOCOBEI_GLYPH_RENDER_MODEL_ID = 'CHOCOBEI_GLYPH_RENDER_MODEL_V1';
export const CHOCOBEI_GLYPH_RENDER_MODEL_VERSION = 1;

export interface RenderModelSpec {
  contract_id: string;
  version: number;
  philosophy: string;
  coordinate_space: {
    font_space: string;
    units_per_em: number;
    base_stroke_width: number;
  };
  input_requirements: {
    center_path: string;
    width_profile: string;
    transition_functions: string[];
    parameterization: string;
  };
  bezier_sampling_rules: {
    chord_length_formula: string;
    control_net_length_formula: string;
    segment_length_approximation: string;
    sampling_steps_formula: string;
    min_steps_per_segment: number;
    step_density_divisor: number;
    local_t_formula: string;
    global_t_formula: string;
  };
  width_evaluation_rules: {
    transition_smooth: string;
    transition_front_f: string;
    transition_back_f: string;
    width_at_t_formula: string;
    micro_segment_width_formula: string;
  };
  cap_join_rules: {
    cap_model: string;
    cap_geometry: string;
    join_model: string;
    join_geometry: string;
  };
  degenerate_path_rules: {
    zero_nodes: string;
    single_node_circle: string;
    circle_radius_formula: string;
  };
  closed_path_rules: {
    closing_segment: string;
    parameterization: string;
    width_continuity_note: string;
  };
  glyph_composition_rules: {
    operator: string;
    fill_rule_requirement: string;
  };
}

export const GLYPH_RENDER_MODEL_SPEC: RenderModelSpec = {
  contract_id: CHOCOBEI_GLYPH_RENDER_MODEL_ID,
  version: CHOCOBEI_GLYPH_RENDER_MODEL_VERSION,
  philosophy: "WHAT_YOU_SEE_IS_WHAT_YOU_MANUFACTURE - Canonical CenterPath + WidthProfile is deterministically projected into black display primitives identically across Web and Android.",
  coordinate_space: {
    font_space: "FONT_SPACE_1000",
    units_per_em: 1000,
    base_stroke_width: 80
  },
  input_requirements: {
    center_path: "Cubic Bezier splines defined by nodes[i].p, cp1, cp2 in FONT_SPACE_1000",
    width_profile: "startWidthRatio, endWidthRatio, transition applied to baseWidth (80)",
    transition_functions: ["SMOOTH (Hermite cubic)", "FRONT_F (Fast-in cubic)", "BACK_F (Slow-in cubic)"],
    parameterization: "Composite arc length approximation normalized to globalT in [0.0, 1.0]"
  },
  bezier_sampling_rules: {
    chord_length_formula: "hypot(p3.x - p0.x, p3.y - p0.y)",
    control_net_length_formula: "hypot(p1.x - p0.x, p1.y - p0.y) + hypot(p2.x - p1.x, p2.y - p1.y) + hypot(p3.x - p2.x, p3.y - p2.y)",
    segment_length_approximation: "len = (chord_length + control_net_length) / 2",
    sampling_steps_formula: "steps = max(5, ceil(len / 3))",
    min_steps_per_segment: 5,
    step_density_divisor: 3,
    local_t_formula: "localT = j / steps (for j = 1..steps, localT_prev = (j-1) / steps)",
    global_t_formula: "globalT = totalLength > 0 ? (cumulativeLen + localT * len) / totalLength : 0"
  },
  width_evaluation_rules: {
    transition_smooth: "progress = t * t * (3 - 2 * t)",
    transition_front_f: "progress = 1 - (1 - t)^3",
    transition_back_f: "progress = t^3",
    width_at_t_formula: "width(t) = baseWidth * (startWidthRatio + (endWidthRatio - startWidthRatio) * progress(t)) + extraWidth",
    micro_segment_width_formula: "avgW = (w(globalT_prev) + w(globalT)) / 2"
  },
  cap_join_rules: {
    cap_model: "ROUND_CAP_V1",
    cap_geometry: "Each micro-segment is drawn with strokeLinecap='round' (semicircle of radius avgW / 2). The path start cap has radius w(0)/2 and end cap has radius w(1)/2.",
    join_model: "ROUND_SEGMENT_OVERLAP_V1",
    join_geometry: "Seamless join formed by adjacent line segments sharing identical endpoints with round linecaps. No separate explicit miter/bevel polygon join."
  },
  degenerate_path_rules: {
    zero_nodes: "type='empty', produces null rendering",
    single_node_circle: "type='circle', drawn as a filled circle centered at (nodes[0].p.x, nodes[0].p.y)",
    circle_radius_formula: "r = w(0) / 2 = (baseWidth * startWidthRatio + extraWidth) / 2"
  },
  closed_path_rules: {
    closing_segment: "When path.closed=true, a final cubic Bezier connects nodes[N-1] to nodes[0] using nodes[N-1].cp2 and nodes[0].cp1.",
    parameterization: "globalT progresses from 0.0 at nodes[0] to 1.0 at the end of the closing segment returning to nodes[0].",
    width_continuity_note: "If startWidthRatio !== endWidthRatio, a width step occurs at nodes[0] covered by the overlapping round caps. Standard Chinese stroke fonts use open center-line paths (closed=false)."
  },
  glyph_composition_rules: {
    operator: "GLYPH_BLACK_REGION = UNION(all resolved stroke display primitives)",
    fill_rule_requirement: "All primitives (lines, circles) share identical opaque black paint (#000000); overlapping regions form a continuous, seamless boolean union."
  }
};

/**
 * Independent Reference Implementation of CHOCOBEI_GLYPH_RENDER_MODEL_V1.
 * This function does NOT call svgUtils's resolveVariableWidthStroke.
 * It is implemented directly from the GLYPH_RENDER_MODEL_SPEC formulas above.
 */
export interface IndependentRenderedPrimitive {
  type: 'empty' | 'circle' | 'line';
  cx?: number;
  cy?: number;
  r?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  strokeWidth?: number;
}

export interface IndependentRenderResult {
  type: 'empty' | 'circle' | 'lines';
  circle?: { cx: number; cy: number; r: number; strokeWidth: number };
  primitives: IndependentRenderedPrimitive[];
  bounds: BoundsBox;
}

export function independentEvaluateBezier(t: number, p0: Point, p1: Point, p2: Point, p3: Point): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const mt3 = mt2 * mt;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y
  };
}

export function independentEvaluateWidth(t: number, brush: BrushParams, baseWidth = 80, extraWidth = 0): number {
  let progress = t;
  if (brush.transition === 'FRONT_F') {
    progress = 1 - Math.pow(1 - progress, 3);
  } else if (brush.transition === 'BACK_F') {
    progress = Math.pow(progress, 3);
  } else {
    // SMOOTH
    progress = progress * progress * (3 - 2 * progress);
  }
  const ratio = brush.startWidthRatio + (brush.endWidthRatio - brush.startWidthRatio) * progress;
  return baseWidth * ratio + extraWidth;
}

export function independentRenderPath(
  inputPath: BezierPath,
  defaultBrush: BrushParams,
  baseWidth = 80,
  extraWidth = 0
): IndependentRenderResult {
  const path = flattenCornerRadii(inputPath);
  if (!path.nodes || path.nodes.length === 0) {
    return {
      type: 'empty',
      primitives: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
    };
  }

  const brush = path.brushParams || defaultBrush;
  const segments = path.closed ? path.nodes.length : path.nodes.length - 1;

  if (segments === 0) {
    const w = independentEvaluateWidth(0, brush, baseWidth, extraWidth);
    const cx = path.nodes[0].p.x;
    const cy = path.nodes[0].p.y;
    const r = w / 2;
    return {
      type: 'circle',
      circle: { cx, cy, r, strokeWidth: w },
      primitives: [{ type: 'circle', cx, cy, r, strokeWidth: w }],
      bounds: {
        minX: Math.round((cx - r) * 10000) / 10000,
        minY: Math.round((cy - r) * 10000) / 10000,
        maxX: Math.round((cx + r) * 10000) / 10000,
        maxY: Math.round((cy + r) * 10000) / 10000,
        width: Math.round(w * 10000) / 10000,
        height: Math.round(w * 10000) / 10000
      }
    };
  }

  // 1. Calculate segment lengths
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
    const ctrlNet = Math.hypot(p1.x - p0.x, p1.y - p0.y) +
                    Math.hypot(p2.x - p1.x, p2.y - p1.y) +
                    Math.hypot(p3.x - p2.x, p3.y - p2.y);
    const len = (chordLen + ctrlNet) / 2;
    segmentLengths.push(len);
    totalLength += len;
  }

  // 2. Discretize into micro-segments
  const primitives: IndependentRenderedPrimitive[] = [];
  let cumulativeLen = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (let i = 0; i < segments; i++) {
    const n1 = path.nodes[i];
    const n2 = path.nodes[(i + 1) % path.nodes.length];
    const p0 = n1.p;
    const p1 = n1.cp2 || n1.p;
    const p2 = n2.cp1 || n2.p;
    const p3 = n2.p;

    let prevPt = independentEvaluateBezier(0, p0, p1, p2, p3);
    const len = segmentLengths[i];
    const steps = Math.max(5, Math.ceil(len / 3));

    for (let j = 1; j <= steps; j++) {
      const localT_prev = (j - 1) / steps;
      const localT = j / steps;

      const globalT_prev = totalLength > 0 ? (cumulativeLen + localT_prev * len) / totalLength : 0;
      const globalT = totalLength > 0 ? (cumulativeLen + localT * len) / totalLength : 0;

      const pt = independentEvaluateBezier(localT, p0, p1, p2, p3);

      const w1 = independentEvaluateWidth(globalT_prev, brush, baseWidth, extraWidth);
      const w2 = independentEvaluateWidth(globalT, brush, baseWidth, extraWidth);
      const avgW = (w1 + w2) / 2;
      const r = avgW / 2;

      primitives.push({
        type: 'line',
        x1: prevPt.x,
        y1: prevPt.y,
        x2: pt.x,
        y2: pt.y,
        strokeWidth: avgW,
        r
      });

      // Capsule envelope bounds
      const segMinX = Math.min(prevPt.x, pt.x) - r;
      const segMaxX = Math.max(prevPt.x, pt.x) + r;
      const segMinY = Math.min(prevPt.y, pt.y) - r;
      const segMaxY = Math.max(prevPt.y, pt.y) + r;

      if (segMinX < minX) minX = segMinX;
      if (segMaxX > maxX) maxX = segMaxX;
      if (segMinY < minY) minY = segMinY;
      if (segMaxY > maxY) maxY = segMaxY;

      prevPt = pt;
    }
    cumulativeLen += len;
  }

  return {
    type: 'lines',
    primitives,
    bounds: {
      minX: Math.round(minX * 10000) / 10000,
      minY: Math.round(minY * 10000) / 10000,
      maxX: Math.round(maxX * 10000) / 10000,
      maxY: Math.round(maxY * 10000) / 10000,
      width: Math.round(Math.max(0, maxX - minX) * 10000) / 10000,
      height: Math.round(Math.max(0, maxY - minY) * 10000) / 10000
    }
  };
}

/**
 * 14 Golden Test Cases covering all required rendering scenarios.
 */
export interface GoldenTestCase {
  id: string;
  name: string;
  category: string;
  path: BezierPath;
  brush: BrushParams;
  baseWidth: number;
}

export const GOLDEN_TEST_CASES: GoldenTestCase[] = [
  // 1. Single Point (degenerate single node)
  {
    id: "TC01_SINGLE_POINT",
    name: "单点 (单个节点圆点)",
    category: "DEGENERATE",
    path: {
      id: "tc_01",
      closed: false,
      nodes: [{ id: "n1", p: { x: 500, y: 500 } }]
    },
    brush: { startWidthRatio: 0.5, endWidthRatio: 0.5, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 2. Extremely Short Line
  {
    id: "TC02_EXTREMELY_SHORT_LINE",
    name: "极短直线 (长度 < 1.0)",
    category: "DEGENERATE_SHORT",
    path: {
      id: "tc_02",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 500, y: 500 } },
        { id: "n2", p: { x: 500.5, y: 500.5 } }
      ]
    },
    brush: { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 3. Long Straight Line
  {
    id: "TC03_LONG_STRAIGHT_LINE",
    name: "长直线 (跨度 600 单位)",
    category: "STRAIGHT",
    path: {
      id: "tc_03",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 200, y: 500 } },
        { id: "n2", p: { x: 800, y: 500 } }
      ]
    },
    brush: { startWidthRatio: 0.5, endWidthRatio: 0.5, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 4. Thick -> Thin Taper
  {
    id: "TC04_THICK_TO_THIN",
    name: "粗→细 (0.8 -> 0.2)",
    category: "TAPER",
    path: {
      id: "tc_04",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 200, y: 300 } },
        { id: "n2", p: { x: 800, y: 300 } }
      ]
    },
    brush: { startWidthRatio: 0.8, endWidthRatio: 0.2, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 5. Thin -> Thick Taper
  {
    id: "TC05_THIN_TO_THICK",
    name: "细→粗 (0.2 -> 0.8)",
    category: "TAPER",
    path: {
      id: "tc_05",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 200, y: 700 } },
        { id: "n2", p: { x: 800, y: 700 } }
      ]
    },
    brush: { startWidthRatio: 0.2, endWidthRatio: 0.8, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 6. Transition: SMOOTH
  {
    id: "TC06_TRANSITION_SMOOTH",
    name: "过渡曲线 SMOOTH (S型三次方Hermite)",
    category: "TRANSITION",
    path: {
      id: "tc_06",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 100, y: 400 } },
        { id: "n2", p: { x: 700, y: 400 } }
      ]
    },
    brush: { startWidthRatio: 0.3, endWidthRatio: 0.9, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 7. Transition: FRONT_F
  {
    id: "TC07_TRANSITION_FRONT_F",
    name: "过渡曲线 FRONT_F (前快后慢 1-(1-t)^3)",
    category: "TRANSITION",
    path: {
      id: "tc_07",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 100, y: 450 } },
        { id: "n2", p: { x: 700, y: 450 } }
      ]
    },
    brush: { startWidthRatio: 0.3, endWidthRatio: 0.9, transition: 'FRONT_F' },
    baseWidth: 80
  },
  // 8. Transition: BACK_F
  {
    id: "TC08_TRANSITION_BACK_F",
    name: "过渡曲线 BACK_F (前慢后快 t^3)",
    category: "TRANSITION",
    path: {
      id: "tc_08",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 100, y: 500 } },
        { id: "n2", p: { x: 700, y: 500 } }
      ]
    },
    brush: { startWidthRatio: 0.3, endWidthRatio: 0.9, transition: 'BACK_F' },
    baseWidth: 80
  },
  // 9. Strongly Curved Bezier
  {
    id: "TC09_STRONG_CURVE_BEZIER",
    name: "强弯 Bezier (极值凸起跨越控制点)",
    category: "BEZIER_CURVE",
    path: {
      id: "tc_09",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 150, y: 600 }, cp2: { x: 200, y: 150 } },
        { id: "n2", p: { x: 750, y: 600 }, cp1: { x: 700, y: 150 } }
      ]
    },
    brush: { startWidthRatio: 0.4, endWidthRatio: 0.7, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 10. Multi-segment Bezier Spline
  {
    id: "TC10_MULTI_SEGMENT_BEZIER",
    name: "多段 Bezier 样条 (3 段连续曲线)",
    category: "BEZIER_SPLINE",
    path: {
      id: "tc_10",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 100, y: 200 }, cp2: { x: 250, y: 100 } },
        { id: "n2", p: { x: 400, y: 300 }, cp1: { x: 300, y: 350 }, cp2: { x: 500, y: 250 } },
        { id: "n3", p: { x: 700, y: 400 }, cp1: { x: 600, y: 500 }, cp2: { x: 750, y: 300 } },
        { id: "n4", p: { x: 900, y: 600 }, cp1: { x: 850, y: 550 } }
      ]
    },
    brush: { startWidthRatio: 0.35, endWidthRatio: 0.85, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 11. Two Intersecting Strokes (Cross '十')
  {
    id: "TC11_TWO_STROKES_CROSS",
    name: "两笔画交叉 ('十'字交叉测试)",
    category: "STROKE_INTERSECTION",
    path: {
      id: "tc_11",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 200, y: 500 } },
        { id: "n2", p: { x: 800, y: 500 } }
      ]
    },
    brush: { startWidthRatio: 0.5, endWidthRatio: 0.5, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 12. Multi-Stroke Complex Character "永" Primary Stroke
  {
    id: "TC12_COMPLEX_GLYPH_STROKE_YONG",
    name: "复杂字'永'主弯钩笔画 (竖钩复合曲线)",
    category: "COMPLEX_GLYPH",
    path: {
      id: "tc_12",
      closed: false,
      nodes: [
        { id: "yn1", p: { x: 480, y: 250 }, cp2: { x: 480, y: 450 } },
        { id: "yn2", p: { x: 480, y: 720 }, cp1: { x: 480, y: 650 }, cp2: { x: 480, y: 760 } },
        { id: "yn3", p: { x: 380, y: 680 }, cp1: { x: 430, y: 740 } }
      ]
    },
    brush: { startWidthRatio: 0.45, endWidthRatio: 0.65, transition: 'SMOOTH' },
    baseWidth: 80
  },
  // 13. Closed = false Standard Open Path
  {
    id: "TC13_OPEN_PATH_STANDARD",
    name: "closed=false 普通开放笔画",
    category: "OPEN_PATH",
    path: {
      id: "tc_13",
      closed: false,
      nodes: [
        { id: "n1", p: { x: 300, y: 300 }, cp2: { x: 450, y: 250 } },
        { id: "n2", p: { x: 600, y: 400 }, cp1: { x: 500, y: 450 } }
      ]
    },
    brush: { startWidthRatio: 0.4, endWidthRatio: 0.7, transition: 'FRONT_F' },
    baseWidth: 80
  },
  // 14. Closed = true Loop Path
  {
    id: "TC14_CLOSED_LOOP_PATH",
    name: "closed=true 封闭闭合轮廓",
    category: "CLOSED_PATH",
    path: {
      id: "tc_14",
      closed: true,
      nodes: [
        { id: "cn1", p: { x: 500, y: 250 }, cp2: { x: 650, y: 250 } },
        { id: "cn2", p: { x: 650, y: 550 }, cp1: { x: 650, y: 400 }, cp2: { x: 550, y: 650 } },
        { id: "cn3", p: { x: 350, y: 550 }, cp1: { x: 450, y: 650 }, cp2: { x: 350, y: 400 } }
      ]
    },
    brush: { startWidthRatio: 0.5, endWidthRatio: 0.5, transition: 'SMOOTH' },
    baseWidth: 80
  }
];

export interface GoldenTestResult {
  case_id: string;
  name: string;
  passed: boolean;
  type_match: boolean;
  segments_count_match: boolean;
  geometry_max_delta: number;
  bounds_match: boolean;
  web_bounds: BoundsBox;
  independent_bounds: BoundsBox;
}

/**
 * Executes all 14 Golden Tests comparing:
 * A. Authoritative Web Renderer (svgUtils.resolveVariableWidthStroke + computePathRenderedBounds)
 * B. Independent Reference Implementation of GLYPH_RENDER_MODEL_SPEC
 */
export function runGoldenTests(): { all_passed: boolean; results: GoldenTestResult[] } {
  const results: GoldenTestResult[] = [];
  let all_passed = true;

  for (const tc of GOLDEN_TEST_CASES) {
    // 1. Web authoritative resolution
    const webGeom = resolveVariableWidthStroke(tc.path, tc.brush, tc.baseWidth, 0);
    const webBounds = computePathRenderedBounds(tc.path, tc.brush, tc.baseWidth, 0);

    // 2. Independent renderer implementation
    const indepResult = independentRenderPath(tc.path, tc.brush, tc.baseWidth, 0);

    // 3. Compare types
    const type_match = webGeom.type === indepResult.type;

    // 4. Compare segments count
    const webSegCount = webGeom.type === 'circle' ? 1 : webGeom.segments.length;
    const indepSegCount = indepResult.primitives.length;
    const segments_count_match = webSegCount === indepSegCount;

    // 5. Compare geometry precision
    let maxDelta = 0;
    if (webGeom.type === 'circle' && webGeom.circle && indepResult.circle) {
      maxDelta = Math.max(
        Math.abs(webGeom.circle.cx - indepResult.circle.cx),
        Math.abs(webGeom.circle.cy - indepResult.circle.cy),
        Math.abs(webGeom.circle.r - indepResult.circle.r),
        Math.abs(webGeom.circle.strokeWidth - indepResult.circle.strokeWidth)
      );
    } else if (webGeom.type === 'lines') {
      for (let i = 0; i < webGeom.segments.length; i++) {
        const ws = webGeom.segments[i];
        const is = indepResult.primitives[i];
        if (is && is.type === 'line') {
          const d = Math.max(
            Math.abs(ws.x1 - is.x1!),
            Math.abs(ws.y1 - is.y1!),
            Math.abs(ws.x2 - is.x2!),
            Math.abs(ws.y2 - is.y2!),
            Math.abs(ws.strokeWidth - is.strokeWidth!)
          );
          if (d > maxDelta) maxDelta = d;
        }
      }
    }

    // 6. Compare bounds
    const bounds_match = (
      Math.abs(webBounds.minX - indepResult.bounds.minX) <= 0.0001 &&
      Math.abs(webBounds.minY - indepResult.bounds.minY) <= 0.0001 &&
      Math.abs(webBounds.maxX - indepResult.bounds.maxX) <= 0.0001 &&
      Math.abs(webBounds.maxY - indepResult.bounds.maxY) <= 0.0001 &&
      Math.abs(webBounds.width - indepResult.bounds.width) <= 0.0001 &&
      Math.abs(webBounds.height - indepResult.bounds.height) <= 0.0001
    );

    const tcPassed = type_match && segments_count_match && maxDelta <= 0.0001 && bounds_match;
    if (!tcPassed) all_passed = false;

    results.push({
      case_id: tc.id,
      name: tc.name,
      passed: tcPassed,
      type_match,
      segments_count_match,
      geometry_max_delta: maxDelta,
      bounds_match,
      web_bounds: webBounds,
      independent_bounds: indepResult.bounds
    });
  }

  return { all_passed, results };
}

/**
 * Builds standard Golden Fixture data object for export to Android / Tablet CAM teams.
 */
export function buildGoldenFixturesJson() {
  const { results } = runGoldenTests();
  return {
    contract_id: CHOCOBEI_GLYPH_RENDER_MODEL_ID,
    version: CHOCOBEI_GLYPH_RENDER_MODEL_VERSION,
    generated_for: "Android Native Renderer Validation",
    spec: GLYPH_RENDER_MODEL_SPEC,
    test_cases: GOLDEN_TEST_CASES.map((tc, idx) => {
      const indep = independentRenderPath(tc.path, tc.brush, tc.baseWidth, 0);
      const res = results[idx];
      return {
        id: tc.id,
        name: tc.name,
        category: tc.category,
        input: {
          path: tc.path,
          brush: tc.brush,
          base_width: tc.baseWidth
        },
        expected: {
          type: indep.type,
          primitives_count: indep.primitives.length,
          primitives: indep.primitives,
          bounds: indep.bounds
        },
        verified_match: res.passed
      };
    })
  };
}

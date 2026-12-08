// Turns a grid of "green" pixels into farm outlines: connected areas, their
// outer edge as a polygon, and a lighter version of that polygon.

/**
 * Labels 4-connected areas of pixels where `isGreen(i)` is true.
 * Returns the label grid (0 = none) and, per area, its pixel count and bounds.
 */
export function labelAreas(width, height, isGreen) {
  const labels = new Int32Array(width * height);
  const areas = [null];
  const stack = [];
  for (let start = 0; start < width * height; start++) {
    if (labels[start] || !isGreen(start)) continue;
    const id = areas.length;
    const area = { id, count: 0, x0: width, y0: height, x1: -1, y1: -1 };
    stack.push(start);
    labels[start] = id;
    while (stack.length) {
      const i = stack.pop();
      const x = i % width;
      const y = (i - x) / width;
      area.count++;
      if (x < area.x0) area.x0 = x;
      if (x > area.x1) area.x1 = x;
      if (y < area.y0) area.y0 = y;
      if (y > area.y1) area.y1 = y;
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1];
      for (const j of next) {
        if (j >= 0 && !labels[j] && isGreen(j)) {
          labels[j] = id;
          stack.push(j);
        }
      }
    }
    areas.push(area);
  }
  return { labels, areas };
}

/**
 * The outer edge of one labelled area, as a closed ring of pixel corners
 * (x right, y down). Edges run with the area on their right; where two parts
 * touch only at a corner the walk turns right, so rings never cross.
 */
export function outerRing(labels, width, height, area) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height && labels[y * width + x] === area.id;
  const key = (x, y) => y * (width + 1) + x;
  const edges = new Map();
  const add = (x0, y0, x1, y1) => {
    const k = key(x0, y0);
    const list = edges.get(k);
    const edge = { x0, y0, x1, y1, used: false };
    if (list) list.push(edge);
    else edges.set(k, [edge]);
  };
  for (let y = area.y0; y <= area.y1; y++) {
    for (let x = area.x0; x <= area.x1; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) add(x, y, x + 1, y);
      if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!inside(x - 1, y)) add(x, y + 1, x, y);
    }
  }

  let best = null;
  let bestArea = 0;
  for (const list of edges.values()) {
    for (const first of list) {
      if (first.used) continue;
      const ring = [[first.x0, first.y0]];
      let edge = first;
      while (true) {
        edge.used = true;
        ring.push([edge.x1, edge.y1]);
        const options = (edges.get(key(edge.x1, edge.y1)) ?? []).filter((e) => !e.used);
        if (!options.length) break;
        const dx = edge.x1 - edge.x0;
        const dy = edge.y1 - edge.y0;
        // Right turn of (dx, dy) with y pointing down is (-dy, dx).
        edge = options.find((e) => e.x1 - e.x0 === -dy && e.y1 - e.y0 === dx) ?? options[0];
      }
      const size = Math.abs(signedArea(ring));
      if (size > bestArea) {
        bestArea = size;
        best = ring;
      }
    }
  }
  return best;
}

export function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return sum / 2;
}

/** Douglas-Peucker on a closed ring; keeps at least a triangle. */
export function simplifyRing(ring, tolerance) {
  const open = ring.slice(0, -1);
  if (open.length <= 4) return ring;
  // Split at the point farthest from the first, so both halves are open lines.
  let far = 1;
  let farDistance = -1;
  for (let i = 1; i < open.length; i++) {
    const d = (open[i][0] - open[0][0]) ** 2 + (open[i][1] - open[0][1]) ** 2;
    if (d > farDistance) {
      farDistance = d;
      far = i;
    }
  }
  const half = (points) => {
    const keep = new Uint8Array(points.length);
    keep[0] = keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = points[a];
      const [bx, by] = points[b];
      const length = Math.hypot(bx - ax, by - ay) || 1;
      let worst = -1;
      let worstDistance = tolerance;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((bx - ax) * (ay - points[i][1]) - (ax - points[i][0]) * (by - ay)) / length;
        if (d > worstDistance) {
          worstDistance = d;
          worst = i;
        }
      }
      if (worst > 0) {
        keep[worst] = 1;
        stack.push([a, worst], [worst, b]);
      }
    }
    return points.filter((_, i) => keep[i]);
  };
  const first = half(open.slice(0, far + 1));
  const second = half([...open.slice(far), open[0]]);
  const result = [...first, ...second.slice(1)];
  return result.length >= 4 ? result : ring;
}

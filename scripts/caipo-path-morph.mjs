// SVG geometry morphing for the supplied Caipo artwork. Splitting a cubic with
// de Casteljau keeps its curve intact; no rasterization or opacity is involved.
const PARAMETERS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2 };
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a, b, t) => a.map((value, index) => value + (b[index] - value) * t);
const samePoint = (a, b) => distance(a, b) < 1e-9;
const point = (curve, index) => curve.slice(index * 2, index * 2 + 2);
const number = (value) => String(Math.round(value * 1e6) / 1e6 || 0);

function line(a, b) {
  return [...a, ...mix(a, b, 1 / 3), ...mix(a, b, 2 / 3), ...b];
}

function split(curve, t) {
  const a = mix(point(curve, 0), point(curve, 1), t);
  const b = mix(point(curve, 1), point(curve, 2), t);
  const c = mix(point(curve, 2), point(curve, 3), t);
  const d = mix(a, b, t);
  const e = mix(b, c, t);
  const f = mix(d, e, t);
  return [[...point(curve, 0), ...a, ...d, ...f], [...f, ...e, ...c, ...point(curve, 3)]];
}

function curvePoint(curve, t) {
  const s = 1 - t;
  return [0, 1].map((axis) => s ** 3 * curve[axis] + 3 * s ** 2 * t * curve[axis + 2]
    + 3 * s * t ** 2 * curve[axis + 4] + t ** 3 * curve[axis + 6]);
}

function parse(d) {
  if (typeof d !== 'string' || !d.trim()) throw new Error('A morph needs a nonempty SVG path.');
  const tokens = [];
  const regex = /[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g;
  let position = 0;
  for (const match of d.matchAll(regex)) {
    if (!/^[\s,]*$/.test(d.slice(position, match.index))) throw new Error('Invalid SVG path data.');
    tokens.push(/^[a-zA-Z]$/.test(match[0]) ? match[0] : Number(match[0]));
    position = match.index + match[0].length;
  }
  if (!/^[\s,]*$/.test(d.slice(position))) throw new Error('Invalid SVG path data.');
  const contours = [];
  let cursor = [0, 0];
  let contour;
  let command;
  let previous = '';
  let cubicControl;
  let quadraticControl;
  let index = 0;
  const add = (curve) => {
    if (!contour) throw new Error('SVG path must begin with moveto.');
    contour.curves.push(curve);
    cursor = point(curve, 3);
  };
  while (index < tokens.length) {
    if (typeof tokens[index] === 'string') command = tokens[index++];
    else if (!command) throw new Error('Missing SVG path command.');
    const kind = command.toUpperCase();
    const relative = kind !== command;
    if (kind === 'Z') {
      if (!contour) throw new Error('Closepath without moveto.');
      if (!samePoint(cursor, contour.start)) add(line(cursor, contour.start));
      contour.closed = true;
      cursor = [...contour.start];
      previous = kind;
      command = undefined;
      continue;
    }
    const count = PARAMETERS[kind];
    if (!count) throw new Error(`Unsupported SVG path command: ${command}.`);
    const values = tokens.slice(index, index + count);
    if (values.length !== count || values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error(`Incomplete SVG ${command} command.`);
    }
    index += count;
    const coordinate = (offset) => [values[offset] + (relative ? cursor[0] : 0), values[offset + 1] + (relative ? cursor[1] : 0)];
    if (kind === 'M') {
      cursor = coordinate(0);
      contour = { start: [...cursor], curves: [], closed: false };
      contours.push(contour);
      command = relative ? 'l' : 'L';
    } else if (kind === 'L') {
      add(line(cursor, coordinate(0)));
    } else if (kind === 'H') {
      add(line(cursor, [values[0] + (relative ? cursor[0] : 0), cursor[1]]));
    } else if (kind === 'V') {
      add(line(cursor, [cursor[0], values[0] + (relative ? cursor[1] : 0)]));
    } else if (kind === 'C' || kind === 'S') {
      const first = kind === 'C' ? coordinate(0)
        : /[CS]/.test(previous) ? mix(cubicControl, cursor, 2) : [...cursor];
      const second = coordinate(kind === 'C' ? 2 : 0);
      const end = coordinate(kind === 'C' ? 4 : 2);
      add([...cursor, ...first, ...second, ...end]);
      cubicControl = second;
    } else if (kind === 'Q' || kind === 'T') {
      const control = kind === 'Q' ? coordinate(0)
        : /[QT]/.test(previous) ? mix(quadraticControl, cursor, 2) : [...cursor];
      const end = coordinate(kind === 'Q' ? 2 : 0);
      add([...cursor, ...mix(cursor, control, 2 / 3), ...mix(end, control, 2 / 3), ...end]);
      quadraticControl = control;
    }
    previous = kind;
  }
  return contours;
}

function render(contours) {
  return contours.map((contour) => `M${contour.start.map(number).join(',')}${contour.curves.map((curve) => `C${curve.slice(2).map(number).join(',')}`).join('')}${contour.closed ? 'Z' : ''}`).join('');
}

function measureCurve(curve) {
  const samples = [{ t: 0, length: 0 }];
  let length = 0;
  const visit = (part, from, to, depth) => {
    const chord = distance(point(part, 0), point(part, 3));
    const polygon = distance(point(part, 0), point(part, 1)) + distance(point(part, 1), point(part, 2)) + distance(point(part, 2), point(part, 3));
    if (depth >= 12 || (depth >= 3 && polygon - chord < 0.005)) {
      length += (polygon + chord) / 2;
      samples.push({ t: to, length });
      return;
    }
    const [a, b] = split(part, 0.5);
    const middle = (from + to) / 2;
    visit(a, from, middle, depth + 1);
    visit(b, middle, to, depth + 1);
  };
  visit(curve, 0, 1, 0);
  return { curve, samples, length };
}

function measure(contour) {
  const curves = contour.curves.map(measureCurve);
  let length = 0;
  for (const curve of curves) {
    curve.start = length;
    length += curve.length;
  }
  return { contour, curves, length };
}

function locate(measured, fraction) {
  if (!measured.curves.length || measured.length < 1e-10) return { index: 0, t: Math.max(0, Math.min(1, fraction)) };
  const length = Math.max(0, Math.min(1, fraction)) * measured.length;
  let index = measured.curves.findIndex((curve) => length <= curve.start + curve.length + 1e-9);
  if (index < 0) index = measured.curves.length - 1;
  const curve = measured.curves[index];
  const local = Math.max(0, Math.min(curve.length, length - curve.start));
  let upper = curve.samples.findIndex((sample) => sample.length >= local);
  if (upper <= 0) return { index, t: 0 };
  const a = curve.samples[upper - 1];
  const b = curve.samples[upper];
  const progress = b.length === a.length ? 0 : (local - a.length) / (b.length - a.length);
  return { index, t: a.t + (b.t - a.t) * progress };
}

function sample(measured, fraction) {
  if (!measured.curves.length) return [...measured.contour.start];
  const at = locate(measured, fraction);
  return curvePoint(measured.curves[at.index].curve, at.t);
}

function signedArea(contour) {
  const measured = measure(contour);
  const points = Array.from({ length: 96 }, (_, i) => sample(measured, i / 96));
  return points.reduce((area, a, i) => {
    const b = points[(i + 1) % points.length];
    return area + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;
}

function reverse(contour) {
  const curves = contour.curves.slice().reverse().map((curve) => [...point(curve, 3), ...point(curve, 2), ...point(curve, 1), ...point(curve, 0)]);
  return { ...contour, start: curves.length ? point(curves[0], 0) : [...contour.start], curves };
}

function rotate(contour, fraction) {
  if (fraction < 1e-8 || fraction > 1 - 1e-8 || !contour.curves.length) return contour;
  const at = locate(measure(contour), fraction);
  const curves = contour.curves;
  let rotated;
  if (at.t < 1e-8) rotated = [...curves.slice(at.index), ...curves.slice(0, at.index)];
  else if (at.t > 1 - 1e-8) rotated = [...curves.slice(at.index + 1), ...curves.slice(0, at.index + 1)];
  else {
    const [a, b] = split(curves[at.index], at.t);
    rotated = [b, ...curves.slice(at.index + 1), ...curves.slice(0, at.index), a];
  }
  return { ...contour, start: point(rotated[0], 0), curves: rotated };
}

function normalizeSamples(measured) {
  const points = Array.from({ length: 64 }, (_, i) => sample(measured, i / 64));
  const center = points.reduce((sum, p) => [sum[0] + p[0] / points.length, sum[1] + p[1] / points.length], [0, 0]);
  const radius = Math.sqrt(points.reduce((sum, p) => sum + distance(center, p) ** 2 / points.length, 0)) || 1;
  return { points: points.map((p) => [(p[0] - center[0]) / radius, (p[1] - center[1]) / radius]), center, radius };
}

function align(from, to) {
  if (!from.closed) return to;
  let aligned = to;
  if (signedArea(from) * signedArea(aligned) < 0) aligned = reverse(aligned);
  const source = normalizeSamples(measure(from));
  const targetMeasure = measure(aligned);
  const target = normalizeSamples(targetMeasure);
  const score = (offset) => source.points.reduce((sum, p, index) => {
    const q = sample(targetMeasure, (index / 64 + offset + 1) % 1);
    const normalized = [(q[0] - target.center[0]) / target.radius, (q[1] - target.center[1]) / target.radius];
    return sum + distance(p, normalized) ** 2;
  }, 0);
  let offset = 0;
  let best = score(0);
  for (let i = 1; i < 64; i++) {
    const candidate = score(i / 64);
    if (candidate < best) { best = candidate; offset = i / 64; }
  }
  // Refine the seam continuously so polygons and detailed eye holes do not spin.
  for (let step = 1 / 128; step > 1 / 16384; step /= 2) {
    for (const direction of [-1, 1]) {
      const candidateOffset = (offset + direction * step + 1) % 1;
      const candidate = score(candidateOffset);
      if (candidate < best) { best = candidate; offset = candidateOffset; }
    }
  }
  return rotate(aligned, offset);
}

function collapse(contour) {
  const center = normalizeSamples(measure(contour)).center;
  return { start: center, curves: contour.curves.map(() => [...center, ...center, ...center, ...center]), closed: contour.closed };
}

function boundaries(measured) {
  if (measured.length < 1e-10) return [0, 1];
  return [0, ...measured.curves.map((curve) => (curve.start + curve.length) / measured.length)];
}

function segmentBetween(measured, from, to) {
  if (measured.length < 1e-10) {
    const p = measured.contour.start;
    return [...p, ...p, ...p, ...p];
  }
  // The shared boundary list includes every original curve junction, so a range
  // always lies inside one cubic. Select it by its middle to avoid seam rounding.
  const middle = locate(measured, (from + to) / 2);
  const entry = measured.curves[middle.index];
  const relativeT = (fraction) => {
    const local = Math.max(0, Math.min(entry.length, fraction * measured.length - entry.start));
    let upper = entry.samples.findIndex((item) => item.length >= local - 1e-10);
    if (upper <= 0) return 0;
    const a = entry.samples[upper - 1];
    const b = entry.samples[upper];
    return a.t + (b.t - a.t) * (b.length === a.length ? 0 : (local - a.length) / (b.length - a.length));
  };
  const start = Math.max(0, Math.min(1, relativeT(from)));
  const end = Math.max(start, Math.min(1, relativeT(to)));
  const remaining = start < 1 ? split(entry.curve, start)[1] : line(point(entry.curve, 3), point(entry.curve, 3));
  return end >= 1 ? remaining : split(remaining, (end - start) / (1 - start || 1))[0];
}

function equalize(from, to) {
  const a = measure(from);
  const b = measure(to);
  // Retain all original junctions, plus a little regular spacing for even motion.
  const all = [...boundaries(a), ...boundaries(b), ...Array.from({ length: 49 }, (_, i) => i / 48)].sort((x, y) => x - y);
  const shared = all.filter((value, i) => i === 0 || value - all[i - 1] > 1e-9);
  const curvesA = [];
  const curvesB = [];
  for (let i = 0; i < shared.length - 1; i++) {
    curvesA.push(segmentBetween(a, shared[i], shared[i + 1]));
    curvesB.push(segmentBetween(b, shared[i], shared[i + 1]));
  }
  return [{ ...from, start: point(curvesA[0], 0), curves: curvesA }, { ...to, start: point(curvesB[0], 0), curves: curvesB }];
}

function landmarkPositions(contour, landmarks, endpoint) {
  const count = contour.curves.length;
  if (!contour.closed || !count) throw new Error('Guided SVG landmarks require a nonempty closed contour.');
  const positions = landmarks.map((landmark) => {
    const coordinate = landmark?.[endpoint];
    if (!Array.isArray(coordinate) || coordinate.length !== 2) throw new Error(`A ${endpoint} landmark must be [curve1Based, t].`);
    const [curve, t] = coordinate;
    if (!Number.isInteger(curve) || curve < 1 || curve > count || !Number.isFinite(t) || t < 0 || t > 1) {
      throw new Error(`Invalid ${endpoint} SVG landmark [${coordinate}].`);
    }
    return (curve - 1 + t) % count;
  });
  const spans = positions.map((position, index) => {
    if (positions.length === 1) return count;
    const span = (positions[(index + 1) % positions.length] - position + count) % count;
    if (span < 1e-10) throw new Error(`Repeated ${endpoint} SVG landmark.`);
    return span;
  });
  if (Math.abs(spans.reduce((sum, span) => sum + span, 0) - count) > 1e-7) {
    throw new Error(`${endpoint} SVG landmarks must follow the contour's drawing order.`);
  }
  return { positions, spans };
}

function openArc(contour, position, span) {
  const curves = [];
  const count = contour.curves.length;
  const end = position + span;
  let cursor = position;
  while (cursor < end - 1e-10) {
    const index = Math.floor(cursor);
    const startT = cursor - index;
    const next = Math.min(end, index + 1);
    const endT = next - index;
    const curve = contour.curves[index % count];
    const remaining = startT === 0 ? curve : split(curve, startT)[1];
    curves.push(endT === 1 ? remaining : split(remaining, (endT - startT) / (1 - startT))[0]);
    cursor = next;
  }
  return { start: point(curves[0], 0), curves, closed: false };
}

function equalizeGuided(from, to, landmarks) {
  if (!Array.isArray(landmarks) || !landmarks.length) throw new Error('SVG landmarks must be a nonempty array.');
  const source = landmarkPositions(from, landmarks, 'from');
  const target = landmarkPositions(to, landmarks, 'to');
  const curvesA = [];
  const curvesB = [];
  for (let i = 0; i < landmarks.length; i++) {
    // Landmarks hold semantic junctions (for example the two brow/eye joins).
    // Each intervening arc is normalized independently, without perimeter-based
    // seam alignment moving a brow tip onto the eye's side or lower eyelid.
    const [a, b] = equalize(openArc(from, source.positions[i], source.spans[i]), openArc(to, target.positions[i], target.spans[i]));
    curvesA.push(...a.curves);
    curvesB.push(...b.curves);
  }
  return [{ ...from, start: point(curvesA[0], 0), curves: curvesA }, { ...to, start: point(curvesB[0], 0), curves: curvesB }];
}

/** Translate supplied geometry exactly, converting shorthand to absolute cubics. */
export function translatePath(d, dx = 0, dy = 0) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error('Path translation must be finite.');
  return render(parse(d).map((contour) => ({
    ...contour,
    start: [contour.start[0] + dx, contour.start[1] + dy],
    curves: contour.curves.map((curve) => curve.map((value, index) => value + (index % 2 ? dy : dx))),
  })));
}

/**
 * Create a continuous geometry interpolation. Contours pair in SVG drawing order
 * (outer eye, then inner white detail); a missing contour contracts to its center.
 * `.normalizedFrom` / `.normalizedTo` share commands for native CSS d keyframes.
 * Exact source strings are returned at progress <= 0 and >= 1.
 * Optional `{landmarks: {0: [{from: [curve1Based, t], to: [curve1Based, t]}, ...]}}`
 * anchors matching points on a closed contour. C indices are counted separately
 * in each contour after converting to absolute cubics (including closing lines).
 * Landmarks must follow drawing order; all other contours keep automatic matching.
 */
export function createPathMorph(fromD, toD, options = {}) {
  const sources = parse(fromD);
  const targets = parse(toD);
  const pairs = [];
  const collapsedContours = [];
  const count = Math.max(sources.length, targets.length);
  for (let i = 0; i < count; i++) {
    let from = sources[i];
    let to = targets[i];
    if (!from) { from = collapse(to); collapsedContours.push({ index: i, endpoint: 'from' }); }
    if (!to) { to = collapse(from); collapsedContours.push({ index: i, endpoint: 'to' }); }
    if (from.closed !== to.closed) throw new Error(`Incompatible open/closed SVG contour ${i}.`);
    const landmarks = options.landmarks?.[i];
    pairs.push(landmarks ? equalizeGuided(from, to, landmarks) : equalize(from, align(from, to)));
  }
  const normalizedFrom = render(pairs.map(([from]) => from));
  const normalizedTo = render(pairs.map(([, to]) => to));
  const interpolate = (progress) => {
    if (!Number.isFinite(progress)) throw new Error('Path morph progress must be finite.');
    if (progress <= 0) return fromD;
    if (progress >= 1) return toD;
    return render(pairs.map(([from, to]) => ({
      start: mix(from.start, to.start, progress), closed: from.closed,
      curves: from.curves.map((curve, index) => mix(curve, to.curves[index], progress)),
    })));
  };
  Object.assign(interpolate, {
    normalizedFrom, normalizedTo,
    compatibility: { fromContours: sources.length, toContours: targets.length, collapsedContours },
  });
  return interpolate;
}

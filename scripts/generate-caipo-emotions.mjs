// Rebuild every expression and the animated overview:
// node scripts/generate-caipo-emotions.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { createOriginalAnimations } from './caipo-expressions.mjs';
import { createPathMorph } from './caipo-path-morph.mjs';

export const animations = await createOriginalAnimations();
const directory = new URL('../public/auth/animations/', import.meta.url);
const width = 337;
const height = 383;
const interval = 40;
const defaults = { x: 0, y: 0, rotate: 0, sx: 1, sy: 1, opacity: 1 };
const ease = (value) => (1 - Math.cos(Math.PI * value)) / 2;
const number = (value) => Number(value.toFixed(5));
const morphers = new WeakMap();

function morphPath(morph, time, normalized = false) {
  if (!morphers.has(morph)) morphers.set(morph, createPathMorph(morph.from, morph.to, { landmarks: morph.landmarks }));
  const interpolate = morphers.get(morph);
  const value = sample(morph.progress, time, 0);
  if (normalized && value <= 0) return interpolate.normalizedFrom;
  if (normalized && value >= 1) return interpolate.normalizedTo;
  return interpolate(value);
}

function sample(points, time, fallback, linear = false) {
  if (!points) return fallback;
  if (time <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [end, value] = points[i];
    if (time <= end) {
      const [start, previous] = points[i - 1];
      const progress = (time - start) / (end - start);
      return previous + (value - previous) * (linear ? progress : ease(progress));
    }
  }
  return points.at(-1)[1];
}

function stateAt(track, time) {
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, number(sample(track[key], time, value, track.linear?.includes(key)))]));
}

function cssState(track, time) {
  const s = stateAt(track, time);
  return `transform: translate(${s.x}px, ${s.y}px) rotate(${s.rotate}deg) scale(${s.sx}, ${s.sy}); opacity: ${s.opacity};`;
}

function trackTimes(track, duration) {
  const times = new Set([0, duration]);
  for (const property of Object.keys(defaults)) {
    const points = track[property] ?? [];
    for (let i = 0; i < points.length; i++) {
      times.add(points[i][0]);
      if (i > 0 && points[i][1] !== points[i - 1][1]) {
        for (let time = points[i - 1][0] + interval; time < points[i][0]; time += interval) times.add(time);
      }
    }
  }
  return [...times].sort((a, b) => a - b);
}

function rig(animation) {
  return animation.artwork;
}

export function renderFrame(animation, time) {
  let svg = rig(animation);
  for (const morph of animation.morphs ?? []) {
    const path = morphPath(morph, time);
    svg = svg.replace(new RegExp(`(<path id="${morph.target}"[^>]*\\bd=")[^"]*(")`), `$1${path}$2`);
  }
  for (const track of animation.tracks) {
    const s = stateAt(track, time);
    const [cx, cy] = track.origin ?? [0, 0];
    // Same transform order as the SVG's CSS, around the same vector origin.
    const transform = `translate(${s.x + cx} ${s.y + cy}) rotate(${s.rotate}) scale(${s.sx} ${s.sy}) translate(${-cx} ${-cy})`;
    svg = svg.replace(new RegExp(`<g id="${track.target}"([^>]*)>`), (_, attributes) =>
      `<g id="${track.target}"${attributes.replace(/ opacity="[^"]*"/, '')} transform="${transform}" opacity="${s.opacity}">`);
  }
  return svg;
}

function animatedSvg(animation, respectReducedMotion = true) {
  const parts = animation.tracks.map((track, index) => {
    const [cx, cy] = track.origin ?? [0, 0];
    const times = trackTimes(track, animation.duration);
    return `#${track.target} { transform-box: view-box; transform-origin: ${cx}px ${cy}px; ${cssState(track, 0)} animation: expression-${index} ${animation.duration}ms linear infinite; }
@keyframes expression-${index} {
${times.map((time) => `${number(time * 100 / animation.duration)}% { ${cssState(track, time)} }`).join('\n')}
}`;
  });
  const pathAnimations = (animation.morphs ?? []).map((morph, index) => {
    const times = trackTimes({ x: morph.progress }, animation.duration);
    return `#${morph.target} { d: path("${morphPath(morph, 0, true)}"); animation: path-morph-${index} ${animation.duration}ms linear infinite; }
@keyframes path-morph-${index} {
${times.map((time) => `${number(time * 100 / animation.duration)}% { d: path("${morphPath(morph, time, true)}"); }`).join('\n')}
}`;
  });
  const style = `<style>
${parts.join('\n')}
${pathAnimations.join('\n')}
${respectReducedMotion ? `@media (prefers-reduced-motion: reduce) {
  ${[...animation.tracks, ...(animation.morphs ?? [])].map((track) => `#${track.target}`).join(', ')} { animation: none; }
}` : ''}
</style>`;
  return rig(animation).replace(/(<svg[^>]*>)/, `$1\n<title>Caipo — ${animation.label}</title>\n${style}`);
}

function validate(animation) {
  if (!/^caipo-[a-z-]+$/.test(animation.id)) throw new Error(`Invalid expression id: ${animation.id}`);
  const targets = new Set();
  for (const track of animation.tracks) {
    if (targets.has(track.target)) throw new Error(`Duplicate track: ${track.target}`);
    targets.add(track.target);
    if (!rig(animation).includes(`<g id="${track.target}"`)) throw new Error(`Unknown group: ${track.target}`);
    for (const property of Object.keys(defaults)) {
      const points = track[property];
      if (!points) continue;
      if (points[0][0] !== 0 || points.at(-1)[0] !== animation.duration) throw new Error(`Incomplete timeline: ${animation.id}/${track.target}/${property}`);
      for (let i = 1; i < points.length; i++) {
        if (points[i][0] <= points[i - 1][0]) throw new Error(`Unsorted timeline: ${animation.id}/${track.target}/${property}`);
      }
      if (points[0][1] !== points.at(-1)[1]) throw new Error(`Loop mismatch: ${animation.id}/${track.target}/${property}`);
    }
  }
  for (const morph of animation.morphs ?? []) {
    if (!rig(animation).includes(`<path id="${morph.target}"`)) throw new Error(`Unknown morph path: ${morph.target}`);
    if (morph.progress[0][0] !== 0 || morph.progress.at(-1)[0] !== animation.duration) throw new Error(`Incomplete morph: ${morph.target}`);
    if (morph.progress[0][1] !== morph.progress.at(-1)[1]) throw new Error(`Morph loop mismatch: ${morph.target}`);
  }
}

async function writeAnimation(animation) {
  validate(animation);
  const raster = async (svg) => sharp(Buffer.from(svg)).resize(width, height).ensureAlpha().raw().toBuffer();
  // Compare against independent supplied files, not a reconstructed approximation.
  // A held expression must reproduce its original artwork pixel for pixel.
  if (animation.original) {
    const expected = await raster(animation.original.source);
    const actual = await raster(renderFrame(animation, animation.posterTime));
    if (!expected.equals(actual)) throw new Error(`Original artwork changed: ${animation.id}`);
  }
  if (animation.noTearsOriginal) {
    const expected = await raster(animation.noTearsOriginal.source);
    if (!expected.equals(await raster(renderFrame(animation, animation.noTearsTime ?? 0)))) throw new Error('The original sad face changed.');
  }
  if (!(await raster(renderFrame(animation, 0))).equals(await raster(renderFrame(animation, animation.duration)))) {
    throw new Error(`The loop has a visible seam: ${animation.id}`);
  }
  await writeFile(new URL(`${animation.id}.svg`, directory), animatedSvg(animation));
  const buffers = [];
  const delays = [];
  let previousSvg;
  for (let time = 0; time < animation.duration; time += interval) {
    const svg = renderFrame(animation, time);
    const delay = Math.min(interval, animation.duration - time);
    if (svg === previousSvg) {
      delays[delays.length - 1] += delay;
      continue;
    }
    buffers.push(await sharp(Buffer.from(svg)).resize(width, height).ensureAlpha().raw().toBuffer());
    delays.push(delay);
    previousSvg = svg;
  }
  const output = fileURLToPath(new URL(`${animation.id}.gif`, directory));
  await sharp(Buffer.concat(buffers), {
    raw: { width, height: height * buffers.length, channels: 4, pageHeight: height },
    limitInputPixels: false,
  }).gif({ loop: 0, delay: delays, colours: 128, dither: 0, effort: 5 }).toFile(output);
  console.log(`${animation.id}: SVG + GIF (${animation.duration}ms, ${buffers.length} frames)`);
}

// A compact animated sheet makes all five deliverables easy to review together.
async function writeOverview() {
  const tileWidth = 210;
  const tileHeight = 280;
  const sheetWidth = tileWidth * animations.length;
  const sheetDuration = 7200;
  const pageInterval = 80;
  const buffers = [];
  const labels = await Promise.all(animations.map(async (animation) => {
    const svg = `<svg width="210" height="40" xmlns="http://www.w3.org/2000/svg"><text x="105" y="25" fill="#F8FF87" font-size="17" font-family="sans-serif" font-weight="600" text-anchor="middle">${animation.label}</text></svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
  }));
  for (let time = 0; time < sheetDuration; time += pageInterval) {
    const layers = [];
    for (let i = 0; i < animations.length; i++) {
      const animation = animations[i];
      // Synchronize the overview's start/end while retaining each full cycle.
      const frame = renderFrame(animation, time / sheetDuration * animation.duration);
      layers.push({ input: await sharp(Buffer.from(frame)).resize(180, 205, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: i * tileWidth + 15, top: 15 });
      layers.push({ input: labels[i], left: i * tileWidth, top: 228 });
    }
    buffers.push(await sharp({ create: { width: sheetWidth, height: tileHeight, channels: 4, background: '#091541' } }).composite(layers).raw().toBuffer());
  }
  await sharp(Buffer.concat(buffers), {
    raw: { width: sheetWidth, height: tileHeight * buffers.length, channels: 4, pageHeight: tileHeight },
    limitInputPixels: false,
  }).gif({ loop: 0, delay: pageInterval, colours: 128, dither: 0, effort: 5 }).toFile(fileURLToPath(new URL('caipo-expressions-preview.gif', directory)));
}

export async function writeDashboardMascots() {
  const cry = animations.find(animation => animation.id === 'caipo-cry');
  const wink = animations.find(animation => animation.id === 'caipo-wink');
  if (!cry || !wink) throw new Error('Caipo dashboard animations are missing.');
  // Match the reference yellow only in the dashboard copies of the artwork.
  const recolorBeak = artwork => artwork.replace(/#f8ff87|rgb\(248,255,135\)/gi, '#ffde68');
  // Keep the sad expression and original tear animation throughout the inactive state.
  const dashboardCry = { ...cry, artwork: recolorBeak(cry.artwork), morphs: [] };
  const dashboardWink = { ...wink, artwork: recolorBeak(wink.artwork) };
  await Promise.all([
    writeFile(new URL('../../dashboard/caipo-cry.svg', directory), animatedSvg(dashboardCry, false)),
    writeFile(new URL('../../dashboard/caipo-wink.svg', directory), animatedSvg(dashboardWink, false)),
  ]);
}

async function main() {
  await mkdir(directory, { recursive: true });
  for (const animation of animations) await writeAnimation(animation);
  await writeDashboardMascots();
  await writeOverview();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

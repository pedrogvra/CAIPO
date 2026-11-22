import assert from 'node:assert/strict';
import sharp from 'sharp';
import { animations, renderFrame } from './generate-caipo-emotions.mjs';
import { createPathMorph } from './caipo-path-morph.mjs';

const raster = async (svg) => sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();

function svgGroup(svg, id) {
  const start = svg.indexOf(`<g id="${id}"`);
  assert(start >= 0, `Missing SVG group: ${id}`);
  const tags = /<\/?g\b[^>]*>/g;
  tags.lastIndex = start;
  let depth = 0;
  for (let tag = tags.exec(svg); tag; tag = tags.exec(svg)) {
    depth += tag[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return svg.slice(start, tags.lastIndex);
  }
  throw new Error(`Unclosed SVG group: ${id}`);
}

for (const animation of animations.filter((item) => item.morphs)) {
  assert(!animation.artwork.includes('neutral-face'), `${animation.id}: duplicate face layer`);
  for (const track of animation.tracks) {
    assert((track.opacity ?? []).every(([, value]) => value === 1), `${animation.id}: fading track`);
  }
  const originalFrame = renderFrame(animation, animation.posterTime);
  assert((await raster(originalFrame)).equals(await raster(animation.original.source)), `${animation.id}: original expression changed`);
  assert((await raster(renderFrame(animation, 0))).equals(await raster(renderFrame(animation, animation.duration))), `${animation.id}: loop seam`);
  if (animation.noTearsOriginal) {
    assert((await raster(renderFrame(animation, animation.noTearsTime))).equals(await raster(animation.noTearsOriginal.source)), 'Original tearless sad face changed');
    // Prove each reset is invisible because the opaque tear has left its clip,
    // rather than because its opacity was lowered or it jumped back on screen.
    const tearLayer = (id, time) => `<svg xmlns="http://www.w3.org/2000/svg" width="337" height="383"><defs><clipPath id="tear-fall-clip"><rect width="337" height="383"/></clipPath></defs><g clip-path="url(#tear-fall-clip)">${svgGroup(renderFrame(animation, time), id)}</g></svg>`;
    for (const [id, ends] of [['left-tear', [4100, 5650]], ['right-tear', [4550, 6050]]]) {
      for (const end of ends) {
        const visible = await raster(tearLayer(id, end - 100));
        assert(visible.some((value, index) => index % 4 === 3 && value > 0), `${id}: tear vanished before leaving the viewport`);
        for (const time of [end, end + 40, end + 41]) {
          const gone = await raster(tearLayer(id, time));
          assert(!gone.some((value, index) => index % 4 === 3 && value > 0), `${id}: visible tear reset at ${time}`);
        }
      }
    }
  }
  let normalized = originalFrame;
  for (const morph of animation.morphs) {
    const interpolate = createPathMorph(morph.from, morph.to, { landmarks: morph.landmarks });
    assert.equal(interpolate(0), morph.from);
    assert.equal(interpolate(1), morph.to);
    assert.equal(interpolate.compatibility.collapsedContours.length, 0);
    const commands = (data) => data.match(/[MCZ]/g).join('');
    assert.equal(commands(interpolate.normalizedFrom), commands(interpolate.normalizedTo), 'CSS command topology differs');
    normalized = normalized.replace(new RegExp(`(<path id="${morph.target}"[^>]*\\bd=")[^"]*(")`), `$1${interpolate.normalizedFrom}$2`);
    for (const progress of [0.25, 0.5, 0.75]) assert(!/NaN|Infinity/.test(interpolate(progress)));
  }
  // CSS interpolates normalized cubics, whereas exact held GIF frames use the
  // supplied path string. Verify subdivision has not changed the visible art.
  const exact = await raster(originalFrame);
  const normalizedPixels = await raster(normalized);
  let maximumDifference = 0;
  let changedChannels = 0;
  let totalDifference = 0;
  let changedPixels = 0;
  for (let i = 0; i < exact.length; i++) {
    const difference = Math.abs(exact[i] - normalizedPixels[i]);
    if (difference) changedChannels++;
    totalDifference += difference;
    maximumDifference = Math.max(maximumDifference, difference);
  }
  for (let i = 0; i < exact.length; i += 4) {
    if ([0, 1, 2, 3].some((channel) => exact[i + channel] !== normalizedPixels[i + channel])) changedPixels++;
  }
  // Exact cubic subdivision changes the renderer's edge antialiasing slightly.
  // Interior colours and the visible curve must remain equivalent, rather than
  // requiring the same renderer flattening decisions for differently split d's.
  assert(totalDifference / exact.length < 0.02, `${animation.id}: normalized curve raster drift`);
  assert(changedPixels / (exact.length / 4) < 0.01, `${animation.id}: normalized curve changed the artwork`);
  console.log(`${animation.id}: original preserved, opaque geometry transition, seamless loop; normalization edge delta mean ${(totalDifference / exact.length).toFixed(5)}, max ${maximumDifference} (${changedChannels} channels).`);
}

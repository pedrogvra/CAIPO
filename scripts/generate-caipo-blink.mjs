// Run with: node scripts/generate-caipo-blink.mjs
// Uses the original vector artwork and Sharp (already installed with Next.js).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const authDirectory = new URL('../public/auth/', import.meta.url);
const original = await readFile(new URL('mascot.svg', authDirectory), 'utf8');
const duration = 7200;
const blinks = [2100, 5290, 5680];
const closeDuration = 90;
const closedDuration = 40;
const openDuration = 110;
const eyeOrigin = 153;
const width = 423;
const height = 481;

const keyframes = [
  [0, 1],
  ...blinks.flatMap((start) => [
    [start, 1],
    [start + closeDuration, 0],
    [start + closeDuration + closedDuration, 0],
    [start + closeDuration + closedDuration + openDuration, 1],
  ]),
  [duration, 1],
];
const percent = (time) => `${((time / duration) * 100).toFixed(5)}%`;
const eyelids = `<g class="caipo-eyelids" fill="none" stroke="#1E55A8" stroke-width="3.6" stroke-linecap="round">
  <path d="M37 149 C48 157 64 157 77 149"/>
  <path d="M134 149 C146 157 163 157 175 149"/>
</g>`;

if (!original.includes('<g id="Group_2">')) {
  throw new Error('The eye group is missing from the original Caipo artwork.');
}

// Keep every original path, including the star and crescent inside the eyes.
const artwork = original.replace(
  /<g id="Group_2">([\s\S]*?)<\/g>/,
  `<g id="Group_2" class="caipo-eyes">$1</g>\n${eyelids}`,
);
const style = `<style>
  .caipo-eyes {
    transform-box: view-box;
    transform-origin: 105.689px ${eyeOrigin}px;
    animation: caipo-blink ${duration}ms ease-in-out infinite;
  }
  .caipo-eyelids {
    opacity: 0;
    animation: caipo-eyelids ${duration}ms ease-in-out infinite;
  }
  @keyframes caipo-blink {
${keyframes.map(([time, openness]) => `    ${percent(time)} { transform: scaleY(${openness}); }`).join('\n')}
  }
  @keyframes caipo-eyelids {
${keyframes.map(([time, openness]) => `    ${percent(time)} { opacity: ${1 - openness}; }`).join('\n')}
  }
  @media (prefers-reduced-motion: reduce) {
    .caipo-eyes { animation: none; transform: none; }
    .caipo-eyelids { animation: none; opacity: 0; }
  }
</style>`;
const animated = artwork.replace(/(<svg[^>]*>)/, `$1\n${style}`);
await writeFile(new URL('caipo-blink.svg', authDirectory), animated);

// Rasterize the same cycle with long holds between blinks, rather than storing
// hundreds of identical frames. GIF transparency makes it reusable on any page.
const ease = (value) => (1 - Math.cos(Math.PI * value)) / 2;
const frames = [];
const delays = [];
let previousEnd = 0;
for (const start of blinks) {
  frames.push(1);
  delays.push(start - previousEnd);
  for (let step = 0; step < 3; step++) {
    frames.push(1 - ease((step + 0.5) / 3));
    delays.push(30);
  }
  frames.push(0);
  delays.push(closedDuration);
  for (let step = 0; step < 5; step++) {
    frames.push(ease((step + 0.5) / 5));
    delays.push(step === 4 ? 30 : 20);
  }
  previousEnd = start + closeDuration + closedDuration + openDuration;
}
frames.push(1);
delays.push(duration - previousEnd);

const buffers = [];
for (const openness of frames) {
  const frame = artwork
    .replace('class="caipo-eyes"', `transform="translate(0 ${eyeOrigin * (1 - openness)}) scale(1 ${openness})"`)
    .replace('class="caipo-eyelids"', `opacity="${1 - openness}"`);
  buffers.push(await sharp(Buffer.from(frame)).resize(width, height).ensureAlpha().raw().toBuffer());
}
await sharp(Buffer.concat(buffers), {
  raw: { width, height: height * buffers.length, channels: 4, pageHeight: height },
})
  .gif({ loop: 0, delay: delays, colours: 128, dither: 0, effort: 7 })
  .toFile(fileURLToPath(new URL('caipo-blink.gif', authDirectory)));

console.log(`Generated caipo-blink.svg and caipo-blink.gif (${duration}ms loop, ${frames.length} frames).`);

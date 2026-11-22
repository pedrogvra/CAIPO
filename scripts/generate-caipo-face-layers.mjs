// Extract facial layers from the original artwork without redrawing any features.
import { readFile, writeFile } from 'node:fs/promises';
import { loadArtwork } from './caipo-original-artwork.mjs';

const publicDirectory = new URL('../public/', import.meta.url);
const motionArtwork = new URL('../src/components/caipo/caipo-face-art.json', import.meta.url);
const read = (name) => readFile(new URL(name, publicDirectory), 'utf8');
const write = (name, svg) => writeFile(new URL(name, publicDirectory), svg);

const [blink, study, tutorialFace, wink, surprise] = await Promise.all([
  read('auth/caipo-blink.svg'),
  read('auth/study-mobile.svg'),
  read('tutorial/caipo-rosto-acolhedor.svg'),
  loadArtwork('Caipo piscando.svg'),
  loadArtwork('Caipo assutado.svg'),
]);

function section(svg, pattern) {
  const value = svg.match(pattern)?.[0];
  if (!value) throw new Error(`Parte da arte não encontrada: ${pattern}`);
  return value;
}

const blinkStyle = section(blink, /<style>[\s\S]*?<\/style>/);
const blinkEyes = section(blink, /<g[^>]+class="caipo-eyes"[^>]*>[\s\S]*?<\/g>/);
const eyelids = section(blink, /<g[^>]+class="caipo-eyelids"[^>]*>[\s\S]*?<\/g>/);
const openMoonEye = section(blink, /<path id="Vector_5"[^>]*\/>/);
const openStarEye = section(blink, /<path id="Vector_6"[^>]*\/>/);
const tutorialBeak = section(tutorialFace, /<path d="M216\.18,286\.808[^>]*\/>/);
const artworkPaths = (art, indices) => art.shapes
  .filter((shape) => indices.includes(shape.pathIndex))
  .map((shape) => shape.markup)
  .join('\n');
const closedWink = artworkPaths(wink, [10, 11, 12, 13]);
const surprisedFeatures = artworkPaths(surprise, [2, 3, 10, 11, 12, 13]);

const svg = (viewBox, contents) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" style="fill-rule:evenodd;clip-rule:evenodd">\n${contents}\n</svg>\n`;
const transform = (matrix, contents) => `<g transform="matrix(${matrix})">${contents}</g>`;
// Match the original eye and beak landmarks to their position in each scene.
const studyTransform = '.721404 -.023299 .023265 .721579 195.29379 6.82577';
const originalToStudy = '.452028 -.0146 .014578 .452138 195.29379 6.82577';
const tutorialTransform = '1.5678 -.279366 .27936 1.56783 46.1319 30.65557';
const curiousEyes = `<g class="caipo-eyes">
  <g transform="rotate(4 153 140)">${openMoonEye}</g>
  <g transform="rotate(-3 60 139)">${openStarEye}</g>
</g>`;

const tutorialLayer = (eyes) => svg('0 0 561 716', blinkStyle + transform(tutorialTransform, eyes + eyelids) + tutorialBeak);

const pathData = (markup) => section(markup, /\sd="[^"]+"/).split('"')[1];
const studySubpaths = pathData(section(study, /<path id="Vector_16"[^>]*\/>/)).split(/(?=M)/);
// Vector_16 contains two cap panels, then the outline and pupil cutout of each eye.
if (studySubpaths.length !== 6) throw new Error('O desenho dos olhos da ilustração mudou.');
const studyEyes = [studySubpaths[2], studySubpaths[4]];
const studyBeak = pathData(section(study, /<path id="Vector_17"[^>]*\/>/));
const studyLight = pathData(section(study, /<path id="Vector_27"[^>]*\/>/));
const motionPaths = (art, indices) => art.shapes
  .filter(shape => indices.includes(shape.pathIndex))
  .map(({ markup }) => ({
    d: pathData(markup),
    transform: [...markup.matchAll(/\stransform="([^"]+)"/g)].map(([, value]) => value).join(' '),
  }));

function studyLayer(contents, features) {
  return svg('0 0 544.969 369.859', studyMask(features) + contents);
}

function studyMask(features) {
  const coverage = features.join(' ');
  return `<defs>
  <path id="feature-silhouette" d="${coverage}" stroke-width="4" stroke-linejoin="round" />
  <clipPath id="study-light">
    <path d="${studyLight}" />
  </clipPath>
  <linearGradient id="light" gradientUnits="userSpaceOnUse" x1="388.564" y1="111.418" x2="326.978" y2="231.682">
    <stop stop-color="#fff4cd" />
    <stop offset="1" stop-color="#99927b" stop-opacity="0" />
  </linearGradient>
</defs>
<use href="#feature-silhouette" fill="#fff" stroke="#fff" />
<use href="#feature-silhouette" fill="url(#light)" stroke="url(#light)" opacity=".25" clip-path="url(#study-light)" />`;
}

// The original eyes remain in the study illustration. Move a lid over them
// on the same timetable as the original blink instead of drawing new pupils.
const blinkKeyframes = section(blinkStyle, /@keyframes caipo-blink\s*\{[\s\S]+?\n  \}/);
const blinkFrames = [...blinkKeyframes.matchAll(/([\d.]+%)\s*\{ transform: scaleY\(([01])\); \}/g)];
const lidClip = (openness) => `inset(-3px -3px ${openness === '1' ? 'calc(100% + 3px)' : '-3px'} -3px) fill-box`;
const blinkCover = blinkFrames.map(([, percent, openness]) =>
  `${percent} { clip-path: ${lidClip(openness)}; }`).join('\n');
const blinkDuration = section(blinkStyle, /animation: caipo-blink \d+ms/).split(' ').at(-1);
const studyBlinkStyle = `<style>
  .study-blink { clip-path: ${lidClip('1')}; animation: study-blink ${blinkDuration} ease-in-out infinite; }
  @keyframes study-blink { ${blinkCover} }
</style>`;
const studyEyelidStyle = blinkStyle.replace(/\s*@media \(prefers-reduced-motion: reduce\) \{[^]*?\n  \}/, '');

await Promise.all([
  write('auth/rosto-piscar.svg', svg('0 0 544.969 369.859', studyEyelidStyle + studyBlinkStyle +
    `<g class="study-blink">${studyMask(studyEyes)}</g>${transform(studyTransform, eyelids)}`)),
  write('auth/rosto-piscadinha.svg', studyLayer(transform(originalToStudy, closedWink), [studyEyes[0]])),
  write('auth/rosto-susto.svg', studyLayer(transform(originalToStudy, surprisedFeatures), [...studyEyes, studyBeak])),
  write('tutorial/caipo-rosto-piscar.svg', tutorialLayer(blinkEyes)),
  write('tutorial/caipo-rosto-curioso.svg', tutorialLayer(curiousEyes)),
  writeFile(motionArtwork, JSON.stringify({
    moon: pathData(openMoonEye),
    star: pathData(openStarEye),
    wink: motionPaths(wink, [10, 11, 12, 13]),
    startledBrows: motionPaths(surprise, [10, 11]),
    startledMouth: motionPaths(surprise, [13])[0],
    tutorialBeak: pathData(tutorialBeak),
    studyEyes,
    studyLight,
  }, null, 2) + '\n'),
]);

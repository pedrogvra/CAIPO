import { loadArtwork } from './caipo-original-artwork.mjs';
import { translatePath } from './caipo-path-morph.mjs';

// Every visible shape below comes from the supplied artwork, without redrawing.
const group = (id, markup) => `<g id="${id}">${markup}</g>`;
const paths = (art, indices) => art.shapes.filter((shape) => indices.includes(shape.pathIndex)).map((shape) => shape.markup).join('');

function prepare(art, parts, extra = '', shapeIds = {}) {
  // Nested groups add motion controls without changing any supplied shape.
  const assemble = (shapes, definitions) => {
    const used = new Set();
    return shapes.map((shape) => {
      const part = shape.pathIndex === null ? null : Object.entries(definitions).find(([, value]) => (value.indices ?? value).includes(shape.pathIndex));
      if (!part) return shapeIds[shape.pathIndex]
        ? shape.markup.replace('<path ', `<path id="${shapeIds[shape.pathIndex]}" `)
        : shape.markup;
      const [id, value] = part;
      if (used.has(id)) return '';
      used.add(id);
      const indices = value.indices ?? value;
      return group(id, assemble(shapes.filter((item) => indices.includes(item.pathIndex)), value.parts ?? {}));
    }).join('');
  };
  const content = assemble(art.shapes, parts);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="337" height="383" viewBox="${art.viewBox}" style="${art.rootStyle}">${group('mascot', content + extra)}</svg>`;
}

export async function createOriginalAnimations() {
  const [wink, sad, sadWithoutTears, angry, surprised, logo] = await Promise.all([
    'Caipo piscando.svg', 'Caipo triste.svg', 'Caipo triste 2.svg',
    'Caipo com raiva.svg', 'Caipo assutado.svg', 'Caipo logo 1.svg',
  ].map(loadArtwork));
  // The original logo uses the same mascot at x +128.217; retain its exact paths.
  const logoPart = (indices) => `<g transform="translate(-128.217 0)">${paths(logo, indices)}</g>`;
  const rightEye = logoPart([2]);
  const pathData = (art, index) => {
    const shape = art.shapes.find((item) => item.pathIndex === index);
    const data = shape?.markup.match(/\bd="([^"]+)"/)?.[1];
    if (!data) throw new Error(`Missing source path: ${art.filename}/${index}`);
    return data;
  };
  const neutralPaths = {
    right: translatePath(pathData(logo, 2), -128.217, 0),
    left: translatePath(pathData(logo, 3), -128.217, 0),
    beak: translatePath(pathData(logo, 10), -128.217, 0),
  };
  const winkArtwork = prepare(wink, { 'left-eye': [2], hat: [3, 4, 5, 6, 7, 8], beak: [9], 'closed-eye': [10, 11, 12, 13] }, group('right-eye', rightEye));
  const neutralArtwork = winkArtwork;
  const cryArtwork = prepare(sad, {
    hat: [2, 3, 4, 5, 6, 7], beak: [8], 'sad-eyes': [9, 10],
    'tear-field': { indices: [11, 12, 13, 14], parts: { 'right-tear': [11, 12], 'left-tear': [13, 14] } },
  }, '', { 8: 'beak-shape', 9: 'right-eye-shape', 10: 'left-eye-shape' })
    .replace(/(<svg[^>]*>)/, '$1<defs><clipPath id="tear-fall-clip" clipPathUnits="userSpaceOnUse"><rect x="0" y="0" width="337" height="383"/></clipPath></defs>')
    .replace('<g id="tear-field">', '<g id="tear-field" clip-path="url(#tear-fall-clip)">');
  const angryArtwork = prepare(angry, {
    hat: [2, 3, 4, 5, 6, 7],
    'expression-face': { indices: [8, 9, 10, 11, 12], parts: {
      beak: [8], 'angry-eyes': [9, 10],
      'left-brow-reveal': { indices: [11], parts: { 'left-brow': [11] } },
      'right-brow-reveal': { indices: [12], parts: { 'right-brow': [12] } },
    } },
  }, '', { 8: 'beak-shape', 9: 'right-eye-shape', 10: 'left-eye-shape' });
  const surprisedArtwork = prepare(surprised, {
    hat: [4, 5, 6, 7, 8, 9],
    'expression-face': { indices: [2, 3, 10, 11, 12, 13], parts: {
      'wide-eyes': [2, 3],
      'right-brow-reveal': { indices: [10], parts: { 'right-brow': [10] } },
      'left-brow-reveal': { indices: [11], parts: { 'left-brow': [11] } },
      beak: { indices: [12, 13], parts: { 'mouth-interior': [13] } },
    } },
  }, '', { 2: 'right-eye-shape', 3: 'left-eye-shape', 12: 'beak-shape' });
  const progress = (duration, start, end, recover, recovered) => [[0, 1], [start, 1], [end, 0], [recover, 0], [recovered, 1], [duration, 1]];
  const angryProgress = progress(6800, 1000, 1440, 4800, 5600);
  const surprisedProgress = progress(6400, 1000, 1260, 4000, 4800);
  const cryProgress = progress(7200, 250, 800, 5800, 6800);
  const faceMorphs = (art, indices, timeline) => ['right', 'left', 'beak'].map((part, index) => ({
    target: part === 'beak' ? 'beak-shape' : `${part}-eye-shape`,
    from: pathData(art, indices[index]), to: neutralPaths[part], progress: timeline,
  }));
  // The sad eyebrows belong to the outer eye contours. Anchor the upper and
  // lower arcs separately so a brow grows from its lid instead of pulling
  // unrelated points out of the side of a round eye.
  const cryMorphs = faceMorphs(sad, [9, 10, 8], cryProgress);
  cryMorphs[0].landmarks = { 0: [
    { from: [34, 1], to: [4, 0.56164] },
    { from: [20, 1], to: [3, 0.41676] },
  ] };
  cryMorphs[1].landmarks = { 0: [
    { from: [35, 1], to: [22, 0.52344] },
    { from: [13, 1], to: [2, 0.66991] },
  ] };
  const brows = (timeline) => ['left', 'right'].map((side) => ({
    target: `${side}-brow-reveal`, origin: [side === 'left' ? 94 : 244, 181],
    sx: timeline.map(([time, neutral]) => [time, 1 - neutral * 0.6]),
    sy: timeline.map(([time, neutral]) => [time, 1 - neutral]),
    y: timeline.map(([time, neutral]) => [time, neutral]),
  }));
  const tearTrack = (target, origin, cycles) => {
    const sx = [[0, 0]];
    const sy = [[0, 0]];
    const y = [[0, 0]];
    for (const [appear, swell, formed, fall] of cycles) {
      const end = fall + 800;
      // A tear stays opaque. It only resets after its entire original shape
      // has passed below the viewport clip, including its white highlight.
      sx.push([appear, 0], [swell, 1.08], [formed, 1], [end, 1], [end + 40, 0]);
      sy.push([appear, 0], [swell, 1.08], [formed, 1], [fall, 1], [fall + 480, 1.18], [end, 1], [end + 40, 0]);
      y.push([fall, 0], ...[3, 12, 27, 48, 75, 108, 147, 192].map((offset, index) => [fall + (index + 1) * 100, offset]), [end + 40, 192], [end + 41, 0]);
    }
    sx.push([7200, 0]); sy.push([7200, 0]); y.push([7200, 0]);
    return { target, origin, linear: ['y'], sx, sy, y };
  };

  return [
    {
      id: 'caipo-wink', label: 'Piscadinha', duration: 6600, posterTime: 2600,
      artwork: winkArtwork, original: wink, sourceFiles: [wink.filename, logo.filename],
      tracks: [
        { target: 'right-eye', origin: [244, 244], sy: [[0, 1], [1100, 1], [1240, 0], [4240, 0], [4420, 1], [6600, 1]] },
        { target: 'closed-eye', opacity: [[0, 0], [1100, 0], [1240, 1], [4240, 1], [4420, 0], [6600, 0]] },
        {
          target: 'mascot', origin: [168.309, 225],
          sx: [[0, 1], [650, 1], [950, 0.985], [1250, 0.95], [1570, 0.955], [2040, 0.985], [2440, 1], [3600, 1], [4090, 0.98], [4390, 0.96], [4790, 0.985], [5250, 1], [6600, 1]],
          sy: [[0, 1], [650, 1], [950, 0.975], [1250, 0.95], [1570, 0.955], [2040, 0.985], [2440, 1], [3600, 1], [4090, 0.98], [4390, 0.96], [4790, 0.985], [5250, 1], [6600, 1]],
          rotate: [[0, 0], [650, 0], [950, 1.4], [1360, -5], [1750, -3.4], [2190, 0.8], [2440, 0], [3600, 0], [4390, -2.7], [4790, 0.8], [5250, 0], [6600, 0]],
          y: [[0, 0], [650, 0], [950, 3], [1360, 1], [1750, 2], [2440, 0], [4090, 0], [4390, 3], [4790, 1], [5250, 0], [6600, 0]],
        },
        { target: 'hat', origin: [132, 84], rotate: [[0, 0], [1000, 0], [1450, 2.7], [1800, -1.5], [2240, 0], [3980, 0], [4500, 1.8], [4880, -0.8], [5250, 0], [6600, 0]] },
        { target: 'left-eye', origin: [91, 221], sy: [[0, 1], [1100, 1], [1320, 0.86], [1750, 0.93], [2320, 1], [6600, 1]] },
        { target: 'beak', origin: [168, 283], rotate: [[0, 0], [1050, 0], [1420, -2.7], [1840, -1.1], [2320, 0], [6600, 0]], y: [[0, 0], [1050, 0], [1420, -1.4], [2320, 0], [6600, 0]] },
      ],
    },
    {
      id: 'caipo-cry', label: 'Choro', duration: 7200, posterTime: 3200,
      artwork: cryArtwork, original: sad, noTearsOriginal: sadWithoutTears, noTearsTime: 800,
      sourceFiles: [sad.filename, sadWithoutTears.filename, logo.filename],
      morphs: cryMorphs,
      tracks: [
        {
          target: 'mascot', origin: [168.309, 225],
          sx: [[0, 1], [820, 1], [1220, 0.99], [1580, 0.985], [1830, 0.995], [2180, 0.985], [2470, 0.995], [2820, 0.99], [3130, 1], [3300, 1], [3690, 0.99], [4010, 0.985], [4300, 0.995], [4700, 0.985], [5030, 0.995], [5470, 0.99], [5980, 1], [7200, 1]],
          sy: [[0, 1], [820, 1], [1220, 0.975], [1580, 0.965], [1830, 0.985], [2180, 0.965], [2470, 0.985], [2820, 0.975], [3130, 1], [3300, 1], [3690, 0.975], [4010, 0.965], [4300, 0.985], [4700, 0.965], [5030, 0.985], [5470, 0.98], [5980, 1], [7200, 1]],
          y: [[0, 0], [820, 0], [1220, 3], [1580, 4.8], [1830, 1], [2180, 4.8], [2470, 1], [2820, 3], [3130, 0], [3300, 0], [3690, 3], [4010, 4.8], [4300, 1], [4700, 4.8], [5030, 1], [5470, 2.5], [5980, 0], [7200, 0]],
        },
        { target: 'sad-eyes', origin: [168, 222], sy: [[0, 1], [1170, 1], [1560, 0.8], [1840, 1], [2190, 0.86], [2530, 1], [3200, 1], [3680, 1], [4010, 0.83], [4340, 1], [4700, 0.86], [5070, 1], [7200, 1]] },
        { target: 'beak', origin: [168, 283], sy: [[0, 1], [1170, 1], [1580, 0.9], [1830, 1], [2180, 0.92], [2550, 1], [3200, 1], [3680, 1], [4010, 0.91], [4340, 1], [4700, 0.93], [5070, 1], [7200, 1]] },
        { target: 'hat', origin: [132, 84], rotate: [[0, 0], [1200, 0], [1670, -1.2], [1940, 0.7], [2310, -0.8], [2860, 0], [3200, 0], [3710, 0], [4140, -1.1], [4460, 0.7], [4880, -0.6], [5470, 0], [7200, 0]] },
        tearTrack('left-tear', [64, 228], [[850, 1910, 2190, 3300], [4250, 4630, 4750, 4850]]),
        tearTrack('right-tear', [272, 228], [[1950, 2880, 3100, 3750], [4700, 5030, 5150, 5250]]),
      ],
    },
    {
      id: 'caipo-confused', label: 'Dúvida', duration: 6800, posterTime: 2800,
      artwork: neutralArtwork, sourceFiles: [wink.filename, logo.filename],
      tracks: [
        { target: 'closed-eye', opacity: [[0, 0], [6800, 0]] },
        {
          target: 'mascot', origin: [168.309, 225],
          sx: [[0, 1], [750, 1], [1160, 0.98], [1630, 0.945], [2740, 0.945], [3230, 0.97], [3660, 0.945], [4500, 0.945], [5080, 0.98], [5560, 1], [6800, 1]],
          sy: [[0, 1], [750, 1], [1160, 0.97], [1630, 0.945], [2740, 0.945], [3230, 0.97], [3660, 0.945], [4500, 0.945], [5080, 0.98], [5560, 1], [6800, 1]],
          rotate: [[0, 0], [800, 0], [1160, 1.4], [1770, -6], [2090, -4.8], [2740, -4.8], [3680, 6], [4010, 4.8], [4500, 4.8], [5140, -1], [5560, 0], [6800, 0]],
          y: [[0, 0], [750, 0], [1160, 3], [1630, 1], [2740, 1], [3230, 3], [3660, 1], [4500, 1], [5080, 1.5], [5560, 0], [6800, 0]],
        },
        { target: 'right-eye', origin: [244, 221], x: [[0, 0], [1100, 0], [1720, -3], [2740, -3], [3550, 3], [4500, 3], [5160, 0], [6800, 0]], sy: [[0, 1], [1300, 1], [1760, 0.8], [2740, 0.8], [3550, 1], [4860, 1], [5100, 0.12], [5260, 1], [6800, 1]] },
        { target: 'left-eye', origin: [91, 221], x: [[0, 0], [1100, 0], [1720, -3], [2740, -3], [3550, 3], [4500, 3], [5160, 0], [6800, 0]], sy: [[0, 1], [2960, 1], [3680, 0.82], [4500, 0.82], [4860, 1], [5100, 0.12], [5260, 1], [6800, 1]] },
        { target: 'beak', origin: [168, 283], rotate: [[0, 0], [1160, 0], [1820, -2.5], [2740, -2.5], [3680, 2.5], [4500, 2.5], [5300, 0], [6800, 0]] },
        { target: 'hat', origin: [132, 84], rotate: [[0, 0], [1100, 0], [1840, 2.5], [2260, 0.8], [2800, 0.8], [3790, -2.5], [4210, -0.8], [4600, -0.8], [5320, 0.6], [5640, 0], [6800, 0]] },
      ],
    },
    {
      id: 'caipo-angry', label: 'Raiva', duration: 6800, posterTime: 2800,
      artwork: angryArtwork, original: angry, sourceFiles: [angry.filename, logo.filename],
      morphs: faceMorphs(angry, [9, 10, 8], angryProgress),
      tracks: [
        ...brows(angryProgress),
        {
          target: 'mascot', origin: [168.309, 225],
          sx: [[0, 1], [850, 1], [1160, 0.985], [1390, 0.965], [1620, 0.985], [2200, 0.985], [2570, 1], [3000, 1], [3350, 0.98], [4330, 0.98], [4650, 0.99], [5250, 1], [6800, 1]],
          sy: [[0, 1], [850, 1], [1160, 0.955], [1390, 0.985], [1620, 0.975], [2200, 0.975], [2570, 1], [3000, 1], [3350, 0.96], [4330, 0.96], [4650, 0.985], [5250, 1], [6800, 1]],
          y: [[0, 0], [850, 0], [1160, 5], [1390, 0], [1620, 2], [2200, 2], [2570, 0], [3000, 0], [3350, 4], [4330, 4], [4650, 1], [5250, 0], [6800, 0]],
          x: [[0, 0], [1360, 0], [1450, -2.5], [1540, 2.5], [1630, -2.3], [1720, 2.3], [1810, -2], [1900, 2], [1990, -1.5], [2080, 1.5], [2200, 0], [3270, 0], [3380, -2.5], [3490, 2.5], [3600, -2.5], [3710, 2.5], [3820, -2], [3930, 2], [4040, -1.6], [4150, 1.6], [4330, 0], [6800, 0]],
        },
        { target: 'left-brow', origin: [90, 185], rotate: [[0, 0], [1180, 0], [1530, -4], [1950, -2.5], [2510, 0], [3060, 0], [3440, -3], [4220, -3], [4640, 0], [6800, 0]], y: [[0, 0], [1180, 0], [1530, 2], [2510, 0], [3060, 0], [3440, 1.6], [4220, 1.6], [4640, 0], [6800, 0]] },
        { target: 'right-brow', origin: [244, 185], rotate: [[0, 0], [1180, 0], [1530, 4], [1950, 2.5], [2510, 0], [3060, 0], [3440, 3], [4220, 3], [4640, 0], [6800, 0]], y: [[0, 0], [1180, 0], [1530, 2], [2510, 0], [3060, 0], [3440, 1.6], [4220, 1.6], [4640, 0], [6800, 0]] },
        { target: 'beak', origin: [168, 283], sx: [[0, 1], [1180, 1], [1530, 0.95], [2510, 1], [3060, 1], [3440, 0.96], [4220, 0.96], [4640, 1], [6800, 1]] },
        { target: 'hat', origin: [132, 84], rotate: [[0, 0], [1300, 0], [1580, 1.7], [1830, -1.4], [2080, 1], [2470, 0], [3200, 0], [3510, -1.5], [3760, 1.2], [4010, -0.8], [4500, 0], [6800, 0]] },
      ],
    },
    {
      id: 'caipo-surprised', label: 'Susto', duration: 6400, posterTime: 2450,
      artwork: surprisedArtwork, original: surprised, sourceFiles: [surprised.filename, logo.filename],
      morphs: faceMorphs(surprised, [2, 3, 12], surprisedProgress),
      tracks: [
        ...brows(surprisedProgress),
        { target: 'mouth-interior', origin: [168.309, 301.46],
          sx: surprisedProgress.map(([time, neutral]) => [time, 1 - neutral]),
          sy: surprisedProgress.map(([time, neutral]) => [time, 1 - neutral]),
          y: surprisedProgress.map(([time, neutral]) => [time, -13.46 * neutral]),
        },
        {
          target: 'mascot', origin: [168.309, 225],
          sx: [[0, 1], [940, 1], [1100, 0.985], [1260, 0.93], [1390, 0.94], [1590, 0.98], [1790, 0.96], [2010, 0.99], [2280, 1], [3800, 1], [4100, 0.985], [4480, 0.99], [4900, 1], [6400, 1]],
          sy: [[0, 1], [940, 1], [1100, 0.96], [1260, 0.94], [1390, 0.92], [1590, 0.96], [1790, 0.99], [2010, 0.98], [2280, 1], [3800, 1], [4100, 0.975], [4480, 0.99], [4900, 1], [6400, 1]],
          y: [[0, 0], [940, 0], [1100, 5], [1260, -8], [1390, -12], [1590, 5], [1790, -0.8], [2010, 1], [2280, 0], [3800, 0], [4100, 3], [4480, 1], [4900, 0], [6400, 0]],
          rotate: [[0, 0], [940, 0], [1100, -0.5], [1260, -1.5], [1390, 1], [1590, -1.4], [1790, 0.8], [2010, -0.3], [2280, 0], [6400, 0]],
        },
        { target: 'hat', origin: [132, 84], y: [[0, 0], [1120, 0], [1380, -2], [1580, -4], [1770, 1], [1980, -0.5], [2240, 0], [6400, 0]], rotate: [[0, 0], [1120, 0], [1380, 2], [1580, -3], [1770, 1.5], [1980, -0.6], [2240, 0], [6400, 0]] },
        { target: 'wide-eyes', origin: [168, 221], sy: [[0, 1], [1120, 1], [1390, 1.06], [1730, 1.025], [2210, 1], [6400, 1]] },
        { target: 'right-brow', origin: [249, 174], y: [[0, 0], [1120, 0], [1390, -4], [1730, -1.5], [2210, 0], [6400, 0]], rotate: [[0, 0], [1120, 0], [1390, -2.5], [1730, -1], [2210, 0], [6400, 0]] },
        { target: 'left-brow', origin: [87, 174], y: [[0, 0], [1120, 0], [1390, -4], [1730, -1.5], [2210, 0], [6400, 0]], rotate: [[0, 0], [1120, 0], [1390, 2.5], [1730, 1], [2210, 0], [6400, 0]] },
        { target: 'beak', origin: [168, 283], sx: [[0, 1], [1120, 1], [1390, 0.95], [1730, 0.98], [2210, 1], [6400, 1]], sy: [[0, 1], [1120, 1], [1390, 1.07], [1730, 1.025], [2210, 1], [6400, 1]] },
      ],
    },
  ];
}

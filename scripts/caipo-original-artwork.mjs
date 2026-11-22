import { readFile } from 'node:fs/promises';

// These source files are copied without changes from the supplied artwork.
export const originalFilenames = Object.freeze([
  'Caipo assutado.svg',
  'Caipo com raiva.svg',
  'Caipo piscando.svg',
  'Caipo triste 2.svg',
  'Caipo triste.svg',
  'Caipo logo 1.svg',
]);

function attribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`));
  return match?.[2] ?? '';
}

/**
 * Read one of the supplied SVGs, retaining every shape and ancestor transform.
 * pathIndex is the zero-based <path> ordinal; ellipses/rectangles use null.
 * An animation group can wrap markup with its origin in SVG-global coordinates.
 * This intentionally accepts only the small SVG vocabulary in these originals.
 */
export async function loadArtwork(filename) {
  if (!originalFilenames.includes(filename)) throw new Error(`Unknown Caipo original: ${filename}`);
  const url = new URL(`../public/auth/animations/originals/${encodeURIComponent(filename)}`, import.meta.url);
  const source = await readFile(url, 'utf8');
  const xml = source
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<\?xml\s[^?]*\?>/, '')
    .replace(/<!DOCTYPE\s+svg\s+PUBLIC\s+"-\/\/W3C\/\/DTD SVG 1\.1\/\/EN"\s+"http:\/\/www\.w3\.org\/Graphics\/SVG\/1\.1\/DTD\/svg11\.dtd"\s*>/, '');
  const shapes = [];
  const groups = [];
  let root = null;
  let closed = false;
  let pathIndex = 0;
  let position = 0;
  for (const match of xml.matchAll(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g)) {
    if (match.index !== position) throw new Error(`Malformed XML in ${filename}`);
    const tag = match[0];
    position += tag.length;
    if (/^\s*$/.test(tag) || tag.startsWith('<!--')) continue;
    if (tag[0] !== '<') throw new Error(`Unsupported text in ${filename}`);
    if (/^<svg\s/.test(tag)) {
      if (root || closed || /\/\s*>$/.test(tag)) throw new Error(`Invalid SVG root in ${filename}`);
      root = tag;
      continue;
    }
    if (!root || closed) throw new Error(`Content outside SVG in ${filename}`);
    if (/^<g(?:\s|>)/.test(tag) && !/\/\s*>$/.test(tag)) {
      groups.push(tag);
      continue;
    }
    if (/^<\/g\s*>$/.test(tag)) {
      if (!groups.length) throw new Error(`Unmatched group in ${filename}`);
      groups.pop();
      continue;
    }
    if (/^<\/svg\s*>$/.test(tag)) {
      if (groups.length) throw new Error(`Unclosed group in ${filename}`);
      closed = true;
      continue;
    }
    const shape = tag.match(/^<(path|ellipse|rect)(?:\s|\/)/)?.[1];
    if (shape && /\/\s*>$/.test(tag)) {
      if (shape === 'path' && !attribute(tag, 'd')) throw new Error(`Empty path in ${filename}`);
      shapes.push({
        pathIndex: shape === 'path' ? pathIndex++ : null,
        markup: groups.join('') + tag + '</g>'.repeat(groups.length),
      });
      continue;
    }
    throw new Error(`Unsupported SVG element in ${filename}: ${tag.slice(0, 100)}`);
  }
  if (position !== xml.length || !root || !closed || !shapes.length) throw new Error(`Incomplete SVG in ${filename}`);
  const viewBox = attribute(root, 'viewBox');
  if (!/^0 0 \d+ \d+$/.test(viewBox)) throw new Error(`Unsupported viewBox in ${filename}: ${viewBox}`);
  return { filename, source, viewBox, rootStyle: attribute(root, 'style'), shapes };
}

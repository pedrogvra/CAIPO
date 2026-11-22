// Shared by the standalone gallery and the React authentication mascot.
// The SVGs and GIFs remain usable independently as ordinary looping images.
const sources = new Set([
  new URL('../caipo-blink.svg', import.meta.url).pathname,
  ...['wink', 'cry', 'confused', 'angry', 'surprised'].map((name) => new URL(`./caipo-${name}.svg`, import.meta.url).pathname),
]);
const templates = new Map();
let instanceNumber = 0;
const namespace = 'http://www.w3.org/2000/svg';
const clamp = (value) => Math.max(-1, Math.min(1, value));
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function template(source) {
  const url = new URL(source, document.baseURI);
  if (url.origin !== location.origin || !sources.has(url.pathname)) throw new Error('Unknown Caipo artwork.');
  if (!templates.has(url.pathname)) {
    templates.set(url.pathname, fetch(url.pathname).then(async (response) => {
      if (!response.ok) throw new Error('Could not load Caipo.');
      return response.text();
    }).catch((error) => { templates.delete(url.pathname); throw error; }));
  }
  return templates.get(url.pathname);
}

function createSvg(source) {
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg') throw new Error('Invalid Caipo SVG.');
  const svg = document.importNode(parsed.documentElement, true);
  svg.querySelectorAll('script, foreignObject, iframe, image, use').forEach((node) => node.remove());
  svg.querySelectorAll('*').forEach((node) => {
    for (const attribute of Array.from(node.attributes)) {
      if (/^on/i.test(attribute.name) || /href$/i.test(attribute.name)) node.removeAttribute(attribute.name);
    }
  });
  const eyes = Array.from(svg.querySelectorAll('#Group_2, #left-eye, #right-eye, #neutral-left-eye, #neutral-right-eye, [data-caipo-eye]'));
  // SVG IDs, classes AND keyframe names must be scoped: several expressions are
  // displayed inline in one document, each with its own independent timeline.
  const prefix = `caipo-instance-${++instanceNumber}-`;
  const ids = new Map();
  const classes = new Map();
  svg.querySelectorAll('[id]').forEach((node) => { ids.set(node.id, prefix + node.id); node.id = ids.get(node.id); });
  svg.querySelectorAll('[class]').forEach((node) => {
    const names = Array.from(node.classList);
    names.forEach((name) => classes.set(name, prefix + name));
    node.setAttribute('class', names.map((name) => classes.get(name)).join(' '));
  });
  // Local SVG references must follow their scoped IDs too. Otherwise a tear's
  // clipping region would stop working when several mascots share one page.
  svg.querySelectorAll('*').forEach((node) => {
    for (const attribute of Array.from(node.attributes)) {
      if (!attribute.value.includes('url(')) continue;
      node.setAttribute(attribute.name, attribute.value.replace(/#([A-Za-z_][\w-]*)/g,
        (all, id) => ids.has(id) ? '#' + ids.get(id) : all));
    }
  });
  const styles = Array.from(svg.querySelectorAll('style'));
  const keyframes = new Map();
  for (const style of styles) {
    for (const match of style.textContent.matchAll(/@keyframes\s+([\w-]+)/g)) keyframes.set(match[1], prefix + match[1]);
  }
  for (const style of styles) {
    let css = style.textContent.replace(/#([A-Za-z_][\w-]*)/g, (all, id) => ids.has(id) ? '#' + ids.get(id) : all);
    for (const [name, scoped] of classes) css = css.replace(new RegExp(`\\.${escape(name)}(?![\\w-])`, 'g'), '.' + scoped);
    for (const [name, scoped] of keyframes) css = css.replace(new RegExp(`(?<![\\w-])${escape(name)}(?![\\w-])`, 'g'), scoped);
    style.textContent = css;
  }
  // Drawings retain their original paths. Interactive transforms are on outer
  // wrappers, leaving the existing facial animation tracks untouched.
  const pose = document.createElementNS(namespace, 'g');
  for (const child of Array.from(svg.children)) {
    if (!['style', 'title', 'desc', 'defs'].includes(child.localName)) pose.append(child);
  }
  svg.append(pose);
  const glances = eyes.map((eye) => {
    const wrapper = document.createElementNS(namespace, 'g');
    eye.before(wrapper);
    wrapper.append(eye);
    return wrapper;
  });
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  Object.assign(svg.style, { display: 'block', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
  const viewBox = svg.viewBox.baseVal;
  return { svg, pose, glances, width: viewBox.width, height: viewBox.height, styles: styles.map((node) => ({ node, css: node.textContent })) };
}

/**
 * Attach to a button, or use a separate empty art host with options.trigger.
 * Returns after the SVG is ready. replay() plays one deliberate reaction.
 */
export async function attachCaipo(host, options) {
  const trigger = options.trigger ?? host;
  const fallback = Array.from(host.childNodes);
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const reduceMotion = () => options.respectReducedMotion !== false && preference.matches;
  const controller = new AbortController();
  const listenerOptions = { signal: controller.signal, passive: true };
  const idleSource = options.src;
  const reactionSource = options.reactionSrc ?? idleSource;
  let current;
  let destroyed = false;
  let version = 0;
  let timer;
  let frame;
  let playing = false;
  let starting = false;
  const pose = { x: 0, y: 0, rotate: 0, gazeX: 0, gazeY: 0, pop: 0 };
  const target = { ...pose };

  function paint() {
    if (!current) return;
    const cx = current.width / 2;
    const cy = current.height * 0.58;
    const scale = 1 + pose.pop;
    if (options.eyesOnly) current.pose.removeAttribute('transform');
    else current.pose.setAttribute('transform', `translate(${cx + pose.x} ${cy + pose.y}) rotate(${pose.rotate}) scale(${scale}) translate(${-cx} ${-cy})`);
    current.glances.forEach((eye) => eye.setAttribute('transform', `translate(${pose.gazeX} ${pose.gazeY})`));
  }

  function animatePose() {
    frame = undefined;
    let moving = false;
    for (const key of Object.keys(pose)) {
      pose[key] += (target[key] - pose[key]) * 0.16;
      if (Math.abs(target[key] - pose[key]) < 0.002) pose[key] = target[key];
      else moving = true;
    }
    paint();
    if (moving && !destroyed) frame = requestAnimationFrame(animatePose);
  }

  function move() {
    if (!frame && !destroyed) frame = requestAnimationFrame(animatePose);
  }

  function resetPose() {
    Object.keys(target).forEach((key) => { target[key] = 0; });
    if (reduceMotion() && !playing) {
      cancelAnimationFrame(frame);
      frame = undefined;
      Object.assign(pose, target);
      paint();
      return;
    }
    move();
  }

  async function show(source, explicit = false) {
    const token = ++version;
    const art = await template(source);
    if (destroyed || token !== version) return false;
    const next = createSvg(art);
    if (explicit || options.respectReducedMotion === false) {
      // Deliberate click/tap playback is allowed even with reduced motion. The
      // preference itself and all other artwork on the page stay unchanged.
      next.styles.forEach(({ node, css }) => { node.textContent = css.replace(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, ''); });
    }
    current = next;
    host.replaceChildren(next.svg);
    paint();
    host.dataset.caipoReady = 'true';
    return true;
  }

  async function replay() {
    if (destroyed || playing || starting) return;
    starting = true;
    clearTimeout(timer);
    let reactionShown;
    try {
      reactionShown = await show(reactionSource, true);
    } finally {
      starting = false;
    }
    if (!reactionShown) return;
    playing = true;
    host.dataset.caipoPlaying = 'true';
    // Force style resolution before querying this SVG's scoped animations.
    current.svg.getBoundingClientRect();
    const animations = current.svg.getAnimations({ subtree: true });
    let duration = 0;
    for (const animation of animations) {
      const timing = animation.effect.getTiming();
      duration = Math.max(duration, Number(timing.duration) || 0);
      animation.effect.updateTiming({ iterations: 1 });
      animation.currentTime = 0;
      animation.play();
    }
    if (!reduceMotion() && !options.eyesOnly) { target.pop = 0.025; move(); }
    const token = version;
    setTimeout(() => { if (!destroyed && token === version) { target.pop = 0; move(); } }, 160);
    options.onActivate?.(options.label);
    timer = setTimeout(async () => {
      if (destroyed || token !== version) return;
      try { await show(idleSource); } catch { /* Keep the completed artwork visible. */ }
      finally {
        playing = false;
        host.dataset.caipoPlaying = 'false';
        if (reduceMotion()) resetPose();
      }
    }, duration || 7200);
  }

  function pointer(event) {
    if ((reduceMotion() && !playing) || event.pointerType === 'touch' || !current) return;
    const rect = trigger.getBoundingClientRect();
    const page = options.follow === 'page' || options.follow === 'surface';
    const x = clamp((event.clientX - rect.left - rect.width / 2) / (page ? Math.max(240, rect.width * 1.6) : rect.width / 2));
    const y = clamp((event.clientY - rect.top - rect.height / 2) / (page ? Math.max(240, rect.height * 1.6) : rect.height / 2));
    target.x = options.eyesOnly ? 0 : x * current.width * 0.012;
    target.y = options.eyesOnly ? 0 : y * current.height * 0.007;
    target.rotate = options.eyesOnly ? 0 : x * 3;
    target.gazeX = x * current.width * 0.009;
    target.gazeY = y * current.height * 0.005;
    move();
  }

  const surface = options.followSurface ?? (options.follow === 'page' ? window : trigger);
  surface.addEventListener('pointermove', pointer, listenerOptions);
  surface.addEventListener('pointerleave', resetPose, listenerOptions);
  surface.addEventListener('pointercancel', resetPose, listenerOptions);
  window.addEventListener('blur', resetPose, listenerOptions);
  if (options.activateOnClick !== false) {
    trigger.addEventListener('click', () => { replay().catch(() => {}); }, { signal: controller.signal });
  }
  preference.addEventListener('change', () => {
    if (options.respectReducedMotion === false) return;
    clearTimeout(timer);
    playing = false;
    host.dataset.caipoPlaying = 'false';
    resetPose();
    show(idleSource).catch(() => {});
  }, { signal: controller.signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      current?.svg.getAnimations({ subtree: true }).forEach((animation) => animation.pause());
      resetPose();
    } else if (!reduceMotion() || playing) {
      current?.svg.getAnimations({ subtree: true }).forEach((animation) => animation.play());
    }
  }, { signal: controller.signal });

  try { await show(idleSource); }
  catch (error) { controller.abort(); throw error; }
  return {
    replay,
    destroy() {
      destroyed = true;
      version++;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      controller.abort();
      host.replaceChildren(...fallback);
      delete host.dataset.caipoReady;
      delete host.dataset.caipoPlaying;
    },
  };
}

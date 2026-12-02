// Helpers for drawing a Three.js scene into a long-lived SVG, one render pass per object,
// while touching the DOM as little as possible (so the browser only repaints what changed).
//
// Each SVGRenderer here never shows its own <svg>: its appendChild is redirected to whatever
// group `sink.target` points at. Give every moving object its own renderer, so its pooled path
// nodes stay its own from frame to frame.

import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** Puts `node` at position `at.cursor` inside `parent` (only touching the DOM if it is not already there). */
export function placeAt(parent: Element, node: Node, at: { cursor: number }) {
  const here = parent.childNodes[at.cursor];
  if (here !== node) parent.insertBefore(node, here ?? null);
  at.cursor++;
}

/** Removes whatever is left after the cursor. */
export function trimAfter(parent: Element, at: { cursor: number }) {
  while (parent.childNodes.length > at.cursor) parent.lastChild!.remove();
}

/**
 * Makes a renderer path skip attribute writes that change nothing (so the browser does not
 * repaint it), and adds a stroke in the fill colour, which hides hairline seams between faces.
 */
function guardPath(el: SVGElement & { guarded?: boolean }) {
  const set = el.setAttribute.bind(el);
  el.guarded = true;
  el.setAttribute = (name: string, value: string) => {
    if (name === 'style') {
      const fill = /fill:([^;]+)/.exec(value);
      if (fill) value = `${value};stroke:${fill[1]}`;
    }
    if (el.getAttribute(name) !== value) set(name, value);
  };
}

export interface Sink {
  target: Element;
  cursor: number;
}

export function createSink(): Sink {
  return { target: document.createElementNS(SVG_NS, 'g'), cursor: 0 };
}

/** An SVGRenderer that draws into `sink.target` instead of its own element. */
export function makePassRenderer(sink: Sink) {
  const r = new SVGRenderer();
  r.setQuality('high');
  r.setPrecision(1);
  r.autoClear = false;
  r.domElement.appendChild = <T extends Node>(n: T) => {
    if (!(n as unknown as { guarded?: boolean }).guarded) guardPath(n as unknown as SVGElement);
    placeAt(sink.target, n, sink);
    return n;
  };
  return r;
}

/** Renders `scene` with only `pass` visible (among `passes`) into `into`, reusing its nodes. */
export function drawPass(
  r: SVGRenderer,
  sink: Sink,
  into: Element,
  scene: Parameters<SVGRenderer['render']>[0],
  camera: Parameters<SVGRenderer['render']>[1],
  pass: { visible: boolean },
  passes: { visible: boolean }[],
) {
  sink.target = into;
  sink.cursor = 0;
  for (const o of passes) o.visible = o === pass;
  r.clear(); // resets its path counter (its own element is always empty)
  r.render(scene, camera);
  trimAfter(into, sink);
}

/** Matches an SVG's coordinate system to SVGRenderer's (origin at the centre). */
export function sizeSvg(svg: SVGSVGElement, w: number, h: number) {
  svg.setAttribute('viewBox', `${-w / 2} ${-h / 2} ${w} ${h}`);
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
}

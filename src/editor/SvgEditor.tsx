import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { SVG, type Element as SvgElement, type Svg } from '@svgdotjs/svg.js';
import gsap from 'gsap';

export interface SvgEditorHandle {
  download: (filename?: string) => void;
}

interface SvgEditorProps {
  markup: string | null;
}

/**
 * Editable SVG canvas powered by SVG.js. Each triangle SVGRenderer emits is a
 * <path>, so faces can be selected, recoloured and animated individually.
 */
export const SvgEditor = forwardRef<SvgEditorHandle, SvgEditorProps>(function SvgEditor({ markup }, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const drawRef = useRef<Svg | null>(null);
  const rootRef = useRef<Svg | null>(null);
  const [selected, setSelected] = useState<SvgElement[]>([]);
  const [color, setColor] = useState('#ffd54a');
  const [pathCount, setPathCount] = useState(0);

  // Create the SVG.js drawing once.
  useEffect(() => {
    const draw = SVG().addTo(hostRef.current!).size('100%', '100%');
    drawRef.current = draw;
    return () => {
      draw.remove();
      drawRef.current = null;
    };
  }, []);

  // (Re)import exported markup whenever it changes.
  useEffect(() => {
    const draw = drawRef.current;
    if (!draw) return;
    gsap.killTweensOf(draw.find('path').map((p) => p.node));
    draw.clear();
    setSelected([]);
    if (!markup) {
      rootRef.current = null;
      setPathCount(0);
      return;
    }

    draw.svg(markup);
    const root = draw.last() as Svg;
    root.size('100%', '100%').attr('preserveAspectRatio', 'xMidYMid meet');
    rootRef.current = root;

    const paths = root.find('path');
    setPathCount(paths.length);

    paths.forEach((p) => {
      p.css('cursor', 'pointer');
      p.on('click', (e: Event) => {
        const additive = (e as MouseEvent).shiftKey;
        setSelected((prev) => {
          const next = additive ? (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]) : [p];
          paths.forEach((x) => x.removeClass('is-selected'));
          next.forEach((x) => x.addClass('is-selected'));
          return next;
        });
      });
    });

    // Intro: faces fly in with a GSAP stagger.
    gsap.from(paths.map((p) => p.node), {
      opacity: 0,
      scale: 0.4,
      transformOrigin: '50% 50%',
      duration: 0.6,
      ease: 'back.out(1.7)',
      stagger: { amount: 0.8, from: 'center' },
    });
  }, [markup]);

  const allPaths = () => rootRef.current?.find('path') ?? null;

  const applyColor = (c: string) => {
    setColor(c);
    selected.forEach((p) => p.css({ fill: c, stroke: c }));
  };

  const selectSameColor = () => {
    const paths = allPaths();
    if (!paths || selected.length === 0) return;
    const target = selected[0].css('fill');
    const next = paths.filter((p) => p.css('fill') === target);
    paths.forEach((x) => x.removeClass('is-selected'));
    next.forEach((x) => x.addClass('is-selected'));
    setSelected(next);
  };

  const clearSelection = () => {
    allPaths()?.forEach((x) => x.removeClass('is-selected'));
    setSelected([]);
  };

  const explode = () => {
    const paths = allPaths();
    if (!paths) return;
    const nodes = paths.map((p) => p.node as unknown as SVGGraphicsElement);
    // SVGRenderer's viewBox is centred on 0,0 — push each face outward from it.
    gsap.to(nodes, {
      x: (_i, n: SVGGraphicsElement) => {
        const b = n.getBBox();
        return (b.x + b.width / 2) * 0.35;
      },
      y: (_i, n: SVGGraphicsElement) => {
        const b = n.getBBox();
        return (b.y + b.height / 2) * 0.35;
      },
      rotation: () => gsap.utils.random(-90, 90),
      transformOrigin: '50% 50%',
      duration: 1.1,
      ease: 'expo.out',
      yoyo: true,
      repeat: 1,
      repeatDelay: 0.3,
    });
  };

  const wave = () => {
    const paths = allPaths();
    if (!paths) return;
    gsap.to(paths.map((p) => p.node), {
      y: -14,
      duration: 0.35,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: 1,
      stagger: { amount: 1.2, grid: 'auto', from: 'start' },
    });
  };

  useImperativeHandle(ref, () => ({
    download(filename = 'scene.svg') {
      const root = rootRef.current;
      if (!root) return;
      const clone = root.clone();
      clone.find('.is-selected').forEach((p) => p.removeClass('is-selected'));
      clone.find('path').forEach((p) => p.css('cursor', ''));
      const blob = new Blob([clone.svg()], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      a.click();
      URL.revokeObjectURL(url);
    },
  }));

  return (
    <div className="editor">
      <div className="toolbar">
        <span className="meta">{markup ? `${pathCount} faces` : 'No export yet'}</span>
        <span className="meta">{selected.length ? `${selected.length} selected` : 'Click a face (Shift = multi)'}</span>
        <label className="color">
          <input type="color" value={color} onChange={(e) => applyColor(e.target.value)} disabled={!selected.length} />
        </label>
        <button onClick={selectSameColor} disabled={!selected.length}>Select same colour</button>
        <button onClick={clearSelection} disabled={!selected.length}>Clear</button>
        <button onClick={explode} disabled={!markup}>Explode</button>
        <button onClick={wave} disabled={!markup}>Wave</button>
      </div>
      <div className="svg-host" ref={hostRef}>
        {!markup && <p className="empty">Export a frame from the 3D view to edit it here as SVG.</p>}
      </div>
    </div>
  );
});

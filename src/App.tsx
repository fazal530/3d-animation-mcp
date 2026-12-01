import { useCallback, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Scene, type GetState } from './scene/Scene';
import { SvgEditor, type SvgEditorHandle } from './editor/SvgEditor';
import { renderToSvg, type SvgExport } from './svg/renderToSvg';
import { GardenWorld } from './garden/GardenWorld';

export function App() {
  const getState = useRef<GetState | null>(null);
  const editor = useRef<SvgEditorHandle>(null);
  const [playing, setPlaying] = useState(true);
  const [exported, setExported] = useState<SvgExport | null>(null);
  const [view, setView] = useState<'studio' | 'garden'>('garden');

  const onReady = useCallback((get: GetState) => {
    getState.current = get;
  }, []);

  const exportFrame = () => {
    const get = getState.current;
    if (!get) return;
    const { scene, camera, size } = get();
    setExported(renderToSvg(scene, camera, size.width, size.height));
  };

  return (
    <div className={`app${view === 'garden' ? ' garden-view' : ''}`}>
      <header>
        <h1>3D → SVG Studio</h1>
        <p>Three.js · React Three Fiber · GSAP · SVGRenderer · SVG.js</p>
        <nav className="tabs">
          <button className={view === 'garden' ? 'active' : ''} onClick={() => setView('garden')}>Ahmad's Garden</button>
          <button className={view === 'studio' ? 'active' : ''} onClick={() => setView('studio')}>Studio</button>
        </nav>
      </header>

      {view === 'garden' && (
        <section className="panel full">
          <GardenWorld />
        </section>
      )}

      {view === 'studio' && (
        <>

      <section className="panel">
        <div className="panel-head">
          <h2>3D scene</h2>
          <button onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
          <button className="primary" onClick={exportFrame}>Export frame → SVG</button>
        </div>
        <div className="canvas-wrap">
          <Canvas camera={{ position: [0, 1.5, 7], fov: 45 }} dpr={[1, 2]}>
            <Scene playing={playing} onReady={onReady} />
          </Canvas>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>SVG editor</h2>
          {exported && <span className="meta">{(exported.bytes / 1024).toFixed(1)} KB</span>}
          <button onClick={() => editor.current?.download()} disabled={!exported}>Download SVG</button>
        </div>
        <SvgEditor ref={editor} markup={exported?.markup ?? null} />
      </section>
        </>
      )}
    </div>
  );
}

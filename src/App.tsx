import { lazy, Suspense, useState } from 'react';
import { GardenWorld } from './garden/GardenWorld';

// The studio is a separate download, so visitors to the garden don't wait for it.
const Studio = lazy(() => import('./Studio'));

export function App() {
  const [view, setView] = useState<'studio' | 'garden'>('garden');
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
        <Suspense fallback={<p className="meta">Loading the studio…</p>}>
          <Studio />
        </Suspense>
      )}
    </div>
  );
}

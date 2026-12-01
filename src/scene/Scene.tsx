import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import gsap from 'gsap';
import type { Group, Mesh } from 'three';
import type { RootState } from '@react-three/fiber';

export type GetState = () => RootState;

interface SceneProps {
  playing: boolean;
  onReady: (get: GetState) => void;
}

/** Hands the R3F store getter to the parent so it can export the live scene. */
function Bridge({ onReady }: { onReady: (get: GetState) => void }) {
  const get = useThree((s) => s.get);
  useEffect(() => onReady(get), [get, onReady]);
  return null;
}

export function Scene({ playing, onReady }: SceneProps) {
  const knot = useRef<Mesh>(null!);
  const ico = useRef<Mesh>(null!);
  const orbit = useRef<Group>(null!);
  const cubes = useRef<Mesh[]>([]);
  const tl = useRef<gsap.core.Timeline | null>(null);

  // GSAP drives every animated property directly on the Three.js objects.
  useEffect(() => {
    const ctx = gsap.context(() => {
      const t = gsap.timeline({ repeat: -1, defaults: { ease: 'power2.inOut' } });

      t.to(knot.current.rotation, { x: Math.PI * 2, y: Math.PI, duration: 6, ease: 'none' }, 0);
      t.to(knot.current.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 1.5, yoyo: true, repeat: 3 }, 0);

      t.to(ico.current.position, { y: 1.6, duration: 1.5, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0);
      t.to(ico.current.rotation, { y: Math.PI * 2, duration: 6, ease: 'none' }, 0);

      t.to(orbit.current.rotation, { y: -Math.PI * 2, duration: 6, ease: 'none' }, 0);
      cubes.current.forEach((c, i) => {
        t.to(c.rotation, { x: Math.PI, z: Math.PI, duration: 3, yoyo: true, repeat: 1 }, i * 0.15);
      });

      tl.current = t;
    });
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (!tl.current) return;
    if (playing) tl.current.play();
    else tl.current.pause();
  }, [playing]);

  return (
    <>
      <Bridge onReady={onReady} />
      <color attach="background" args={['#11131a']} />

      {/* SVGRenderer adds ambient colour at full strength — keep it dim. */}
      <ambientLight color="#2a2d3a" intensity={1} />
      <directionalLight position={[5, 6, 4]} intensity={1.3} color="#ffffff" />
      <directionalLight position={[-6, -2, -3]} intensity={0.45} color="#7aa2ff" />

      <mesh ref={knot}>
        <torusKnotGeometry args={[1, 0.32, 96, 10]} />
        <meshLambertMaterial color="#ff7a59" flatShading />
      </mesh>

      <mesh ref={ico} position={[2.8, 0.4, 0]}>
        <icosahedronGeometry args={[0.6, 1]} />
        <meshLambertMaterial color="#6ee7b7" flatShading />
      </mesh>

      <group ref={orbit}>
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2;
          return (
            <mesh
              key={i}
              ref={(m) => {
                if (m) cubes.current[i] = m;
              }}
              position={[Math.cos(a) * 2.2, -1.6, Math.sin(a) * 2.2]}
            >
              <boxGeometry args={[0.45, 0.45, 0.45]} />
              <meshLambertMaterial color={`hsl(${210 + i * 20}, 80%, 62%)`} />
            </mesh>
          );
        })}
      </group>

      <OrbitControls enableDamping makeDefault />
    </>
  );
}

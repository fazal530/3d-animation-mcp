import type { Camera, Scene } from 'three';
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js';

export interface SvgExport {
  markup: string;
  faces: number;
  bytes: number;
}

/**
 * Renders a Three.js scene into SVG markup using SVGRenderer.
 *
 * SVGRenderer supports: MeshBasic / Lambert / Phong / Standard / Normal materials,
 * Line materials, Sprites/Points, and Ambient / Directional / Point lights
 * (ambient intensity is ignored — tint the ambient colour instead).
 */
export function renderToSvg(scene: Scene, camera: Camera, width: number, height: number): SvgExport {
  const renderer = new SVGRenderer();
  renderer.setSize(width, height);
  renderer.setQuality('high');
  renderer.render(scene, camera);

  const svg = renderer.domElement;
  // XMLSerializer already emits xmlns for SVG-namespaced elements.
  const markup = new XMLSerializer().serializeToString(svg);

  return {
    markup,
    faces: renderer.info.render.faces,
    bytes: new Blob([markup]).size,
  };
}

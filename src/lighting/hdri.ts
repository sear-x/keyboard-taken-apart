import {
  BackSide,
  EquirectangularReflectionMapping,
  Mesh,
  MeshBasicMaterial,
  Scene,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { bakeEnvironment, createPanels, EDGE_PANELS } from './studio';

/**
 * A photographed studio (Poly Haven "Studio Small 08", CC0) as the environment, for the lighting
 * comparisons in DECISIONS.md D-024 and D-045. Review builds only: this file is imported on demand
 * behind the REVIEW flag, so neither it nor the 1.5 MB photo is part of the real site.
 * The photo lives in `review-assets/`, outside git (see review/M1/NOTES.md for where to get it).
 */
const HDRI_URL = new URL('../../review-assets/studio_small_08_1k.hdr', import.meta.url).href;

async function loadPhoto(): Promise<Texture> {
  const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
  return new HDRLoader().loadAsync(HDRI_URL);
}

/** The photo alone. */
export async function loadHdriEnvironment(): Promise<Texture> {
  const texture = await loadPhoto();
  texture.mapping = EquirectangularReflectionMapping;
  return texture;
}

/**
 * The photo for the broad reflections, with the two code-built edge lights placed in front of it,
 * so the chamfers still get their bright line.
 */
export async function loadHybridEnvironment(renderer: WebGLRenderer, faceSize: number): Promise<Texture> {
  const photo = await loadPhoto();
  const studio = new Scene();
  const material = new MeshBasicMaterial({ map: photo, side: BackSide });
  material.toneMapped = false;
  studio.add(new Mesh(new SphereGeometry(30, 48, 24), material));
  for (const panel of createPanels(EDGE_PANELS)) studio.add(panel);
  const target = bakeEnvironment(renderer, studio, faceSize);
  photo.dispose();
  return target.texture;
}

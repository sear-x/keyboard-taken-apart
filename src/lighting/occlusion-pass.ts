import { Color, HalfFloatType, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';

/**
 * Screen-space darkening (GTAO) on top of the baked darkening, for the comparison in
 * DECISIONS.md D-023. Reached only through `?ao`; imported on demand.
 *
 * The pass needs an opaque picture to work on, so the page colour is painted behind the board
 * instead of letting the page show through the canvas.
 */
export interface OcclusionDraw {
  render(): void;
  setSize(width: number, height: number, pixelRatio: number): void;
}

export async function createOcclusionDraw(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
): Promise<OcclusionDraw> {
  const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/GTAOPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
  ]);

  scene.background = new Color(getComputedStyle(document.documentElement).getPropertyValue('--page').trim());

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));

  const gtao = new GTAOPass(scene, camera, 1, 1);
  // Distances are millimetres: look about a third of a key around each point.
  gtao.updateGtaoMaterial({ radius: 6, distanceExponent: 1, thickness: 2, scale: 1, samples: 16 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 16 });
  composer.addPass(gtao);
  composer.addPass(new OutputPass());

  return {
    render: () => composer.render(),
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
  };
}

import type { ShaderBuild } from '../app/shader-build';
import {
  Group,
  Mesh,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { FILL_ALONG_GLSL, FILL_SHADOW_GLSL, FILL_UNIFORM } from '../opening/fill';

/**
 * The shadow under the board (DECISIONS.md D-024). The board is drawn from below into a texture,
 * darker the closer a surface is to the desk, and that picture is blurred twice: a tight version
 * for the dark line of contact and a wide one for the soft fall-off. It follows the board's real
 * outline, and is redrawn only when asked.
 */
export interface ContactShadow {
  /** Add to the scene. Lies on y = 0. */
  object: Group;
  /** Start building the blur's shader in the background; resolves when it is ready. */
  prepare(shaders: ShaderBuild): Promise<void>;
  /** Redraw from the current state of `caster`. */
  update(renderer: WebGLRenderer, scene: Scene): void;
  dispose(): void;
}

const BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tMap;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    float sum = 0.0;
    sum += texture2D(tMap, vUv - uStep * 4.0).a * 0.051;
    sum += texture2D(tMap, vUv - uStep * 3.0).a * 0.0918;
    sum += texture2D(tMap, vUv - uStep * 2.0).a * 0.12245;
    sum += texture2D(tMap, vUv - uStep).a * 0.1531;
    sum += texture2D(tMap, vUv).a * 0.1633;
    sum += texture2D(tMap, vUv + uStep).a * 0.1531;
    sum += texture2D(tMap, vUv + uStep * 2.0).a * 0.12245;
    sum += texture2D(tMap, vUv + uStep * 3.0).a * 0.0918;
    sum += texture2D(tMap, vUv + uStep * 4.0).a * 0.051;
    gl_FragColor = vec4(0.0, 0.0, 0.0, sum);
  }
`;

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function createContactShadow(
  caster: Object3D,
  width: number,
  depth: number,
  textureSize: number,
  options: { reach: number; margin: number },
): ContactShadow {
  const planeW = width + options.margin * 2;
  const planeD = depth + options.margin * 2;
  const texH = Math.max(64, Math.round((textureSize * planeD) / planeW));

  // The wide blur is done at a quarter of the size: cheaper, and its samples stay close together
  // in pixels, which is what keeps a large blur from showing steps.
  const makeTarget = (divide: number) =>
    new WebGLRenderTarget(Math.round(textureSize / divide), Math.round(texH / divide), { depthBuffer: false });
  const depthTarget = new WebGLRenderTarget(textureSize, texH);
  const scratch = makeTarget(1);
  const tight = makeTarget(1);
  const smallScratch = makeTarget(4);
  const smallSwap = makeTarget(4);
  const wide = makeTarget(4);

  const object = new Group();
  object.name = 'contact shadow';

  // Looks straight up from just under the desk, so a surface resting on the desk is not clipped.
  const BELOW = 1;
  const camera = new OrthographicCamera(-planeW / 2, planeW / 2, planeD / 2, -planeD / 2, 0, options.reach + BELOW);
  camera.position.y = -BELOW;
  camera.rotation.x = Math.PI / 2;
  object.add(camera);

  const depthMaterial = new MeshDepthMaterial();
  depthMaterial.depthTest = true;
  depthMaterial.depthWrite = true;
  depthMaterial.onBeforeCompile = (shader) => {
    // Near the desk: opaque. At the top of the reach: nothing.
    shader.fragmentShader = shader.fragmentShader.replace(
      /gl_FragColor = vec4\([^;]*;/,
      'float kbNear = 1.0 - fragCoordZ; gl_FragColor = vec4(0.0, 0.0, 0.0, kbNear * kbNear);',
    );
  };

  const blurMaterial = new ShaderMaterial({
    uniforms: { tMap: { value: null }, uStep: { value: new Vector2() } },
    vertexShader: QUAD_VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blurMaterial);
  quad.frustumCulled = false;
  const quadScene = new Scene();
  quadScene.add(quad);
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const shadowMaterial = new ShaderMaterial({
    uniforms: { tTight: { value: tight.texture }, tWide: { value: wide.texture }, uKbFill: FILL_UNIFORM },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vKbFillU;
      uniform vec3 uKbFill;
      void main() {
        vUv = uv;
        vec3 kbWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vKbFillU = ${FILL_ALONG_GLSL('kbWorld')};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tTight;
      uniform sampler2D tWide;
      uniform vec3 uKbFill;
      varying vec2 vUv;
      varying float vKbFillU;
      void main() {
        // The picture was taken looking up, so front and back are swapped relative to this plane.
        vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
        // The soft part falls away from the main light, which is behind and to the left.
        // The light is strong enough to throw a real shadow (D-098), so this part is as dark as
        // one and lies well to the side: about what a 30 mm board casts under a light 30 degrees
        // off overhead.
        float soft = texture2D(tWide, uv - vec2(0.034, 0.034)).a;
        float a = max(min(texture2D(tTight, uv).a * 1.35, 1.0), smoothstep(0.0, 0.8, soft) * 0.8);
        // Fade to nothing before the edge of the plane, so its rectangle can never show.
        vec2 edge = smoothstep(0.0, 0.08, vUv) * smoothstep(0.0, 0.08, 1.0 - vUv);
        a *= edge.x * edge.y;
        // The shadow arrives just behind the board in the opening (opening/fill.ts).
        a *= ${FILL_SHADOW_GLSL};
        gl_FragColor = vec4(vec3(0.07, 0.065, 0.06) * a, a);
      }
    `,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
  const plane = new Mesh(new PlaneGeometry(planeW, planeD), shadowMaterial);
  plane.rotation.x = -Math.PI / 2;
  plane.renderOrder = -1;
  object.add(plane);

  const blur = (
    renderer: WebGLRenderer,
    from: WebGLRenderTarget,
    via: WebGLRenderTarget,
    to: WebGLRenderTarget,
    radiusMm: number,
  ) => {
    // Nine samples span four steps each side of the centre.
    blurMaterial.uniforms.tMap.value = from.texture;
    blurMaterial.uniforms.uStep.value.set(radiusMm / 4 / planeW, 0);
    renderer.setRenderTarget(via);
    renderer.render(quadScene, quadCamera);
    blurMaterial.uniforms.tMap.value = via.texture;
    blurMaterial.uniforms.uStep.value.set(0, radiusMm / 4 / planeD);
    renderer.setRenderTarget(to);
    renderer.render(quadScene, quadCamera);
  };

  return {
    object,
    prepare(shaders) {
      // The blur's shader depends on what it draws into, so one of its own targets is set while asking.
      return shaders.ask(quadScene, quadCamera, undefined, tight);
    },
    update(renderer, scene) {
      const previousOverride = scene.overrideMaterial;
      const previousBackground = scene.background;
      const previousTarget = renderer.getRenderTarget();
      const previousAlpha = renderer.getClearAlpha();

      plane.visible = false;
      scene.overrideMaterial = depthMaterial;
      scene.background = null;
      renderer.setClearAlpha(0);
      caster.updateWorldMatrix(true, true);
      object.updateWorldMatrix(true, true);

      renderer.setRenderTarget(depthTarget);
      renderer.clear();
      renderer.render(scene, camera);

      scene.overrideMaterial = previousOverride;
      scene.background = previousBackground;

      // Tight: one small blur. Wide: three passes at quarter size, which add up to a smooth fall-off.
      blur(renderer, depthTarget, scratch, tight, 2.6);
      blur(renderer, tight, smallScratch, wide, 8);
      blur(renderer, wide, smallScratch, smallSwap, 14);
      blur(renderer, smallSwap, smallScratch, wide, 14);

      renderer.setRenderTarget(previousTarget);
      renderer.setClearAlpha(previousAlpha);
      plane.visible = true;
    },
    dispose() {
      for (const target of [depthTarget, scratch, tight, smallScratch, smallSwap, wide]) target.dispose();
      depthMaterial.dispose();
      blurMaterial.dispose();
      shadowMaterial.dispose();
      plane.geometry.dispose();
      quad.geometry.dispose();
    },
  };
}

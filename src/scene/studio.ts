import {
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';

/**
 * One light box in the studio: a glowing rectangle. `power` above 1 is brighter than white paper,
 * which is what makes a highlight on metal read as a highlight.
 */
interface LightBox {
  width: number;
  height: number;
  position: [x: number, y: number, z: number];
  colour: number;
  power: number;
}

/**
 * The studio the board sits in, as a photographer would set it: a big soft box overhead, a long
 * thin strip behind (it draws the bright line along the case's back edge and the key tops), a
 * cool fill on one side and a small warm kicker on the other. The room itself is nearly black, so
 * the metal has dark to reflect between the lights.
 */
const BOXES: LightBox[] = [
  { width: 7, height: 4.5, position: [0, 6, 0.5], colour: 0xffffff, power: 5 },
  { width: 12, height: 0.7, position: [0, 2.6, -7], colour: 0xeaf1ff, power: 16 },
  { width: 4, height: 5, position: [-7, 2.5, 1], colour: 0xdfe8ff, power: 1.6 },
  { width: 1.4, height: 4, position: [7, 2.2, 2.5], colour: 0xffe2c4, power: 7 },
  { width: 9, height: 2.2, position: [0, 0.9, 7], colour: 0xffffff, power: 2.6 },
];

/** How bright the studio's floor is, where white paper under the lights would be 1. */
const FLOOR_BOUNCE = 1.4;

/**
 * Builds the studio and photographs it from the middle into a lighting environment. Made in code:
 * nothing is downloaded. The studio's own shapes are thrown away afterwards.
 */
export function createStudioEnvironment(renderer: WebGLRenderer): Texture {
  const studio = new Scene();

  const room = new Mesh(new BoxGeometry(20, 14, 20), new MeshBasicMaterial({ color: 0x15171b, side: BackSide }));
  room.position.y = 5;
  studio.add(room);

  // The lit floor of the studio. Without it everything below the horizon is black, and the case's
  // upright walls, which mirror the floor in front of them, go black with it.
  const bounce = new Mesh(new PlaneGeometry(20, 20), new MeshBasicMaterial({ color: new Color(0xffffff).multiplyScalar(FLOOR_BOUNCE) }));
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -1.2;
  studio.add(bounce);

  for (const box of BOXES) {
    const material = new MeshBasicMaterial({ side: DoubleSide });
    material.color = new Color(box.colour).multiplyScalar(box.power);
    const panel = new Mesh(new PlaneGeometry(box.width, box.height), material);
    panel.position.set(...box.position);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  }

  const generator = new PMREMGenerator(renderer);
  const environment = generator.fromScene(studio, 0.03, 0.1, 100).texture;
  generator.dispose();
  studio.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
  return environment;
}

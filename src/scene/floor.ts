import { CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

export interface Floor {
  group: Group;
  /** How dark the soft shadow right under the board is, 0..1. */
  setContact(amount: number): void;
}

/** How far the soft shadow spreads beyond the board's edge, in millimetres. */
const SPREAD = 46;

/** A dark rounded rectangle, blurred: what a board resting on a surface leaves under itself. */
function contactTexture(halfWidth: number, halfDepth: number, size: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  const fullWidth = (halfWidth + SPREAD) * 2;
  const fullDepth = (halfDepth + SPREAD) * 2;
  canvas.width = size;
  canvas.height = Math.round((size * fullDepth) / fullWidth);
  const scale = size / fullWidth;
  const ctx = canvas.getContext('2d')!;
  ctx.filter = `blur(${(SPREAD * 0.42 * scale).toFixed(1)}px)`;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.roundRect(SPREAD * scale, SPREAD * scale, halfWidth * 2 * scale, halfDepth * 2 * scale, 10 * scale);
  ctx.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * The surface the board rests on (y = 0): a dark matte sheet that takes the main light's shadow,
 * plus a soft shadow directly under the board so it sits on the floor and does not float.
 */
export function createFloor(halfWidth: number, halfDepth: number, contactSize: number): Floor {
  const group = new Group();
  group.name = 'floor';

  const sheet = new Mesh(new PlaneGeometry(9000, 9000), new MeshStandardMaterial({ color: 0x17181b, roughness: 0.82, metalness: 0 }));
  sheet.rotation.x = -Math.PI / 2;
  sheet.receiveShadow = true;
  group.add(sheet);

  const contactMaterial = new MeshBasicMaterial({
    map: contactTexture(halfWidth, halfDepth, contactSize),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const contact = new Mesh(new PlaneGeometry((halfWidth + SPREAD) * 2, (halfDepth + SPREAD) * 2), contactMaterial);
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.3;
  contact.renderOrder = 1;
  group.add(contact);

  return {
    group,
    setContact(amount) {
      contactMaterial.opacity = amount;
    },
  };
}

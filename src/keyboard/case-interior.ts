import { Group, Mesh, type BufferGeometry } from 'three';
import { block, createPartMetal, createPartPlastic, merge, PART_COLOURS, post } from './blocks';
import { CASE_FOAM, CAVITY, INTERIOR, PCB, PLATE } from './dimensions';
import { weightScrews } from './hardware';
import { PLUG } from './pcb';
import { CASE_HALF, wellHalfExtents } from './shape';

const BLOCK_COLOUR = 0xe2dccd;
const USB_BOARD_COLOUR = 0x0f1830;

/**
 * What is fixed inside the case, seen once everything has been lifted out (DECISIONS.md D-100):
 *
 *  - six soft mounting blocks, each on a ledge in a recess of the front or back wall, with a
 *    threaded brass insert for its screw. The plate rests on these and nothing else;
 *  - two posts standing up from the floor, where the plate and the case foam both have a hole;
 *  - the small USB-C board at the middle of the back, its socket reaching out through the back
 *    wall, and the cable that runs from it to the circuit board;
 *  - the three screws that hold the weight into the underside (hardware.ts).
 *
 * Two merged shapes, plastic and metal. None of it moves.
 */
export function createCaseInterior(caseColour: number): Group {
  const group = new Group();
  group.name = 'case interior';
  const plastic: BufferGeometry[] = [];
  const metal: BufferGeometry[] = [];

  const { hz } = wellHalfExtents();
  const floor = CAVITY.floor;
  const boardUnder = -(PLATE.toPcb + PCB.thickness);

  // Mounting blocks: the ledge is part of the case; the block on it reaches up to the plate.
  const { block: size } = INTERIOR;
  const place = (x: number, side: -1 | 1) => {
    const z = side * (hz + size.inWall - size.depth / 2);
    metal.push(block(size.width + 0.8, boardUnder - floor, size.depth, x, floor, z, caseColour));
    plastic.push(block(size.width, -PLATE.thickness - boardUnder, size.depth, x, boardUnder, z, BLOCK_COLOUR));
    const screw = side * (PLATE.halfDepth - PLATE.mountSlots.depth / 2);
    metal.push(post(1.15, 0.25, x, -PLATE.thickness, screw, PART_COLOURS.brass, 8));
  };
  for (const x of PLATE.mountSlots.back) place(x, -1);
  for (const x of PLATE.mountSlots.front) place(x, 1);

  // Posts, stopping just under the circuit board.
  const postTop = boardUnder - 0.3;
  for (const [x, z] of PLATE.posts) {
    metal.push(post(INTERIOR.postRadius, postTop - floor, x, floor, z, caseColour, 14));
    metal.push(post(1.3, 0.2, x, postTop, z, PART_COLOURS.brass, 8));
  }

  // The USB-C board, between the back wall and the back edge of the case foam.
  const { usbBoard, usbShell } = INTERIOR;
  const boardZ = -hz + usbBoard.gapToWall + usbBoard.depth / 2;
  const boardTop = floor + 0.6 + usbBoard.thickness;
  plastic.push(block(usbBoard.width, usbBoard.thickness, usbBoard.depth, 0, floor + 0.6, boardZ, USB_BOARD_COLOUR));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (usbBoard.width / 2 - 2);
      const z = boardZ + sz * (usbBoard.depth / 2 - 2);
      metal.push(post(1.1, 0.5, x, boardTop, z, PART_COLOURS.steel, 8));
    }
  }
  // The socket's steel shell starts on the board and runs back into its opening in the wall.
  metal.push(block(usbShell.width, usbShell.height, usbShell.depth, 0, boardTop, -hz - usbShell.depth / 2 + 1.6, PART_COLOURS.steel));
  // The opening as seen from behind the board.
  plastic.push(
    block(usbShell.width + 1.2, usbShell.height + 1, 0.4, 0, boardTop - 0.5, -CASE_HALF.depth + 0.12, 0x050506),
  );

  // The cable: from a plug on the USB board, along the floor, to under the circuit board's plug.
  const cableFrom = boardZ + usbBoard.depth / 2 - 2;
  plastic.push(block(6, 2.2, 3.4, PLUG.x, boardTop, cableFrom, PART_COLOURS.cream));
  const cableTo = CASE_FOAM.cable.bar[1] + 6;
  plastic.push(block(5, 0.25, cableTo - cableFrom, PLUG.x, floor + 0.02, (cableFrom + cableTo) / 2 + 1.7, 0x26272b));

  metal.push(...weightScrews());

  const plasticMesh = new Mesh(merge(plastic), createPartPlastic('case interior plastic', 0.7));
  plasticMesh.name = 'mounting blocks, USB board and cable';
  const metalMesh = new Mesh(merge(metal), createPartMetal('case interior metal', 0.5));
  metalMesh.name = 'ledges, posts, inserts and USB shell';
  group.add(plasticMesh, metalMesh);
  return group;
}

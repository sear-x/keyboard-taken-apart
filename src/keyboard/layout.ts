import { UNIT } from './dimensions';

/** Colour group of a keycap (DECISIONS.md D-011). */
export type KeyGroup = 'alpha' | 'mod' | 'accent';

export interface KeyDef {
  /** Physical key position as the browser reports it (`KeyboardEvent.code`). */
  code: string;
  /** What is printed on the cap. Two entries are stacked: shifted character above. */
  legend: string | [string, string];
  /** Left edge in key units from the left of the board. */
  x: number;
  /** Width in key units. */
  w: number;
  /** 0 is the number row at the back, 4 is the space-bar row at the front. */
  row: number;
  group: KeyGroup;
}

export interface PlacedKey extends KeyDef {
  index: number;
  /** Centre of the key on the plate, millimetres from the centre of the key field. +z is the front. */
  cx: number;
  cz: number;
}

/** The key field is 16 units wide and 5 rows deep. */
export const COLUMNS = 16;
export const ROWS = 5;
export const FIELD = { width: COLUMNS * UNIT, depth: ROWS * UNIT } as const;

type Entry = [code: string, legend: string | [string, string], w?: number, group?: KeyGroup];

const alpha = (letters: string): Entry[] => [...letters].map((c): Entry => [`Key${c}`, c]);

/**
 * 65%, ANSI, 67 keys: the reference board's layout (D-100). Each row adds up to 16 units; the
 * front row has a half-unit gap, filled by the case, between the modifiers and the arrows.
 */
const GAP = 'gap';
const ROW_ENTRIES: Entry[][] = [
  [
    ['Escape', 'Esc', 1, 'accent'],
    ['Digit1', ['!', '1']], ['Digit2', ['@', '2']], ['Digit3', ['#', '3']], ['Digit4', ['$', '4']],
    ['Digit5', ['%', '5']], ['Digit6', ['^', '6']], ['Digit7', ['&', '7']], ['Digit8', ['*', '8']],
    ['Digit9', ['(', '9']], ['Digit0', [')', '0']], ['Minus', ['_', '-']], ['Equal', ['+', '=']],
    ['Backspace', 'Backspace', 2, 'mod'],
    ['Delete', 'Del', 1, 'mod'],
  ],
  [
    ['Tab', 'Tab', 1.5, 'mod'],
    ...alpha('QWERTYUIOP'),
    ['BracketLeft', ['{', '[']], ['BracketRight', ['}', ']']],
    ['Backslash', ['|', '\\'], 1.5],
    ['PageUp', 'PgUp', 1, 'mod'],
  ],
  [
    ['CapsLock', 'Caps Lock', 1.75, 'mod'],
    ...alpha('ASDFGHJKL'),
    ['Semicolon', [':', ';']], ['Quote', ['"', "'"]],
    ['Enter', 'Enter', 2.25, 'mod'],
    ['PageDown', 'PgDn', 1, 'mod'],
  ],
  [
    ['ShiftLeft', 'Shift', 2.25, 'mod'],
    ...alpha('ZXCVBNM'),
    ['Comma', ['<', ',']], ['Period', ['>', '.']], ['Slash', ['?', '/']],
    ['ShiftRight', 'Shift', 1.75, 'mod'],
    ['ArrowUp', '↑', 1, 'mod'],
    ['End', 'End', 1, 'mod'],
  ],
  [
    ['ControlLeft', 'Ctrl', 1.25, 'mod'],
    ['MetaLeft', 'Win', 1.25, 'mod'],
    ['AltLeft', 'Alt', 1.25, 'mod'],
    ['Space', '', 6.25],
    ['AltRight', 'Alt', 1.25, 'mod'],
    ['Fn', 'Fn', 1.25, 'mod'],
    [GAP, '', 0.5],
    ['ArrowLeft', '←', 1, 'mod'],
    ['ArrowDown', '↓', 1, 'mod'],
    ['ArrowRight', '→', 1, 'mod'],
  ],
];

function place(): PlacedKey[] {
  const keys: PlacedKey[] = [];
  ROW_ENTRIES.forEach((entries, row) => {
    let x = 0;
    for (const [code, legend, w = 1, group = 'alpha'] of entries) {
      if (code === GAP) {
        x += w;
        continue;
      }
      keys.push({
        index: keys.length,
        code,
        legend,
        x,
        w,
        row,
        group,
        cx: (x + w / 2 - COLUMNS / 2) * UNIT,
        cz: (row + 0.5 - ROWS / 2) * UNIT,
      });
      x += w;
    }
  });
  return keys;
}

export const KEYS: readonly PlacedKey[] = place();

const BY_CODE = new Map(KEYS.map((key) => [key.code, key.index]));

/**
 * Real keyboards have keys this board lacks, and name some differently. These land on the nearest
 * key that does the same job, so a visitor's press is never silently ignored when a match exists.
 */
const ALIASES: Record<string, string> = {
  MetaRight: 'MetaLeft',
  ContextMenu: 'Fn',
  // This board has no right Ctrl; the left one answers for both.
  ControlRight: 'ControlLeft',
  Backquote: 'Escape',
  NumpadEnter: 'Enter',
  // The extra key beside the left Shift on UK and German boards: this board has a long Shift there.
  IntlBackslash: 'ShiftLeft',
  // Home, Insert and the rest have no key on a 65% board, so nothing moves for them.
};

/** Index into KEYS for a `KeyboardEvent.code`, or -1 if this board has no such key. */
export function keyIndexForCode(code: string): number {
  return BY_CODE.get(code) ?? BY_CODE.get(ALIASES[code] ?? '') ?? -1;
}

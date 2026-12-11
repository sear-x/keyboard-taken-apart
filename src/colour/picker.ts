import { COLOURWAYS, COLOURWAY_NAMES, type Colourway } from '../keyboard/colourways';

/**
 * The colour choices on the first screen (owner's round after M4, item 2; DECISIONS.md D-121).
 *
 * A native group of radio buttons, so the browser supplies everything a control needs: Tab
 * reaches the group, the arrow keys move through it, and a screen reader reads "Keyboard
 * colours, Cream and navy, radio button, 1 of 4". A line of status text then says, in words, what
 * the board now looks like. Part of the first script: no three.js here.
 */
export interface Picker {
  /** Show 
ame as the one chosen (it was chosen somewhere else on the page). */
  show(name: Colourway): void;
  dispose(): void;
}

const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

/**
 * Fill `host` with the choices. `onChoose` is called with the colourway and the middle of its
 * swatch on screen, in CSS pixels: the change on the board spreads from there.
 */
export function createPicker(host: HTMLElement, initial: Colourway, radioName: string, onChoose: (name: Colourway, x: number, y: number) => void): Picker {
  const group = document.createElement('fieldset');
  group.className = 'colours';
  const title = document.createElement('legend');
  title.className = 'colours-title';
  title.textContent = 'Keyboard colours';
  const list = document.createElement('div');
  list.className = 'colours-list';
  const name = document.createElement('p');
  name.className = 'colours-name';
  name.setAttribute('aria-hidden', 'true');
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.setAttribute('role', 'status');

  for (const key of COLOURWAY_NAMES) {
    const way = COLOURWAYS[key];
    const choice = document.createElement('label');
    choice.className = 'colours-choice';
    choice.title = way.label;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = radioName;
    input.value = key;
    input.checked = key === initial;
    input.setAttribute('aria-label', way.label);
    const chip = document.createElement('span');
    chip.className = 'colours-chip';
    chip.style.setProperty('--case', hex(way.case));
    chip.style.setProperty('--alpha', hex(way.alpha));
    chip.style.setProperty('--mod', hex(way.mod));
    chip.style.setProperty('--accent-key', hex(way.accent));
    chip.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    choice.append(input, chip);
    list.append(choice);
  }
  name.textContent = COLOURWAYS[initial].label;
  group.append(title, list, name, status);

  const onChange = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    if (!input.checked) return;
    const key = input.value as Colourway;
    const box = input.getBoundingClientRect();
    name.textContent = COLOURWAYS[key].label;
    status.textContent = `${COLOURWAYS[key].label}. ${COLOURWAYS[key].says}`;
    onChoose(key, box.left + box.width / 2, box.top + box.height / 2);
  };
  group.addEventListener('change', onChange);

  host.replaceWith(group);
  return {
    show(key) {
      for (const input of list.querySelectorAll<HTMLInputElement>('input')) input.checked = input.value === key;
      name.textContent = COLOURWAYS[key].label;
    },
    dispose() {
      group.removeEventListener('change', onChange);
    },
  };
}

// Arena key layouts, shared by every arena game. Mirrors A11y-blaster's layouts so players
// who learned one game already know the rest. Escape and Tab are never rebound.
export const ACTIONS = [
  { id: 'turnLeft', label: 'Turn left' },
  { id: 'turnRight', label: 'Turn right' },
  { id: 'nextTarget', label: 'Aim at the next target' },
  { id: 'prevTarget', label: 'Aim at the previous target' },
  { id: 'fire', label: 'Blast' },
  { id: 'scan', label: 'Scan: say what is around you' },
  { id: 'repeat', label: 'Repeat the last announcement' }
];

export const LAYOUTS = {
  standard: {
    label: 'Standard (arrows or WASD)',
    keys: {
      turnLeft: ['ArrowLeft', 'KeyA'], turnRight: ['ArrowRight', 'KeyD'],
      nextTarget: ['KeyT'], prevTarget: ['KeyR'],
      fire: ['Space', 'Enter', 'KeyF'], scan: ['KeyQ'], repeat: ['KeyE']
    }
  },
  leftHand: {
    label: 'Left hand only',
    keys: {
      turnLeft: ['KeyA'], turnRight: ['KeyD'], nextTarget: ['KeyW'], prevTarget: ['KeyS'],
      fire: ['Space'], scan: ['KeyQ'], repeat: ['KeyE']
    }
  },
  rightHand: {
    label: 'Right hand only',
    keys: {
      turnLeft: ['ArrowLeft', 'KeyJ'], turnRight: ['ArrowRight', 'KeyL'], nextTarget: ['ArrowUp', 'KeyI'],
      prevTarget: ['ArrowDown', 'KeyK'], fire: ['Enter', 'Numpad0'], scan: ['KeyU'], repeat: ['KeyO']
    }
  },
  twoSwitch: {
    label: 'Two switches (Space moves to the next target, Enter blasts)',
    keys: { nextTarget: ['Space'], fire: ['Enter'], turnLeft: [], turnRight: [], prevTarget: [], scan: [], repeat: [] }
  }
};

const RESERVED = new Set(['Escape', 'Tab']);

export function buildKeyIndex(layoutId = 'standard', overrides = {}) {
  const base = (LAYOUTS[layoutId] || LAYOUTS.standard).keys;
  const index = new Map();
  for (const { id } of ACTIONS) {
    const codes = overrides[id] || base[id] || [];
    for (const code of codes) {
      if (!RESERVED.has(code)) index.set(code, id);
    }
  }
  return index;
}

// Rebinding moves a key off any action that had it, and says which one so the game can tell the player
export function rebind(overrides, layoutId, actionId, code) {
  if (RESERVED.has(code)) return { overrides, moved: null, refused: true };
  const base = (LAYOUTS[layoutId] || LAYOUTS.standard).keys;
  const next = {};
  let moved = null;
  for (const { id } of ACTIONS) {
    const list = [...(overrides[id] || base[id] || [])];
    if (id !== actionId && list.includes(code)) {
      moved = id;
      next[id] = list.filter((c) => c !== code);
    } else next[id] = list;
  }
  next[actionId] = [code, ...next[actionId].filter((c) => c !== code)].slice(0, 2);
  return { overrides: next, moved, refused: false };
}

export function keyLabel(code) {
  if (!code) return 'none';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', Space: 'Space' }[code] || code;
}

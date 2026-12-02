import './rolling-number.css';

const rendered = new WeakMap();
const isDigit = (character) => character >= '0' && character <= '9';

function tokensFor(value) {
  const tokens = [];
  let group = 0;
  let textIndex = 0;

  for (const part of value.match(/\d+(?:[,:.\u00a0\u202f]\d+)*|[^\d]+/g) ?? []) {
    if (!isDigit(part[0])) {
      tokens.push({ key: `text-${textIndex}`, glyph: part, digit: false });
      textIndex += 1;
      continue;
    }

    let place = part.replace(/[^\d]/g, '').length;
    for (const glyph of part) {
      if (isDigit(glyph)) {
        place -= 1;
        tokens.push({ key: `digit-${group}-${place}`, glyph, digit: true });
      } else {
        tokens.push({ key: `separator-${group}-${place}-${glyph}`, glyph, digit: false });
      }
    }
    group += 1;
  }

  return tokens;
}

function animateDigit(cell, nextGlyph, previousGlyph) {
  const document = cell.ownerDocument;
  const frames = document.createElement('span');
  frames.className = 'rolling-number__frames';
  frames.dataset.glyph = nextGlyph;

  if (previousGlyph !== undefined) {
    const previous = document.createElement('span');
    previous.className = 'rolling-number__previous';
    previous.dataset.glyph = previousGlyph;
    frames.append(previous);
  }

  delete cell.dataset.glyph;
  cell.replaceChildren(frames);
}

function mount(element) {
  const document = element.ownerDocument;
  const layout = document.createElement('span');
  layout.className = 'rolling-number__layout';
  const source = document.createElement('span');
  source.className = 'rolling-number__source';
  const glyphs = document.createElement('span');
  glyphs.className = 'rolling-number__glyphs';
  glyphs.setAttribute('aria-hidden', 'true');

  layout.append(source, glyphs);
  element.classList.add('rolling-number');
  element.replaceChildren(layout);
  return { source, glyphs, cells: new Map() };
}

/** Update formatted text, scrolling only digits that have changed. */
export function setRollingNumber(element, value) {
  const text = String(value ?? '');
  const previous = rendered.get(element);
  if (previous?.text === text) return;

  const { source, glyphs, cells: previousCells } = previous ?? mount(element);
  source.textContent = text;
  const document = element.ownerDocument;
  const cells = new Map();
  for (const { key, glyph, digit } of tokensFor(text)) {
    const existing = previousCells.get(key);
    if (existing) {
      if (existing.glyph !== glyph) {
        if (digit) animateDigit(existing.node, glyph, existing.glyph);
        else existing.node.dataset.glyph = glyph;
        existing.glyph = glyph;
      }
      cells.set(key, existing);
      continue;
    }

    const node = document.createElement('span');
    if (digit) node.className = 'rolling-number__digit';
    if (digit && previous) animateDigit(node, glyph);
    else node.dataset.glyph = glyph;
    cells.set(key, { node, glyph });
  }

  for (const [key, { node }] of previousCells) {
    if (!cells.has(key)) node.remove();
  }

  let cursor = glyphs.firstChild;
  for (const { node } of cells.values()) {
    if (node !== cursor) glyphs.insertBefore(node, cursor);
    cursor = node.nextSibling;
  }

  rendered.set(element, { text, cells, source, glyphs });
}

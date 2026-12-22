// Small building blocks for the side panels.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false));
  return el;
}
let n = 0;
const wrap = (label, control, hint) => { const id = 'c' + ++n; control.id = id; return h('div', { class: 'ctl' }, h('label', { for: id }, label), control, hint && h('small', {}, hint)); };

export const seg = (label, options, value, on) => h('div', { class: 'ctl', role: 'group', 'aria-label': label }, h('span', { class: 'lab' }, label),
  h('div', { class: 'seg' }, options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': String(v === value), 'data-k': `${label}:${v}`, onclick: () => on(v) }, text))));
export const toggle = (label, value, on, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: value, 'data-k': label, onchange: e => on(e.target.checked) }), h('span', {}, label, hint && h('small', {}, hint)));
export const input = (label, value, on, { hint, type = 'text', placeholder, ...more } = {}) => wrap(label, h('input', { type, value, placeholder, 'data-k': label, ...more, oninput: e => on(e.target.value) }), hint);
export const area = (label, value, on, { hint, ...more } = {}) => wrap(label, h('textarea', { value, 'data-k': label, ...more, oninput: e => on(e.target.value) }), hint);
/** `show` turns the number into the text printed beside the slider. */
export const range = (label, value, min, max, step, on, show = String) => {
  const out = h('output', {}, show(+value));
  const el = wrap(label, h('input', { type: 'range', min, max, step, value, 'data-k': label, oninput: e => { out.textContent = show(+e.target.value); on(+e.target.value); } }));
  el.firstElementChild.append(out);
  return el;
};
export const select = (label, options, value, on, hint) => {
  const s = h('select', { 'data-k': label, onchange: e => on(e.target.value) }, options.map(([v, t]) => h('option', { value: v }, t)));
  s.value = value;
  return wrap(label, s, hint);
};
export const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, 'data-k': text, onclick }, text);
export const group = (title, ...kids) => h('section', { class: 'group' }, h('h3', {}, title), kids);

/** Click the picture to say which part must stay visible when it is cropped. */
export function focusPicker(src, focus, on) {
  const dot = h('i', { style: `left:${focus[0]}%;top:${focus[1]}%` });
  return h('div', { class: 'ctl' }, h('span', { class: 'lab' }, 'Keep in view'), h('button', {
    type: 'button', class: 'focus', 'aria-label': 'Click the most important part of the photo', 'data-k': 'focus',
    onclick: e => {
      if (!e.clientX) return;
      const r = e.currentTarget.getBoundingClientRect();
      on([Math.round((e.clientX - r.left) / r.width * 100), Math.round((e.clientY - r.top) / r.height * 100)]);
    },
    onkeydown: e => {
      const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      on(focus.map((v, i) => Math.max(0, Math.min(100, v + d[i]))));
    },
  }, h('img', { src, alt: '' }), dot), h('small', {}, 'Click the part that matters most. It stays visible when the photo is cropped.'));
}

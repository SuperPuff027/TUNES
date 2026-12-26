export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Baut die Liste nur neu auf, wenn sie sich ändert; sonst schlösse sich ein offenes Auswahlfeld. */
export function options(el: HTMLSelectElement, list: { value: string; text: string; group?: string }[], value: string): void {
  let group = '';
  const html = list.map((o) => {
    const head = o.group && o.group !== group ? `${group ? '</optgroup>' : ''}<optgroup label="${esc(o.group)}">` : '';
    group = o.group ?? '';
    return `${head}<option value="${esc(o.value)}">${esc(o.text)}</option>`;
  }).join('') + (group ? '</optgroup>' : '');
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  el.value = value;
}

import { describe, expect, it } from 'vitest';
import {
  baseStyleProp,
  setBaseStyleProp,
  setHidden,
  setStyleProp,
  styleWriter,
} from '../src/compile/binds/bindBoundAttributes';

const make = (style?: string) => {
  const el = document.createElement('div');
  if (style !== undefined) el.setAttribute('style', style);
  return el;
};
const display = (el: HTMLElement) => [
  el.style.getPropertyValue('display'),
  el.style.getPropertyPriority('display'),
];

describe('setHidden', () => {
  it('gives the authored display back, with its priority', () => {
    const el = make('color: red; display: grid !important');
    for (let cycle = 0; cycle < 2; cycle++) {
      setHidden(el, true);
      setHidden(el, true);
      expect(display(el)).toEqual(['none', '']);
      setHidden(el, false);
      expect(display(el)).toEqual(['grid', 'important']);
      expect(el.style.color).toBe('red');
    }
  });

  it('leaves no style attribute behind', () => {
    const el = make();
    setHidden(el, false);
    setHidden(el, true);
    setHidden(el, false);
    expect(el.hasAttribute('style')).toBe(false);
  });

  it('shows the value a binding wrote while hidden', () => {
    const el = make('display: block');
    setStyleProp(el, 'display', 'grid');
    setHidden(el, true);
    setStyleProp(el, 'color', 'red');
    setStyleProp(el, 'display', 'flex', 'important');
    expect(display(el)).toEqual(['none', '']);
    setHidden(el, false);
    expect(display(el)).toEqual(['flex', 'important']);
    expect(el.style.color).toBe('red');
  });

  it('shows no display once a binding removed it while hidden', () => {
    const el = make();
    setStyleProp(el, 'display', 'grid');
    setHidden(el, true);
    setStyleProp(el, 'display', null);
    expect(display(el)).toEqual(['none', '']);
    setHidden(el, false);
    expect(display(el)).toEqual(['', '']);
  });

  it('stays on top of a whole-style binding, also one bound while hidden', () => {
    for (const late of [false, true]) {
      const el = make('display: grid');
      let write = late ? null : styleWriter(el);
      setHidden(el, true);
      write ??= styleWriter(el);
      write('color: red');
      expect(display(el)).toEqual(['none', '']);
      setHidden(el, false);
      expect(display(el)).toEqual(['grid', '']);
      setHidden(el, true);
      write('display: flex');
      expect(display(el)).toEqual(['none', '']);
      setHidden(el, false);
      expect(display(el)).toEqual(['flex', '']);
    }
  });

  it('stays hidden until everything that hides it has released it', () => {
    const el = make('display: grid');
    setHidden(el, true, 'defer');
    setHidden(el, false, 'boundary');
    expect(display(el)).toEqual(['none', '']);
    setHidden(el, true, 'boundary');
    setHidden(el, false, 'defer');
    expect(display(el)).toEqual(['none', '']);
    setHidden(el, false, 'boundary');
    expect(display(el)).toEqual(['grid', '']);
  });

  it('keeps the authored display readable and writable while hidden', () => {
    const el = make('display: grid !important');
    setHidden(el, true);
    expect(baseStyleProp(el, 'display')).toEqual(['grid', 'important']);
    setBaseStyleProp(el, 'display', 'flex');
    expect(display(el)).toEqual(['none', '']);
    setHidden(el, false);
    expect(display(el)).toEqual(['flex', '']);
    setHidden(el, true);
    setBaseStyleProp(el, 'display', null);
    expect(display(el)).toEqual(['none', '']);
    setHidden(el, false);
    expect(display(el)).toEqual(['', '']);
  });

  it('keeps a style written directly while hidden', () => {
    const el = make('display: grid');
    setHidden(el, true);
    el.style.setProperty('width', '10px');
    setHidden(el, false);
    expect(el.style.width).toBe('10px');
    expect(display(el)).toEqual(['grid', '']);
  });
});

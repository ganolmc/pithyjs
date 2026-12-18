import { afterEach, describe, expect, it } from 'vitest';
import { signal, type Signal } from '@pithyjs/signals';
import { html, renderChildren } from '@pithyjs/core';
// A binding named `__applyBindings` turns AOT off for this file, so the
// fixtures below render through the runtime compiler, as an `aot: false` app.
import { __applyBindings } from '../../core/src/runtime/applyBindings';
import { collectUnhandledSSRRenderCrashes } from '../../core/src/compile/ssrCrashes';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import { createParity, mount } from './helpers/aotParity';

void __applyBindings;

const Boom = () => {
  throw new Error('boom');
};
function Card() {
  return html('<aside><slot></slot></aside>', {});
}
function Forward() {
  return renderChildren();
}
function LoopOwned() {
  return html(
    '<article><div @for="y of rows()"><slot></slot></div></article>',
    {
      rows: () => [1, 2],
    }
  );
}
function Guard() {
  return html('<div @error="guarded"><slot></slot><p @fallback>G</p></div>', {
    guarded: signal<Error | null>(null),
  });
}
function Shf() {
  return html(
    '<div @error="shf"><i>sok</i><div @fallback><slot></slot></div></div>',
    { shf: signal<Error | null>(null) }
  );
}

function IfSlot() {
  return html(
    '<article><section @if="yes()"><slot></slot></section></article>',
    { yes: () => true }
  );
}
function G2() {
  return html('<div @error="g"><slot></slot><p @fallback>G</p></div>', {
    g: signal<Error | null>(null),
  });
}

function J1() {
  return html(
    '<section><ErrorBoundary onError="h2"><Shf><IfSlot><Boom></Boom></IfSlot></Shf><div slot="fallback">EF2</div></ErrorBoundary></section>',
    {
      h2: () => {},
      ErrorBoundary,
      Shf,
      IfSlot,
      Boom,
      __importedIdentifiers: new Set([
        'ErrorBoundary',
        'Shf',
        'IfSlot',
        'Boom',
      ]),
    }
  );
}

const parity = createParity({
  J1,
  IfSlot,
  G2,
  Boom,
  Card,
  Forward,
  LoopOwned,
  Guard,
  Shf,
  ErrorBoundary,
});
const paths = [
  ['dev', parity.renderDev],
  ['build', parity.renderAot],
  ['jit', parity.renderJit],
] as const;
const sig = <T>(v: T) => signal<unknown>(v) as Signal<unknown>;
const message = (s: Signal<unknown>) => (s() as Error | null)?.message;

describe('error boundaries with components the runtime compiler renders', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths)
    for (const ssr of [false, true]) {
      const mode = ssr ? ' (static)' : '';
      const start = () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      };
      const recorded = () =>
        collectUnhandledSSRRenderCrashes().map(c => c.tag.toLowerCase());

      it(`${path}${mode}: a fallback crash in a slot rendered twice goes to the outer boundary`, () => {
        start();
        const scope = { outer: sig(null), inner: sig(null), xs: sig([1]) };
        const host = mount(
          render(
            '<div @error="outer"><LoopOwned><div @error="inner"><i>Healthy</i><Card @fallback><div @for="x of xs()"><Boom></Boom></div></Card></div></LoopOwned><p @fallback>Outer error</p></div>',
            scope
          )
        );

        expect(message(scope.outer)).toBe('boom');
        expect(scope.inner()).toBeNull();
        expect(host.textContent).toContain('Outer error');
        if (ssr) expect(recorded()).toEqual([]);
      });

      it(`${path}${mode}: a crash in a nested fallback inside a hidden fallback passes both boundaries`, () => {
        start();
        const scope = { err: sig(null), n: sig(null) };
        mount(
          render(
            '<div @error="err"><i>ok</i><div @fallback><Card><div @error="n"><i>nok</i><div @fallback><Forward><Boom></Boom></Forward></div></div></Card></div></div>',
            scope
          )
        );

        expect(scope.err()).toBeNull();
        expect(scope.n()).toBeNull();
        if (ssr) expect(recorded()).toEqual(['boom']);
      });

      it(`${path}${mode}: an <ErrorBoundary> in a slot takes a fallback crash from a branch inside it`, () => {
        start();
        let taken: unknown = null;
        const scope = {
          n: sig(null),
          yes: () => true,
          ebh: (e: unknown) => (taken = e),
        };
        mount(
          render(
            '<Guard><ErrorBoundary onError="ebh"><section @if="yes()"><div @error="n"><i>ok</i><div @fallback><Card><Boom></Boom></Card></div></div></section><div slot="fallback">EF</div></ErrorBoundary></Guard>',
            scope as never
          )
        );

        expect((taken as Error | null)?.message).toBe('boom');
        if (ssr) expect(recorded()).toEqual([]);
      });

      it(`${path}${mode}: a crash an <ErrorBoundary> passes out goes to the boundary in slot content (BUG-219)`, () => {
        start();
        const scope = { b: sig(null), n: sig(null), ebh: () => {} };
        mount(
          render(
            '<Shf><div @error="b"><Card><div @error="n"><ErrorBoundary onError="ebh"><i>ebok</i><div slot="fallback"><Boom></Boom></div></ErrorBoundary><p @fallback>N</p></div></Card><p @fallback>B</p></div></Shf>',
            scope as never
          )
        );

        expect(message(scope.n)).toBe('boom');
        expect(scope.b()).toBeNull();
        if (ssr) expect(recorded()).toEqual([]);
      });

      for (const [kind, template] of [
        [
          'two component @fallbacks',
          '<div @error="top"><Forward><div @error="b1"><i>ok1</i><Card @fallback><div @error="b2"><i>ok2</i><Card @fallback><Boom></Boom></Card></div></Card></div></Forward><p @fallback>T</p></div>',
        ],
        [
          'a fallback holding an <ErrorBoundary> fallback slot',
          '<div @error="top"><Forward><div @error="b1"><i>ok1</i><div @fallback><ErrorBoundary onError="h2"><i>ebok</i><div slot="fallback"><Card><Boom></Boom></Card></div></ErrorBoundary></div></div></Forward><p @fallback>T</p></div>',
        ],
      ] as const)
        it(`${path}${mode}: a crash in ${kind} in renderChildren content goes past both boundaries`, () => {
          start();
          const scope = {
            top: sig(null),
            b1: sig(null),
            b2: sig(null),
            h2: () => {},
          };
          mount(render(template, scope as never));

          expect(message(scope.top)).toBe('boom');
          expect(scope.b1()).toBeNull();
          if (ssr) expect(recorded()).toEqual([]);
        });

      it(`${path}${mode}: a crash in content inside a component boundary's fallback slot does not reach that boundary`, () => {
        start();
        const host = mount(
          render(
            '<Shf><section @if="yes()"><G2><Shf><IfSlot><Boom></Boom></IfSlot></Shf></G2></section></Shf>',
            { yes: () => true } as never
          )
        );

        expect(host.textContent).toContain('sok');
        expect(host.textContent).toContain('G');
        if (ssr) expect(recorded()).toEqual([]);
      });

      it(`${path}${mode}: a crash an <ErrorBoundary> takes in a component @fallback does not reach the outer boundary`, () => {
        start();
        const scope = { b0: sig(null) };
        mount(
          render(
            '<div @error="b0"><i>ok0</i><Card @fallback><J1></J1></Card></div>',
            scope
          )
        );

        expect(scope.b0()).toBeNull();
        if (ssr) expect(recorded()).toEqual([]);
      });
    }
});

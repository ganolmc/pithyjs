import { describe, it, expect, vi } from 'vitest';
import { transformWithEsbuild } from 'vite';
import { signal } from '@pithyjs/signals';
import { html, onDestroy } from '@pithyjs/core';
import { __applyBindings } from '../../core/src/runtime/applyBindings';
import { htmlTransformPlugin } from '../../vitePlugins/src/htmlTransform/htmlTransform';
import { parsePithyFile } from '../../compiler/src/parse/parsePithyFile';
import { compileToModule } from '../../compiler/src/transform/compileToModule';
import {
  loadModule,
  mount,
  normalize,
  unmount,
  type Rendered,
} from './helpers/aotParity';

type Component = (props?: Record<string, unknown>) => Rendered;
type TransformPlugin = {
  configResolved: (config: { command: string }) => void;
  transform: (
    code: string,
    id: string
  ) => Promise<{ code: string } | undefined>;
};

const BADGE = `<template>
  <span class="badge" [class.hot]="isHot()">{{ label }}: {{ value() }}<slot></slot></span>
</template>
<script lang="ts">
  import { onDestroy } from "@pithyjs/core";
  const { label = "?", value = () => 0, onGone = () => {} } = props;
  const isHot = () => value() > 5;
  onDestroy(() => onGone(label));
</script>
<style scoped>.badge { color: red; }</style>`;

const SHOWCASE = `<template>
  <section>
    <button @click="bump()">{{ count() }}</button>
    <p @if="count() > 1">many</p>
    <p @else-if="count() === 1">one</p>
    <p @else>none</p>
    <div @switch="mode()">
      <i @case="'a'">A</i>
      <i @default>other</i>
    </div>
    <ul>
      <li @for="(item, i) of items()">{{ i() }}={{ item() }}</li>
    </ul>
    <Badge label="'n'" value="count" onGone="gone"><b>!</b></Badge>
  </section>
</template>
<script lang="ts">
  import { signal } from "@pithyjs/signals";
  import Badge from "./badge.pithy";
  const count = signal(0);
  const mode = signal("a");
  const items = signal(["x", "y"]);
  const bump = () => count.set(count() + 1);
  const { gone = () => {}, expose = () => {} } = props;
  expose({ count, mode, items });
</script>`;

const SCOPED_LIST = `<template>
  <ul>
    <li @for="item of items()"><span>{{ item() }}</span></li>
  </ul>
</template>
<script lang="ts">
  import { signal } from "@pithyjs/signals";
  const items = signal(["x", "y"]);
  const { expose = () => {} } = props;
  expose(items);
</script>
<style scoped>li { color: red; }</style>`;

const VALUES = `<template>
  <section>
    <p>{{ t }}</p>
    <p>hi {{ t }}</p>
    <p>{{ s() }}</p>
    <p @if="true">{{ t }}</p>
    <p @for="r of [t]">{{ r() }}</p>
  </section>
</template>
<script lang="ts">
  import { signal } from "@pithyjs/signals";
  const { t = "", probe = () => "" } = props;
  const s = signal(t);
</script>`;

async function compile(source: string, file: string, aot: boolean) {
  const module = compileToModule(parsePithyFile(source), {
    filename: file,
    scopeId: `pithy-${file.split('.')[0]}`,
  });
  if (!aot)
    return (
      await transformWithEsbuild(module, `/sfc/${file}`, { loader: 'ts' })
    ).code;
  // pithyPlugin() hands the build's template pass TypeScript.
  const plugin = htmlTransformPlugin({
    aot: true,
    strictAot: true,
  }) as unknown as TransformPlugin;
  plugin.configResolved({ command: 'build' });
  const out = await plugin.transform(module, `/sfc/${file}`);
  if (!out) throw new Error(`${file} was not transformed`);
  return out.code;
}

const load = (code: string, deps: Record<string, unknown>) =>
  loadModule<Component>(code, deps);

async function build(
  aot: boolean
): Promise<{ Showcase: Component; code: string }> {
  const base = { html, onDestroy, signal, __applyBindings };
  const Badge = load(await compile(BADGE, 'badge.pithy', aot), base);
  const code = await compile(SHOWCASE, 'showcase.pithy', aot);
  return { Showcase: load(code, { ...base, Badge }), code };
}

async function run(aot: boolean) {
  const { Showcase, code } = await build(aot);
  const gone: string[] = [];
  let state: Record<string, (value?: unknown) => unknown> = {};
  const rendered = Showcase({
    gone: (label: string) => gone.push(label),
    expose: (s: typeof state) => (state = s),
  });
  const host = mount(rendered);
  const keep = /^pithy-(badge|showcase)$/;

  const snapshots = [normalize(host, keep)];
  const bump = () => host.querySelector('button')!.click();
  bump();
  await Promise.resolve();
  snapshots.push(normalize(host, keep));
  for (let i = 0; i < 5; i += 1) bump();
  (state.mode as unknown as { set: (v: string) => void }).set('b');
  (state.items as unknown as { set: (v: string[]) => void }).set(['z']);
  await Promise.resolve();
  snapshots.push(normalize(host, keep));

  unmount(host);
  return { code, snapshots, gone };
}

describe('.pithy single-file components — dev (JIT) vs build (AOT)', () => {
  it('compiles every template in the build, leaving no runtime html() call', async () => {
    const { code } = await build(true);

    expect(code).not.toMatch(/\bhtml\(/);
    expect(code).toMatch(/tag:\s*["']Badge["']/);
  });

  it('renders, updates and destroys the same way on both paths', async () => {
    const jit = await run(false);
    const aot = await run(true);

    expect(jit.snapshots[0]).toContain('<p>none</p>');
    expect(jit.snapshots[0]).toContain('class="badge">n: 0<b');
    expect(jit.snapshots[1]).toContain('<p>one</p>');
    expect(jit.snapshots[2]).toContain('<p>many</p>');
    expect(jit.snapshots[2]).toMatch(/class="badge hot">n: 6<b/);
    expect(aot.snapshots).toEqual(jit.snapshots);
    expect(jit.gone).toEqual(['n']);
    expect(aot.gone).toEqual(jit.gone);
  });

  it('keeps a value containing {{ }} as text on both paths', async () => {
    for (const aot of [false, true]) {
      const probe = vi.fn(() => 'RAN');
      const Values = load(await compile(VALUES, 'values.pithy', aot), {
        html,
        onDestroy,
        signal,
        __applyBindings,
      });
      const host = mount(Values({ t: '{{ probe() }}', probe }));

      expect(host.textContent, aot ? 'AOT' : 'JIT').not.toContain('RAN');
      expect(host.querySelectorAll('p').length).toBe(5);
      expect(probe, aot ? 'AOT' : 'JIT').not.toHaveBeenCalled();
    }
  });

  it('keeps the scoped-style attribute on @for items on both paths', async () => {
    for (const aot of [false, true]) {
      let items: { set: (v: string[]) => void } | undefined;
      const List = load(await compile(SCOPED_LIST, 'list.pithy', aot), {
        html,
        onDestroy,
        signal,
        __applyBindings,
      });
      const host = mount(List({ expose: (s: typeof items) => (items = s) }));
      items!.set(['x', 'y', 'z']);
      await Promise.resolve();

      const scoped = [...host.querySelectorAll('li, span')].map(el =>
        el.hasAttribute('data-scope-pithy-list')
      );
      expect(scoped, aot ? 'AOT' : 'JIT').toEqual(Array(6).fill(true));
    }
  });
});

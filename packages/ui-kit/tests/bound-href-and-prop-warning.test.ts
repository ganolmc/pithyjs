import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Button } from '../src/atoms/actions/button/Button';
import { Heading } from '../src/atoms/content/heading/Heading';
import { NavLink } from '../src/structural/NavLink';
import {
  createParity,
  mount,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

function Card(props: Record<string, unknown> = {}) {
  const { title, body, tone } = props;
  const el = document.createElement('article');
  el.textContent = `${title} ${body} ${tone}`;
  return { el, destroy: () => {} };
}

const parity = createParity({ Button, Heading, NavLink });
function Labelled({ title, ...rest }: Record<string, unknown>) {
  const el = document.createElement('section');
  el.textContent = `${title} ${Object.keys(rest).join(',')}`;
  return { el, destroy: () => {} };
}

const seenLabels: unknown[] = [];
// eslint-disable-next-line no-new-func -- esbuild would rename the shadowing parameter
const Shadowed = new Function(
  'seen',
  `return function Shadowed(props) {
    seen.push(props.label);
    [{ Label: 1 }].map(function (props) { return props.Label; });
    return { el: document.createElement('i'), destroy() {} };
  }`
)(seenLabels);

const received: unknown[] = [];
const bodyReadSources = {
  StringMention: `function StringMention(props) {
    const example = "props.Label";
    seen.push(String(props["label"]));
    return { el: document.createElement('i'), destroy() {} };
  }`,
  CommentMention: `function CommentMention(props) {
    /* props.Label */
    seen.push(String(props["label"]));
    return { el: document.createElement('i'), destroy() {} };
  }`,
  NestedShadow: `function NestedShadow(props) {
    const pick = function (props) { return props.Label; };
    seen.push(String(props["label"]));
    return { el: document.createElement('i'), destroy() {} };
  }`,
  Minified: `function Minified(e){const n=["la","bel"].join("");return seen.push(String(e[n])+"/"+String(e.Label)),{el:document.createElement("i"),destroy(){}}}`,
};
const bodyReaders = Object.fromEntries(
  Object.entries(bodyReadSources).map(([name, source]) => [
    name,
    // eslint-disable-next-line no-new-func -- esbuild would rewrite the source the parser reads
    new Function('seen', `return ${source}`)(received),
  ])
);

const cardParity = createParity({
  Card,
  Labelled,
  Shadowed,
  ...bodyReaders,
});

const paths: Array<[string, (template: string, scope: Scope) => Rendered]> = [
  ['runtime', parity.renderJit],
  ['dev', parity.renderDev],
  ['build', parity.renderAot],
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(paths)('a bound href (%s)', (_, render) => {
  it('is not written onto a Button when unsafe', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const host = mount(
      render(
        '<div><Button as="\'a\'" [href]="\'javascript:alert(1)\'">Go</Button></div>',
        {}
      )
    );

    expect(host.querySelector('a')!.hasAttribute('href')).toBe(false);
  });

  it('is not written onto a NavLink when unsafe', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const host = mount(
      render(
        '<div><NavLink to="\'/x\'" [href]="\'javascript:alert(1)\'">X</NavLink></div>',
        {}
      )
    );

    expect(host.querySelector('a')!.hasAttribute('href')).toBe(false);
  });

  it('follows a plain anchor through safe and unsafe values', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const url = signal('/a');
    const host = mount(render('<div><a [href]="url()">x</a></div>', { url }));
    const anchor = host.querySelector('a')!;

    expect(anchor.getAttribute('href')).toBe('/a');
    url.set('javascript:alert(1)');
    expect(anchor.hasAttribute('href')).toBe(false);
    url.set('https://pithyjs.dev');
    expect(anchor.getAttribute('href')).toBe('https://pithyjs.dev');
  });

  it('keeps a data: URL on an SVG image', () => {
    const src = 'data:image/png;base64,iVBORw0KGgo=';
    const host = mount(
      render('<div><svg><image [href]="src"></image></svg></div>', { src })
    );

    expect(host.querySelector('image')!.getAttribute('href')).toBe(src);
  });

  it('keeps a relative path and a non-script scheme on a link', () => {
    const url = signal('about.html');
    const host = mount(render('<div><a [href]="url()">x</a></div>', { url }));
    const anchor = host.querySelector('a')!;

    for (const value of [
      'about.html',
      'docs/intro',
      'sms:+15551234',
      'ftp://x.example/f',
    ]) {
      url.set(value);
      expect(anchor.getAttribute('href')).toBe(value);
    }
  });

  it('removes a script scheme on a link and an area', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const url = signal('data:text/html,<script>alert(1)</script>');
    const host = mount(
      render(
        '<div><a [href]="url()">x</a><map name="m"><area [href]="url()"></map></div>',
        { url }
      )
    );
    const anchor = host.querySelector('a')!;
    const area = host.querySelector('area')!;

    url.set('safe.html');
    expect(area.getAttribute('href')).toBe('safe.html');

    for (const value of [
      'data:text/html,<script>alert(1)</script>',
      ' VBScript:msgbox(1)',
      'java\tscript:alert(1)',
    ]) {
      url.set(value);
      expect(anchor.hasAttribute('href')).toBe(false);
      expect(area.hasAttribute('href')).toBe(false);
    }
  });

  it('removes a script scheme in xlink:href on an SVG link', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const host = mount(
      render(
        '<div><svg><a [xlink:href]="\'javascript:alert(1)\'"><text>x</text></a></svg></div>',
        {}
      )
    );

    expect(host.querySelector('svg a')!.hasAttribute('xlink:href')).toBe(false);
  });

  it('keeps a blob: URL on a download link', () => {
    const url = signal('blob:https://pithyjs.dev/0c6f2f0e');
    const host = mount(
      render('<div><a download="report.txt" [href]="url()">x</a></div>', {
        url,
      })
    );

    expect(host.querySelector('a')!.getAttribute('href')).toBe(url());
  });

  it('checks the same string it writes', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let reads = 0;
    const url = {
      toString: () => (reads++ === 0 ? '/safe' : 'javascript:alert(1)'),
    };
    const host = mount(render('<div><a [href]="url">x</a></div>', { url }));

    expect(host.querySelector('a')!.getAttribute('href')).toBe('/safe');
  });

  it('still removes the attribute for false', () => {
    const host = mount(render('<div><a [href]="false">x</a></div>', {}));

    expect(host.querySelector('a')!.hasAttribute('href')).toBe(false);
  });
});

function LegacyFrame() {
  return { el: document.createElement('frame'), destroy: () => {} };
}

const frameParity = createParity({ LegacyFrame });

describe.each([
  ['runtime', frameParity.renderJit],
  ['dev', frameParity.renderDev],
  ['build', frameParity.renderAot],
] as const)('a bound src on a component-rendered frame (%s)', (_, render) => {
  it('is removed when it runs script', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const url = signal('/a');
    const host = mount(
      render('<div><LegacyFrame [src]="url()"></LegacyFrame></div>', { url })
    );
    const frame = host.querySelector('frame')!;

    expect(frame.getAttribute('src')).toBe('/a');
    url.set('javascript:void(parent.__frameXss=parent.location.origin)');
    expect(frame.hasAttribute('src')).toBe(false);
    url.set('/b');
    expect(frame.getAttribute('src')).toBe('/b');
  });
});

const urlSinks: Array<[string, string, string]> = [
  ['iframe', 'src', '<iframe [src]="url()"></iframe>'],
  ['form', 'action', '<form [action]="url()"></form>'],
  [
    'button',
    'formaction',
    '<form><button [formaction]="url()">x</button></form>',
  ],
  [
    'input',
    'formaction',
    '<form><input type="submit" [formaction]="url()"></form>',
  ],
  [
    'set',
    'to',
    '<svg><a><set attributeName="href" [to]="url()"></set></a></svg>',
  ],
  [
    'animate',
    'from',
    '<svg><a><animate attributeName="href" [from]="url()"></animate></a></svg>',
  ],
  [
    'animate',
    'values',
    '<svg><a><animate attributeName="href" [values]="url()"></animate></a></svg>',
  ],
];

describe.each(paths)('a bound URL that runs script (%s)', (_, render) => {
  it.each(urlSinks)(
    'follows %s[%s] through safe and unsafe values',
    (tag, attr, markup) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const url = signal('/a');
      const host = mount(render(`<div>${markup}</div>`, { url }));
      const el = host.querySelector(tag)!;

      expect(el.getAttribute(attr)).toBe('/a');
      for (const value of [
        'javascript:alert(1)',
        ' VBScript:msgbox(1)',
        'java\tscript:alert(1)',
      ]) {
        url.set(value);
        expect(el.hasAttribute(attr)).toBe(false);
      }
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`Unsafe [${attr}] rejected`)
      );
      url.set('https://pithyjs.dev/submit');
      expect(el.getAttribute(attr)).toBe('https://pithyjs.dev/submit');

      const data = 'data:text/html,<p>preview</p>';
      url.set(data);
      expect(el.getAttribute(attr)).toBe(data);
    }
  );

  it('removes animation values when any item runs script', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const values = signal('/a;/b');
    const host = mount(
      render(
        '<div><svg><a><animate attributeName="href" [values]="values()"></animate></a></svg></div>',
        { values }
      )
    );
    const animate = host.querySelector('animate')!;

    expect(animate.getAttribute('values')).toBe('/a;/b');
    values.set('/a; javascript:alert(1)');
    expect(animate.hasAttribute('values')).toBe(false);
  });

  it('removes every bound srcdoc, sandboxed or not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const doc = signal('<p>hi</p>');
    const host = mount(
      render(
        '<div><iframe [srcdoc]="doc()"></iframe><iframe sandbox="allow-scripts" [srcdoc]="doc()"></iframe><iframe sandbox="allow-scripts allow-same-origin" [srcdoc]="doc()"></iframe><iframe [sandbox]="\'allow-scripts\'" [srcdoc]="doc()"></iframe></div>',
        { doc }
      )
    );
    const frames = [...host.querySelectorAll('iframe')];

    expect(frames).toHaveLength(4);
    doc.set('<script>alert(1)</script>');
    for (const frame of frames) {
      expect(frame.hasAttribute('srcdoc')).toBe(false);
    }
    expect(frames[1].getAttribute('sandbox')).toBe('allow-scripts');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('bound [srcdoc] is rejected')
    );
  });

  it('binds an element whose name is an Object.prototype key', () => {
    const host = mount(
      render('<div><constructor [title]="\'t\'">x</constructor></div>', {})
    );

    expect(host.querySelector('constructor')!.getAttribute('title')).toBe('t');
  });

  it('keeps a data: URL on an img', () => {
    const src = 'data:image/png;base64,iVBORw0KGgo=';
    const host = mount(render('<div><img alt="x" [src]="src"></div>', { src }));

    expect(host.querySelector('img')!.getAttribute('src')).toBe(src);
  });

  it('keeps a script scheme on an attribute that is not a sink', () => {
    const host = mount(
      render('<div><iframe [title]="\'javascript:x\'"></iframe></div>', {})
    );

    expect(host.querySelector('iframe')!.getAttribute('title')).toBe(
      'javascript:x'
    );
  });
});

describe.each(paths)('an accessor prop on Button (%s)', (_, render) => {
  it('keeps disabled reactive without native disabled', () => {
    const can = signal(false);
    const host = mount(
      render('<div><Button disabled="() => !can()">Save</Button></div>', {
        can,
      })
    );
    const button = host.querySelector('button')!;

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    can.set(true);
    expect(button.hasAttribute('aria-disabled')).toBe(false);
  });
});

it('warns that [slot] on a component tag cannot choose a slot', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const render = () =>
    parity.renderJit(`<div><Heading [slot]="name()">Go</Heading></div>`, {
      name: () => 'footer',
    });
  render();
  render();

  expect(
    warn.mock.calls.filter(([m]) =>
      String(m).includes('<Heading> [slot] cannot choose a slot')
    )
  ).toHaveLength(1);
});

describe.each([
  ['runtime', parity.renderJit, 'loading', cardParity.renderJit, 'body'],
  ['dev', parity.renderDev, 'disabled', cardParity.renderDev, 'tone'],
] as const)(
  'a bracket binding on a component tag (%s)',
  (_, render, prop, renderCard, cardProp) => {
    it('warns when it names a prop the component declares', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(`<div><Button [${prop}]="busy()">Go</Button></div>`, {
        busy: () => false,
      });

      expect(
        warn.mock.calls.some(([m]) =>
          String(m).includes(
            `<Button> [${prop}] sets an attribute on the rendered root, not the \`${prop}\` prop. Write ${prop}="…" without brackets`
          )
        )
      ).toBe(true);
    });

    it('warns for a prop a props-object factory destructures', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderCard(`<div><Card [${cardProp}]="text()"></Card></div>`, {
        text: () => 'x',
      });

      expect(
        warn.mock.calls.some(([m]) =>
          String(m).includes(`<Card> [${cardProp}] sets an attribute`)
        )
      ).toBe(true);
    });

    it('does not warn for an attribute the component does not declare', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(
        '<div><Button [aria-pressed]="on()">Go</Button><Heading [id]="\'h\'" [class]="\'c\'" text="\'T\'"></Heading></div>',
        { on: () => true }
      );

      expect(
        warn.mock.calls.some(([m]) => String(m).includes('sets an attribute'))
      ).toBe(false);
    });
  }
);

describe.each([
  ['runtime', cardParity.renderJit],
  ['dev', cardParity.renderDev],
  ['build', cardParity.renderAot],
] as const)('prop names read from a component (%s)', (_, render) => {
  it('does not report extra props to a props-object or rest factory', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      '<div><Card title="\'t\'" note="\'n\'"></Card><Labelled title="\'t\'" note="\'n\'"></Labelled></div>',
      {}
    );

    expect(
      warn.mock.calls.some(([m]) => String(m).includes('unexpected props'))
    ).toBe(false);
  });

  it('keeps a prop whose name collides by case with another read', () => {
    seenLabels.length = 0;
    render('<div><Shadowed label="\'hi\'"></Shadowed></div>', {});

    expect(seenLabels).toEqual(['hi']);
  });
});

describe.each([
  ['runtime', cardParity.renderJit, true],
  ['dev', cardParity.renderDev, true],
  ['build', cardParity.renderAot, true],
  ['runtime, DEV off', cardParity.renderJit, false],
  ['build, DEV off', cardParity.renderAot, false],
] as const)(
  'a prop read in the component body keeps its authored name (%s)',
  (_, render, dev) => {
    beforeEach(() => {
      vi.stubEnv('DEV', dev);
      received.length = 0;
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      ['StringMention', 'hi'],
      ['CommentMention', 'hi'],
      ['NestedShadow', 'hi'],
      ['Minified', 'hi/undefined'],
    ])('%s', (tag, expected) => {
      render(`<div><${tag} label="'hi'"></${tag}></div>`, {});

      expect(received).toEqual([expected]);
    });
  }
);

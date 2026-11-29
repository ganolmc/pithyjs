import { describe, it, expect } from 'vitest';
import { warnOnLowercaseComponentTags } from '../src/utils/warnOnLowercaseComponentTags';

describe('warnOnLowercaseComponentTags', () => {
  it('rejects a capitalised tag that is not a known component', () => {
    expect(() =>
      warnOnLowercaseComponentTags('<div><Card></Card></div>', new Set())
    ).toThrow(/<Card>/);
  });

  it('ignores tags inside HTML comments', () => {
    expect(() =>
      warnOnLowercaseComponentTags(
        '<div><!-- <Card /> and <card> --><p>x</p></div>',
        new Set(['card'])
      )
    ).not.toThrow();
  });

  it.each([
    ['an abruptly closed comment', '<!--><Card></Card><!-- x -->'],
    ['an abruptly closed comment with a dash', '<!---><Card></Card><!-- x -->'],
    [
      'comment syntax inside attribute values',
      '<div title="<!--"><Card></Card><span title="-->"></span></div>',
    ],
    ['an unterminated comment', '<!-- <Card></Card>'],
  ])('still sees a tag after %s', (_case, template) => {
    expect(() => warnOnLowercaseComponentTags(template, new Set())).toThrow(
      /<Card>/
    );
  });

  it('reads a tag whose attribute value contains >', () => {
    expect(() =>
      warnOnLowercaseComponentTags(
        '<p title="a > b"></p><Card></Card>',
        new Set()
      )
    ).toThrow(/<Card>/);
  });

  it('still checks markup after a comment', () => {
    expect(() =>
      warnOnLowercaseComponentTags('<!-- note --><Card></Card>', new Set())
    ).toThrow(/<Card>/);
  });
});

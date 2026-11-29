import { describe, it, expect } from 'vitest';
import { compileScss, ruleBody } from './helpers/compiled-scss';

const css = compileScss('sections/footer/footer-section.scss');

describe('footer nav grid', () => {
  it('caps the columns and centres them, so one or two groups sit over the copyright', () => {
    const body = ruleBody(css, '.ui-footer-nav-grid');
    expect(body).toContain(
      'grid-template-columns:repeat(auto-fit, minmax(12rem, 16rem))'
    );
    expect(body).toContain('justify-content:center');
  });

  it('centres the text of a lone group, in line with the copyright (BUG-173)', () => {
    expect(ruleBody(css, '.ui-footer-group:only-child')).toContain(
      'text-align:center'
    );
  });
});

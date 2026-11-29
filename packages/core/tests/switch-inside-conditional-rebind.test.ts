import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

/**
 * Tests for switch blocks with nested conditionals inside @if/@else chains.
 *
 * BUG: In handleConditionalChain.ts, bindConditionals runs BEFORE bindSwitchCases.
 * This is the opposite of the correct order used in compileTemplate.ts and createLoopManager.ts.
 *
 * When the outer conditional branch is re-rendered (e.g., toggling off then on):
 * 1. The DOM is rebuilt from AST via pithyTreeToDom
 * 2. bindConditionals runs first, stripping @if/@else elements and replacing with placeholders
 * 3. bindSwitchCases runs second, but when it clones the DOM for cases, the
 *    conditional elements are already gone (just placeholders)
 * 4. Result: nested conditionals inside switch cases stop being reactive
 *
 * These tests should FAIL with the current implementation and PASS after fixing
 * the binding order in handleConditionalChain.ts.
 */
describe('Switch inside conditional - rebind after toggle', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  describe('Basic: switch with nested @if inside outer @if', () => {
    // @codex:example pithy.directive.switch
    it('should maintain nested conditional reactivity after outer condition toggles', () => {
      const showOuter = signal(true);
      const switchValue = signal('a');
      const showDetails = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div @switch="switchValue()">
            <div @case="'a'" class="case-a">
              <span class="case-label">Case A</span>
              <div @if="showDetails()" class="details">
                <span class="details-content">Details visible</span>
              </div>
              <div @else class="no-details">
                <span class="no-details-content">Details hidden</span>
              </div>
            </div>
            <div @case="'b'" class="case-b">
              <span>Case B</span>
            </div>
          </div>
        </div>
        <div @else class="outer-else">
          <span>Outer hidden</span>
        </div>`,
        { showOuter, switchValue, showDetails }
      );

      container.appendChild(component.el);

      // Initial state: outer visible, case 'a', details visible
      expect(container.querySelector('.case-a')).not.toBeNull();
      expect(container.querySelector('.details-content')).not.toBeNull();
      expect(container.querySelector('.no-details-content')).toBeNull();

      // Toggle outer OFF
      showOuter.set(false);
      expect(container.querySelector('.outer-else')).not.toBeNull();
      expect(container.querySelector('.case-a')).toBeNull();

      // Toggle outer back ON
      showOuter.set(true);

      // Verify case-a is back
      expect(container.querySelector('.case-a')).not.toBeNull();
      expect(container.querySelector('.details-content')).not.toBeNull();

      // BUG TEST: Toggle the nested conditional AFTER outer has been re-rendered
      // This is where the bug manifests - nested conditionals lose reactivity
      showDetails.set(false);

      // This assertion should pass but FAILS with the bug
      expect(container.querySelector('.no-details-content')).not.toBeNull();
      expect(container.querySelector('.details-content')).toBeNull();
    });

    it('should handle multiple toggles of outer and inner conditionals', () => {
      const showOuter = signal(true);
      const switchValue = signal('a');
      const showDetails = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div @switch="switchValue()">
            <div @case="'a'" class="case-a">
              <div @if="showDetails()" class="expanded">Expanded</div>
              <div @else class="collapsed">Collapsed</div>
            </div>
          </div>
        </div>
        <div @else class="hidden">Hidden</div>`,
        { showOuter, switchValue, showDetails }
      );

      container.appendChild(component.el);

      // Cycle 1: Toggle outer off and on
      showOuter.set(false);
      showOuter.set(true);
      expect(container.querySelector('.expanded')).not.toBeNull();

      // Toggle inner after first cycle
      showDetails.set(false);
      expect(container.querySelector('.collapsed')).not.toBeNull();

      // Cycle 2: Toggle outer again
      showOuter.set(false);
      showOuter.set(true);

      // Inner should reflect current state (collapsed)
      expect(container.querySelector('.collapsed')).not.toBeNull();

      // Toggle inner again - should still be reactive
      showDetails.set(true);
      expect(container.querySelector('.expanded')).not.toBeNull();
    });
  });

  describe('@else-if chain containing switch with nested conditionals', () => {
    // @codex:example pithy.directive.switch
    it('should maintain reactivity when switching between @if/@else-if branches', () => {
      const outerMode = signal<'mode1' | 'mode2' | 'mode3'>('mode1');
      const switchValue = signal('x');
      const innerFlag = signal(true);

      const component = html(
        `<div @if="outerMode() === 'mode1'" class="mode1">
          <div @switch="switchValue()">
            <div @case="'x'" class="case-x">
              <div @if="innerFlag()" class="inner-true">Inner True</div>
              <div @else class="inner-false">Inner False</div>
            </div>
            <div @case="'y'" class="case-y">Case Y</div>
          </div>
        </div>
        <div @else-if="outerMode() === 'mode2'" class="mode2">
          Mode 2 Content
        </div>
        <div @else class="mode3">
          Mode 3 Content
        </div>`,
        { outerMode, switchValue, innerFlag }
      );

      container.appendChild(component.el);

      // Initial: mode1, case-x, innerFlag true
      expect(container.querySelector('.mode1')).not.toBeNull();
      expect(container.querySelector('.inner-true')).not.toBeNull();

      // Switch to mode2
      outerMode.set('mode2');
      expect(container.querySelector('.mode2')).not.toBeNull();
      expect(container.querySelector('.mode1')).toBeNull();

      // Switch back to mode1
      outerMode.set('mode1');
      expect(container.querySelector('.mode1')).not.toBeNull();
      expect(container.querySelector('.inner-true')).not.toBeNull();

      // BUG TEST: Toggle inner conditional after outer branch switch
      innerFlag.set(false);
      expect(container.querySelector('.inner-false')).not.toBeNull();
      expect(container.querySelector('.inner-true')).toBeNull();
    });
  });

  describe('Nested @if/@else inside switch, inside outer @if/@else', () => {
    // @codex:example pithy.directive.switch
    it('should handle deeply nested structure with multiple signal updates', () => {
      const showSection = signal(true);
      const itemType = signal<'alpha' | 'beta'>('alpha');
      const expanded = signal(true);
      const highlighted = signal(false);

      const component = html(
        `<div @if="showSection()">
          <div @switch="itemType()">
            <div @case="'alpha'" class="alpha">
              <div @if="expanded()" class="alpha-expanded">
                <div @if="highlighted()" class="alpha-highlighted">
                  Alpha Expanded + Highlighted
                </div>
                <div @else class="alpha-normal">
                  Alpha Expanded (normal)
                </div>
              </div>
              <div @else class="alpha-collapsed">
                Alpha Collapsed
              </div>
            </div>
            <div @case="'beta'" class="beta">
              <div @if="expanded()" class="beta-expanded">Beta Expanded</div>
              <div @else class="beta-collapsed">Beta Collapsed</div>
            </div>
          </div>
        </div>
        <div @else class="section-hidden">Section Hidden</div>`,
        { showSection, itemType, expanded, highlighted }
      );

      container.appendChild(component.el);

      // Initial: section visible, alpha, expanded, not highlighted
      expect(container.querySelector('.alpha-expanded')).not.toBeNull();
      expect(container.querySelector('.alpha-normal')).not.toBeNull();

      // Toggle section off and on
      showSection.set(false);
      expect(container.querySelector('.section-hidden')).not.toBeNull();

      showSection.set(true);
      expect(container.querySelector('.alpha-expanded')).not.toBeNull();

      // Toggle highlighted AFTER section re-render
      highlighted.set(true);
      expect(container.querySelector('.alpha-highlighted')).not.toBeNull();
      expect(container.querySelector('.alpha-normal')).toBeNull();

      // Toggle expanded AFTER section re-render
      expanded.set(false);
      expect(container.querySelector('.alpha-collapsed')).not.toBeNull();
      expect(container.querySelector('.alpha-expanded')).toBeNull();
    });
  });

  describe('Multiple switch blocks inside conditional', () => {
    it('should handle multiple switches with nested conditionals after outer toggle', () => {
      const showOuter = signal(true);
      const switch1 = signal('a');
      const switch2 = signal('x');
      const flag1 = signal(true);
      const flag2 = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div class="switch1">
            <div @switch="switch1()">
              <div @case="'a'" class="s1-a">
                <div @if="flag1()" class="s1-a-true">S1-A True</div>
                <div @else class="s1-a-false">S1-A False</div>
              </div>
              <div @case="'b'" class="s1-b">S1-B</div>
            </div>
          </div>
          <div class="switch2">
            <div @switch="switch2()">
              <div @case="'x'" class="s2-x">
                <div @if="flag2()" class="s2-x-true">S2-X True</div>
                <div @else class="s2-x-false">S2-X False</div>
              </div>
              <div @case="'y'" class="s2-y">S2-Y</div>
            </div>
          </div>
        </div>
        <div @else class="outer-hidden">Hidden</div>`,
        { showOuter, switch1, switch2, flag1, flag2 }
      );

      container.appendChild(component.el);

      // Initial state
      expect(container.querySelector('.s1-a-true')).not.toBeNull();
      expect(container.querySelector('.s2-x-true')).not.toBeNull();

      // Toggle outer off and on
      showOuter.set(false);
      showOuter.set(true);

      // Both switches should be restored
      expect(container.querySelector('.s1-a-true')).not.toBeNull();
      expect(container.querySelector('.s2-x-true')).not.toBeNull();

      // Toggle both flags - should still be reactive
      flag1.set(false);
      flag2.set(false);

      expect(container.querySelector('.s1-a-false')).not.toBeNull();
      expect(container.querySelector('.s2-x-false')).not.toBeNull();
      expect(container.querySelector('.s1-a-true')).toBeNull();
      expect(container.querySelector('.s2-x-true')).toBeNull();
    });
  });

  describe('Switch case change after outer conditional toggle', () => {
    it('should handle switch value change after outer conditional re-renders', () => {
      const showOuter = signal(true);
      const switchValue = signal<'a' | 'b'>('a');
      const flagA = signal(true);
      const flagB = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div @switch="switchValue()">
            <div @case="'a'" class="case-a">
              <div @if="flagA()" class="a-expanded">A Expanded</div>
              <div @else class="a-collapsed">A Collapsed</div>
            </div>
            <div @case="'b'" class="case-b">
              <div @if="flagB()" class="b-expanded">B Expanded</div>
              <div @else class="b-collapsed">B Collapsed</div>
            </div>
          </div>
        </div>
        <div @else class="hidden">Hidden</div>`,
        { showOuter, switchValue, flagA, flagB }
      );

      container.appendChild(component.el);

      // Initial: case a, expanded
      expect(container.querySelector('.case-a')).not.toBeNull();
      expect(container.querySelector('.a-expanded')).not.toBeNull();

      // Toggle outer off and on
      showOuter.set(false);
      showOuter.set(true);

      // Switch to case b AFTER outer re-render
      switchValue.set('b');
      expect(container.querySelector('.case-b')).not.toBeNull();
      expect(container.querySelector('.b-expanded')).not.toBeNull();

      // Toggle outer again
      showOuter.set(false);
      showOuter.set(true);

      // Toggle flagB - should still be reactive
      flagB.set(false);
      expect(container.querySelector('.b-collapsed')).not.toBeNull();
      expect(container.querySelector('.b-expanded')).toBeNull();
    });
  });

  describe('Rapid toggling stress test', () => {
    it('should survive rapid outer conditional toggling', () => {
      const showOuter = signal(true);
      const switchValue = signal('a');
      const innerFlag = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div @switch="switchValue()">
            <div @case="'a'" class="case-a">
              <div @if="innerFlag()" class="inner-true">True</div>
              <div @else class="inner-false">False</div>
            </div>
          </div>
        </div>
        <div @else class="hidden">Hidden</div>`,
        { showOuter, switchValue, innerFlag }
      );

      container.appendChild(component.el);

      // Rapid toggle outer 10 times
      for (let i = 0; i < 10; i++) {
        showOuter.set(false);
        showOuter.set(true);
      }

      // Should still work
      expect(container.querySelector('.inner-true')).not.toBeNull();

      // Inner should still be reactive
      innerFlag.set(false);
      expect(container.querySelector('.inner-false')).not.toBeNull();
      expect(container.querySelector('.inner-true')).toBeNull();
    });

    it('should survive rapid switch case cycling', () => {
      const showOuter = signal(true);
      const switchValue = signal<'a' | 'b' | 'c'>('a');
      const innerFlag = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div @switch="switchValue()">
            <div @case="'a'" class="case-a">
              <div @if="innerFlag()" class="expanded-a">Expanded A</div>
              <div @else class="collapsed-a">Collapsed A</div>
            </div>
            <div @case="'b'" class="case-b">
              <div @if="innerFlag()" class="expanded-b">Expanded B</div>
              <div @else class="collapsed-b">Collapsed B</div>
            </div>
            <div @case="'c'" class="case-c">
              <div @if="innerFlag()" class="expanded-c">Expanded C</div>
              <div @else class="collapsed-c">Collapsed C</div>
            </div>
          </div>
        </div>
        <div @else class="hidden">Hidden</div>`,
        { showOuter, switchValue, innerFlag }
      );

      container.appendChild(component.el);

      // Rapid cycle through switch cases 15 times
      const cases: Array<'a' | 'b' | 'c'> = ['a', 'b', 'c'];
      for (let i = 0; i < 15; i++) {
        switchValue.set(cases[(i + 1) % 3]);
      }

      // After 15 cycles: i goes 0-14, final is cases[(14+1)%3] = cases[0] = 'a'
      expect(container.querySelector('.case-a')).not.toBeNull();
      expect(container.querySelector('.expanded-a')).not.toBeNull();

      // Toggle inner flag - should still be reactive after rapid cycling
      innerFlag.set(false);
      expect(container.querySelector('.collapsed-a')).not.toBeNull();
      expect(container.querySelector('.expanded-a')).toBeNull();

      // Cycle a few more times to different cases
      switchValue.set('b');
      expect(container.querySelector('.case-b')).not.toBeNull();
      expect(container.querySelector('.collapsed-b')).not.toBeNull();

      switchValue.set('c');
      expect(container.querySelector('.case-c')).not.toBeNull();
      expect(container.querySelector('.collapsed-c')).not.toBeNull();

      // Toggle back
      innerFlag.set(true);
      expect(container.querySelector('.expanded-c')).not.toBeNull();
    });

    it('should handle rapid cycling with outer toggle interleaved', () => {
      const showOuter = signal(true);
      const switchValue = signal<'x' | 'y'>('x');
      const flag = signal(true);

      const component = html(
        `<div @if="showOuter()">
          <div @switch="switchValue()">
            <div @case="'x'" class="case-x">
              <div @if="flag()" class="flag-on">ON</div>
              <div @else class="flag-off">OFF</div>
            </div>
            <div @case="'y'" class="case-y">
              <div @if="flag()" class="flag-on">ON</div>
              <div @else class="flag-off">OFF</div>
            </div>
          </div>
        </div>
        <div @else class="hidden">Hidden</div>`,
        { showOuter, switchValue, flag }
      );

      container.appendChild(component.el);

      // Stress test: interleave outer toggle with switch cycling
      for (let i = 0; i < 5; i++) {
        switchValue.set('y');
        showOuter.set(false);
        showOuter.set(true);
        switchValue.set('x');
        showOuter.set(false);
        showOuter.set(true);
      }

      // Should end with case-x visible
      expect(container.querySelector('.case-x')).not.toBeNull();
      expect(container.querySelector('.flag-on')).not.toBeNull();

      // Flag should still be reactive
      flag.set(false);
      expect(container.querySelector('.flag-off')).not.toBeNull();
      expect(container.querySelector('.flag-on')).toBeNull();
    });
  });
});

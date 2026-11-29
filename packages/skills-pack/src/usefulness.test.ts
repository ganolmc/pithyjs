import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SKILLS } from './clusters.js';
import { PACKAGE_DIR, readSkill } from './test-support/repo.js';

interface Question {
  skill: string;
  question: string;
  /** A regex source the skill's text must match. */
  answer: string;
}

const bank = JSON.parse(
  readFileSync(join(PACKAGE_DIR, 'eval', 'questions.json'), 'utf8')
) as { questions: Question[] };

describe('question bank', () => {
  it('asks at least five questions of every skill', () => {
    for (const def of SKILLS) {
      const n = bank.questions.filter(q => q.skill === def.name).length;
      expect(n, def.name).toBeGreaterThanOrEqual(5);
    }
    const unknown = bank.questions.filter(
      q => !SKILLS.some(d => d.name === q.skill)
    );
    expect(unknown).toEqual([]);
  });

  // @codex:example pithy.skills-pack.render
  it('finds each answer in the skill an agent would load for it', () => {
    for (const q of bank.questions) {
      expect(readSkill(q.skill), `${q.skill}: ${q.question}`).toMatch(
        new RegExp(q.answer, 'm')
      );
    }
  });

  it('asks questions the other skills do not answer', () => {
    let specific = 0;
    for (const q of bank.questions) {
      const re = new RegExp(q.answer, 'm');
      const elsewhere = SKILLS.filter(d => d.name !== q.skill).some(d =>
        re.test(readSkill(d.name))
      );
      if (!elsewhere) specific++;
    }
    expect(specific / bank.questions.length).toBeGreaterThan(0.7);
  });
});

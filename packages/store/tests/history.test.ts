import { describe, it, expect } from 'vitest';
import { UndoRedoHistory } from '../src/history';

describe('UndoRedoHistory', () => {
  describe('push / undo / redo', () => {
    it('starts with empty stacks', () => {
      const history = new UndoRedoHistory<number>();
      expect(history.canUndo).toBe(false);
      expect(history.canRedo).toBe(false);
      expect(history.undoSize).toBe(0);
      expect(history.redoSize).toBe(0);
    });

    it('push adds to undo stack', () => {
      const history = new UndoRedoHistory<number>();
      history.push(1);
      expect(history.canUndo).toBe(true);
      expect(history.undoSize).toBe(1);
    });

    // @codex:example pithy.store.history
    it('undo returns the previous snapshot', () => {
      const history = new UndoRedoHistory<number>();
      history.push(10);
      history.push(20);
      const result = history.undo(30); // current is 30
      expect(result).toBe(20);
      expect(history.undoSize).toBe(1);
      expect(history.redoSize).toBe(1);
    });

    it('undo returns null when stack is empty', () => {
      const history = new UndoRedoHistory<number>();
      const result = history.undo(0);
      expect(result).toBeNull();
    });

    it('redo returns the next snapshot', () => {
      const history = new UndoRedoHistory<number>();
      history.push(10);
      history.undo(20);
      const result = history.redo(10); // now at 10 from undo
      expect(result).toBe(20);
    });

    it('redo returns null when stack is empty', () => {
      const history = new UndoRedoHistory<number>();
      const result = history.redo(0);
      expect(result).toBeNull();
    });

    it('push clears the redo stack', () => {
      const history = new UndoRedoHistory<number>();
      history.push(10);
      history.push(20);
      history.undo(30);
      expect(history.canRedo).toBe(true);
      history.push(40); // diverge
      expect(history.canRedo).toBe(false);
    });

    it('snapshots are deep clones (object mutation-safe)', () => {
      const history = new UndoRedoHistory<{ value: number }>();
      const obj = { value: 1 };
      history.push(obj);
      obj.value = 999; // mutate original
      const result = history.undo({ value: 2 });
      expect(result).not.toBeNull();
      expect(result!.value).toBe(1); // snapshot was cloned
    });

    it('undo saves current state in redo as a clone', () => {
      const history = new UndoRedoHistory<{ value: number }>();
      history.push({ value: 1 });
      const current = { value: 2 };
      history.undo(current);
      current.value = 999; // mutate after undo
      const redo = history.redo({ value: 1 });
      expect(redo!.value).toBe(2); // redo was cloned at undo time
    });
  });

  describe('maxDepth', () => {
    it('trims undo stack when over capacity', () => {
      const history = new UndoRedoHistory<number>({ maxDepth: 3 });
      history.push(1);
      history.push(2);
      history.push(3);
      history.push(4); // oldest (1) should be dropped
      expect(history.undoSize).toBe(3);

      // The oldest snapshot (1) should be gone
      const r1 = history.undo(5);
      expect(r1).toBe(4);
      const r2 = history.undo(4);
      expect(r2).toBe(3);
      const r3 = history.undo(3);
      expect(r3).toBe(2);
      const r4 = history.undo(2);
      expect(r4).toBeNull(); // 1 was trimmed
    });

    it('defaults to 50', () => {
      const history = new UndoRedoHistory<number>();
      for (let i = 0; i < 60; i++) {
        history.push(i);
      }
      expect(history.undoSize).toBe(50);
    });
  });

  describe('clear', () => {
    it('clears both stacks', () => {
      const history = new UndoRedoHistory<number>();
      history.push(1);
      history.push(2);
      history.undo(3);
      expect(history.canUndo).toBe(true);
      expect(history.canRedo).toBe(true);

      history.clear();
      expect(history.canUndo).toBe(false);
      expect(history.canRedo).toBe(false);
      expect(history.undoSize).toBe(0);
      expect(history.redoSize).toBe(0);
    });
  });

  describe('clearRedo', () => {
    it('drops the redo stack but preserves the undo stack', () => {
      const history = new UndoRedoHistory<number>();
      history.push(1);
      history.push(2);
      history.undo(3); // moves one entry to redo
      expect(history.canUndo).toBe(true);
      expect(history.canRedo).toBe(true);

      history.clearRedo();
      expect(history.canUndo).toBe(true);
      expect(history.canRedo).toBe(false);
      expect(history.undoSize).toBe(1);
      expect(history.redoSize).toBe(0);
    });

    it('is a no-op when the redo stack is already empty', () => {
      const history = new UndoRedoHistory<number>();
      history.push(1);
      history.clearRedo();
      expect(history.undoSize).toBe(1);
      expect(history.redoSize).toBe(0);
    });
  });

  describe('10+ step undo/redo', () => {
    it('supports 15 undo steps and full redo', () => {
      const history = new UndoRedoHistory<number>();

      // Push 15 snapshots
      for (let i = 0; i < 15; i++) {
        history.push(i);
      }
      expect(history.undoSize).toBe(15);

      // Undo all 15
      let current = 15;
      for (let i = 14; i >= 0; i--) {
        const result = history.undo(current);
        expect(result).toBe(i);
        current = i;
      }
      expect(history.undoSize).toBe(0);
      expect(history.redoSize).toBe(15);

      // Redo all 15
      for (let i = 1; i <= 15; i++) {
        const result = history.redo(current);
        expect(result).toBe(i);
        current = i;
      }
      expect(history.undoSize).toBe(15);
      expect(history.redoSize).toBe(0);
    });
  });
});

import { UndoStack } from './undo-stack';

describe('UndoStack', () => {
  it('undo returns the previous snapshot and redo comes back', () => {
    const stack = new UndoStack<number>();
    stack.push(1);

    expect(stack.undo(2)).toBe(1);
    expect(stack.canRedo).toBeTrue();
    expect(stack.redo(1)).toBe(2);
    expect(stack.canUndo).toBeTrue();
  });

  it('undo on empty returns null', () => {
    const stack = new UndoStack<number>();

    expect(stack.undo(5)).toBeNull();
    expect(stack.redo(5)).toBeNull();
    expect(stack.canUndo).toBeFalse();
  });

  it('push after undo clears redo', () => {
    const stack = new UndoStack<number>();
    stack.push(1);
    stack.undo(2);

    stack.push(1);

    expect(stack.canRedo).toBeFalse();
  });

  it('UndoStack drops oldest past limit', () => {
    const stack = new UndoStack<number>(2);
    stack.push(1);
    stack.push(2);
    stack.push(3);

    expect(stack.undo(4)).toBe(3);
    expect(stack.undo(3)).toBe(2);
    expect(stack.undo(2)).toBeNull();
  });

  it('clear empties both directions', () => {
    const stack = new UndoStack<number>();
    stack.push(1);
    stack.undo(2);

    stack.clear();

    expect(stack.canUndo).toBeFalse();
    expect(stack.canRedo).toBeFalse();
  });
});

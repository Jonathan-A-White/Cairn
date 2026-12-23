import { useCallback, useRef, useState } from "react";

/**
 * Every handler that writes goes through this: while a save runs, a second tap
 * or Enter does nothing. The guard is a ref, so it holds for two taps in the
 * same tick. Saves with different `key`s (one tick box each) run side by side.
 *
 * A save that fails is logged and the guard opens again; whatever the save did
 * after its failed write (emptying a box) does not happen. `notSaved(key)` says
 * so until a save with that key works, or `forget(key)` drops what it was for:
 * show it with `NotSaved` near what he pressed.
 */
export function useSaveGuard() {
  const running = useRef(new Set<string>());
  const [failures, setFailures] = useState<ReadonlySet<string>>(new Set());

  const mark = useCallback((key: string, bad: boolean) => {
    setFailures((cur) => {
      if (cur.has(key) === bad) return cur;
      const next = new Set(cur);
      if (bad) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const guard = useCallback(
    async (save: () => Promise<unknown>, key = "") => {
      if (running.current.has(key)) return;
      running.current.add(key);
      try {
        await save();
        mark(key, false);
      } catch (err) {
        console.error("Save failed", err);
        mark(key, true);
      } finally {
        running.current.delete(key);
      }
    },
    [mark],
  );

  const notSaved = useCallback((key = "") => failures.has(key), [failures]);
  const forget = useCallback((key = "") => mark(key, false), [mark]);

  return { guard, notSaved, forget };
}

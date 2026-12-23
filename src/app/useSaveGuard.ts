import { useCallback, useRef, useState } from "react";

/**
 * For a box's setter once its save has ended: empties the box only if it still
 * holds what was saved, so words typed while the save ran stay.
 */
export const emptyIfStill = (saved: string) => (held: string) =>
  held === saved ? "" : held;

const withKey =
  (key: string, on: boolean) =>
  (cur: ReadonlySet<string>): ReadonlySet<string> => {
    if (cur.has(key) === on) return cur;
    const next = new Set(cur);
    if (on) next.add(key);
    else next.delete(key);
    return next;
  };

/**
 * Every handler that writes goes through this: while a save runs, a second tap
 * or Enter does nothing. The guard is a ref, so it holds for two taps in the
 * same tick. Saves with different `key`s (one tick box each) run side by side.
 *
 * A save that fails is logged and the guard opens again; whatever the save did
 * after its failed write (emptying a box) does not happen. `notSaved(key)` says
 * so until a save with that key works, or `forget(key)` drops what it was for:
 * show it with `NotSaved` near what he pressed.
 *
 * `saving(key)` says a save is running: a form that goes away once saved
 * disables its boxes meanwhile, so nothing typed then is lost with it.
 */
export function useSaveGuard() {
  const running = useRef(new Set<string>());
  const [failures, setFailures] = useState<ReadonlySet<string>>(new Set());

  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const mark = useCallback((key: string, bad: boolean) => {
    setFailures(withKey(key, bad));
  }, []);

  const guard = useCallback(
    async (save: () => Promise<unknown>, key = "") => {
      if (running.current.has(key)) return;
      running.current.add(key);
      setBusy(withKey(key, true));
      try {
        await save();
        mark(key, false);
      } catch (err) {
        console.error("Save failed", err);
        mark(key, true);
      } finally {
        running.current.delete(key);
        setBusy(withKey(key, false));
      }
    },
    [mark],
  );

  const notSaved = useCallback((key = "") => failures.has(key), [failures]);
  const forget = useCallback((key = "") => mark(key, false), [mark]);
  const saving = useCallback((key = "") => busy.has(key), [busy]);

  return { guard, notSaved, forget, saving };
}

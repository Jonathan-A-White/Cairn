import { useCallback, useRef } from "react";

/**
 * Every handler that writes goes through this: while a save runs, a second tap
 * or Enter does nothing. The guard is a ref, so it holds for two taps in the
 * same tick. Saves with different `key`s (one tick box each) run side by side.
 *
 * A save that fails is logged and the guard opens again; whatever the save did
 * after its failed write (emptying a box) does not happen.
 */
export function useSaveGuard() {
  const running = useRef(new Set<string>());
  return useCallback(async (save: () => Promise<unknown>, key = "") => {
    if (running.current.has(key)) return;
    running.current.add(key);
    try {
      await save();
    } catch (err) {
      console.error("Save failed", err);
    } finally {
      running.current.delete(key);
    }
  }, []);
}

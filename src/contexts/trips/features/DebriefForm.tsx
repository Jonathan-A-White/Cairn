import { useRef, useState } from "react";
import {
  Button,
  Card,
  NotSaved,
  Select,
  SpokenTextArea,
} from "../../../app/ui";
import { useSaveGuard } from "../../../app/useSaveGuard";
import { completeDebrief, type DebriefAnswer } from "../core/debrief";
import type { NoteScopeType } from "../contracts/types";

/** A selectable scope a Debrief answer can be saved against. */
export interface ScopeOption {
  label: string;
  scopeType: NoteScopeType;
  scopeId: string | null;
}

const PROMPTS = [
  "What worked?",
  "What was missing?",
  "What to remember next time?",
];

/**
 * The Debrief ritual: each answer becomes a Travel Note with a confirmable
 * scope. This is the trips learning loop — notes feed the next Plan Request.
 */
export function DebriefForm({
  tripId,
  scopeOptions,
  defaultScopeKey,
  onDone,
}: {
  tripId: string;
  scopeOptions: ScopeOption[];
  defaultScopeKey: string;
  onDone: () => void;
}) {
  const [answers, setAnswers] = useState(
    PROMPTS.map(() => ({ text: "", scopeKey: defaultScopeKey })),
  );

  const { guard, notSaved, saving } = useSaveGuard();
  // The form stays up until the Trip is read again: once saved, never again.
  const saved = useRef(false);
  const [done, setDone] = useState(false);

  function update(i: number, patch: Partial<{ text: string; scopeKey: string }>) {
    setAnswers((cur) => cur.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  }

  async function submit() {
    const payload: DebriefAnswer[] = answers
      .filter((a) => a.text.trim())
      .map((a) => {
        const scope = scopeOptions[Number(a.scopeKey)];
        return {
          text: a.text,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
        };
      });
    await guard(async () => {
      if (saved.current) return;
      await completeDebrief(tripId, payload);
      saved.current = true;
      setDone(true);
      onDone();
    });
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">Debrief</h2>
      <p className="mb-3 text-sm text-cairn-dim">
        Capture what you learned. Each answer is saved as a Travel Note under the
        scope you confirm.
      </p>
      {/* Off while saving: the form goes away after, with anything typed then. */}
      <fieldset disabled={saving() || done} className="min-w-0 space-y-4">
        {PROMPTS.map((prompt, i) => (
          <div key={prompt}>
            <span className="text-sm font-medium">{prompt}</span>
            <SpokenTextArea
              micLabel={prompt}
              rows={2}
              className="mt-1"
              value={answers[i].text}
              onText={(text) => update(i, { text })}
            />
            <Select
              className="mt-1 w-full"
              value={answers[i].scopeKey}
              onChange={(e) => update(i, { scopeKey: e.target.value })}
              aria-label="Note scope"
            >
              {scopeOptions.map((opt, idx) => (
                <option key={idx} value={String(idx)}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        ))}
      </fieldset>
      <NotSaved when={notSaved()} className="mt-4" />
      <Button className="mt-4" onClick={submit}>
        Save Debrief
      </Button>
    </Card>
  );
}

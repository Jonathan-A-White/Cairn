import { useState } from "react";
import { Button, LoadError, NotSaved, Select } from "../../../app/ui";
import { useAsync } from "../../../app/useAsync";
import { useSaveGuard } from "../../../app/useSaveGuard";
import { personRepository } from "../../../shared/data/personRepository";
import { placeRepository } from "../data/placeRepository";
import { pathForPlaces } from "../core/search";
import {
  confirmPlacement,
  redirectPlacement,
  refutePlacement,
} from "../core/verification";

/**
 * One-tap Verification controls against a Placement: Found it (confirm),
 * Not here (refute), Actually at… (redirect to another Place). Records who.
 */
export function PlacementActions({
  placementId,
  loaded,
  onChange,
}: {
  placementId: string;
  /** The screen's latest load: a new one reads the Persons and Places again. */
  loaded?: unknown;
  onChange: () => void;
}) {
  const persons = useAsync(() => personRepository.all(), [loaded]);
  const places = useAsync(() => placeRepository.all(), [loaded]);
  const [by, setBy] = useState<string>("");
  const [redirecting, setRedirecting] = useState(false);
  const { guard, notSaved } = useSaveGuard();

  const personId = by || null;

  async function confirm() {
    await guard(async () => {
      await confirmPlacement(placementId, personId);
      onChange();
    });
  }
  async function refute() {
    await guard(async () => {
      await refutePlacement(placementId, personId);
      onChange();
    });
  }
  async function redirect(placeId: string) {
    await guard(async () => {
      await redirectPlacement(placementId, placeId, personId);
      setRedirecting(false);
      onChange();
    });
  }

  const placeOptions = (places.data ?? [])
    .map((p) => ({ id: p.id, path: pathForPlaces(p.id, places.data ?? []) }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return (
    <div className="mt-2 space-y-2">
      {(persons.error || places.error) && (
        <LoadError
          what="people and places"
          onRetry={() => {
            persons.reload();
            places.reload();
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={confirm}>
          Found it
        </Button>
        <Button variant="secondary" onClick={refute}>
          Not here
        </Button>
        <Button variant="secondary" onClick={() => setRedirecting((v) => !v)}>
          Actually at…
        </Button>
        {persons.data && persons.data.length > 0 && (
          <Select
            value={by}
            onChange={(e) => setBy(e.target.value)}
            aria-label="Who is verifying"
          >
            <option value="">Who?</option>
            {persons.data.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {redirecting && !(places.error && !places.data) && (
        <Select
          className="w-full"
          defaultValue=""
          onChange={(e) => {
            const placeId = e.target.value;
            // Back to "Move to…", so the same Place can be picked again.
            e.target.value = "";
            if (placeId) redirect(placeId);
          }}
          aria-label="Move to place"
        >
          <option value="">Move to…</option>
          {placeOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.path}
            </option>
          ))}
        </Select>
      )}
      <NotSaved when={notSaved()} />
    </div>
  );
}

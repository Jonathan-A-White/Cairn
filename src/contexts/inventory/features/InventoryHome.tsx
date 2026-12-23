import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Card,
  EmptyHint,
  LoadError,
  NotSaved,
  Screen,
  SpokenInput,
} from "../../../app/ui";
import { useAsync } from "../../../app/useAsync";
import { emptyIfStill, useSaveGuard } from "../../../app/useSaveGuard";
import { placeRepository } from "../data/placeRepository";

/** The Home Tree top level: the household's Floors (attic included). */
export function InventoryHome() {
  const floors = useAsync(() => placeRepository.children(null));
  const [name, setName] = useState("");
  const { guard, notSaved } = useSaveGuard();

  async function addFloor() {
    const trimmed = name.trim();
    if (!trimmed) return;
    await guard(async () => {
      await placeRepository.createFloor(trimmed);
      setName(emptyIfStill(name));
      floors.reload();
    });
  }

  return (
    <Screen title="Home Tree">
      {floors.error && (
        <LoadError what="your floors" onRetry={floors.reload} />
      )}
      <div className="mb-4 flex items-start gap-2">
        <SpokenInput
          micLabel="Floor name"
          placeholder="Add a floor (e.g. Attic, Main floor)"
          value={name}
          onText={setName}
          onKeyDown={(e) => e.key === "Enter" && addFloor()}
        />
        <Button onClick={addFloor}>Add</Button>
      </div>
      <NotSaved when={notSaved()} className="mb-4" />

      {!floors.error && floors.data?.length === 0 && (
        <EmptyHint>
          No floors yet. Add a floor to start mapping where things are kept.
        </EmptyHint>
      )}

      <div className="trace-branch space-y-2">
        {floors.data?.map((floor) => (
          <Link key={floor.id} to={`/place/${floor.id}`} className="block">
            <Card className="tap-hover flex items-center justify-between">
              <span className="font-medium">{floor.name}</span>
              <span className="text-cairn-neon-soft">›</span>
            </Card>
          </Link>
        ))}
      </div>
    </Screen>
  );
}

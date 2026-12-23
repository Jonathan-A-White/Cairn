import { describe, it, expect, beforeEach, vi } from "vitest";
import { resetDb } from "../../test/reset";
import { itemRepository } from "../../contexts/inventory/data/itemRepository";
import { placeRepository } from "../../contexts/inventory/data/placeRepository";
import { placementRepository } from "../../contexts/inventory/data/placementRepository";
import { destinationRepository } from "../../contexts/trips/data/destinationRepository";
import { tripKindRepository } from "../../contexts/trips/data/tripKindRepository";
import { tripPlanRepository } from "../../contexts/trips/data/tripPlanRepository";
import { redirectPlacement } from "../../contexts/inventory/core/verification";
import { inventoryBus } from "../../contexts/inventory/contracts/events";

beforeEach(async () => {
  await resetDb();
});

describe("two writes at once, each reading first", () => {
  it("two packing items ticked at once are both checked", async () => {
    const plan = await tripPlanRepository.save(
      "trip",
      [
        { item: "Tent", assignedTo: null, checked: false },
        { item: "Torch", assignedTo: null, checked: false },
      ],
      [],
    );

    await Promise.all([
      tripPlanRepository.setChecked(plan.id, 0, true),
      tripPlanRepository.setChecked(plan.id, 1, true),
    ]);

    const stored = await tripPlanRepository.get(plan.id);
    expect(stored?.packingList.map((e) => e.checked)).toEqual([true, true]);
  });

  it("two Placements of one Item moved to one Place at once leave one there", async () => {
    const a = await placementRepository.place("item", "attic");
    const b = await placementRepository.place("item", "cellar");
    const verified = vi.fn();
    const off = inventoryBus.on("verified", verified);

    await Promise.all([
      redirectPlacement(a.id, "garage", null),
      redirectPlacement(b.id, "garage", null),
    ]);
    off();

    const stored = await placementRepository.all();
    expect(stored.map((p) => p.placeId)).toEqual(["garage"]);
    expect(verified).toHaveBeenCalledTimes(2);
  });

  it("an Item placed twice at once has one Placement", async () => {
    const [a, b] = await Promise.all([
      placementRepository.place("item", "place"),
      placementRepository.place("item", "place"),
    ]);

    expect(await placementRepository.all()).toHaveLength(1);
    expect(b.id).toBe(a.id);
  });

  it("two other words for an Item, added at once, are both kept", async () => {
    const item = await itemRepository.create("Torch");

    await Promise.all([
      itemRepository.addAlias(item.id, "Flashlight"),
      itemRepository.addAlias(item.id, "Lamp"),
    ]);

    expect((await itemRepository.get(item.id))?.aliases.sort()).toEqual(["Flashlight", "Lamp"]);
  });

  it("two other words for a Place, added at once, are both kept", async () => {
    const place = await placeRepository.createFloor("Attic");

    await Promise.all([
      placeRepository.addAlias(place.id, "Loft"),
      placeRepository.addAlias(place.id, "Upstairs"),
    ]);

    expect((await placeRepository.get(place.id))?.aliases.sort()).toEqual(["Loft", "Upstairs"]);
  });

  it("a Destination asked for twice at once is made once", async () => {
    const [a, b] = await Promise.all([
      destinationRepository.findOrCreate("Lakes"),
      destinationRepository.findOrCreate("lakes"),
    ]);

    expect(await destinationRepository.all()).toHaveLength(1);
    expect(b.id).toBe(a.id);
  });

  it("a Trip Kind asked for twice at once is made once", async () => {
    const [a, b] = await Promise.all([
      tripKindRepository.findOrCreate("camping"),
      tripKindRepository.findOrCreate("Camping"),
    ]);

    expect(await tripKindRepository.all()).toHaveLength(1);
    expect(b.id).toBe(a.id);
  });
});

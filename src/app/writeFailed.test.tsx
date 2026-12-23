import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { resetDb } from "../test/reset";
import { personRepository } from "../shared/data/personRepository";
import { placeRepository } from "../contexts/inventory/data/placeRepository";
import { itemRepository } from "../contexts/inventory/data/itemRepository";
import { placementRepository } from "../contexts/inventory/data/placementRepository";
import { addSweptItems } from "../contexts/inventory/core/sweep";
import { InventoryHome } from "../contexts/inventory/features/InventoryHome";
import { PlaceScreen } from "../contexts/inventory/features/PlaceScreen";
import { debriefRepository } from "../contexts/trips/data/debriefRepository";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { travelNoteRepository } from "../contexts/trips/data/travelNoteRepository";
import { travellerProfileRepository } from "../contexts/trips/data/travellerProfileRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripPlanRepository } from "../contexts/trips/data/tripPlanRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { NewTripScreen } from "../contexts/trips/features/NewTripScreen";
import { PeopleScreen } from "../contexts/trips/features/PeopleScreen";
import { TripScreen } from "../contexts/trips/features/TripScreen";

beforeEach(async () => {
  localStorage.clear();
  await resetDb();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const NOT_SAVED = "Not saved. Try again.";
const full = () => new Error("the disk is full");

/** Long enough for a write and the reload after it to finish. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 100)));

async function notSaved() {
  const words = await screen.findByText(NOT_SAVED);
  expect(words.closest('[role="alert"]')).not.toBeNull();
}
const noNotice = () => expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const type = (box: HTMLElement, value: string) =>
  fireEvent.change(box, { target: { value } });

function at(path: string, route: string, element: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={element} />
        <Route path="*" element={<p>Elsewhere</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function placeScreen(placeId: string) {
  at(`/place/${placeId}`, "/place/:placeId", <PlaceScreen />);
  await screen.findByText("Items kept here");
}

async function seedTrip() {
  const person = await personRepository.create("Ada");
  const destination = await destinationRepository.findOrCreate("Lakes");
  const kind = await tripKindRepository.findOrCreate("camping");
  return tripRepository.create({
    destinationId: destination.id,
    kind: kind.id,
    startDate: "2000-01-01",
    endDate: "2000-01-02",
    travellerIds: [person.id],
  });
}

async function tripScreen(tripId: string) {
  at(`/trips/${tripId}`, "/trips/:tripId", <TripScreen />);
  await screen.findByText("AI Plan");
}

describe("a write that fails says so, and keeps what he typed", () => {
  it("adding a room to a place", async () => {
    const floor = await placeRepository.createFloor("Attic");
    vi.spyOn(placeRepository, "createRoom").mockRejectedValueOnce(full());
    await placeScreen(floor.id);
    const box = screen.getByPlaceholderText("Add a room");
    type(box, "Box room");
    fireEvent.keyDown(box, { key: "Enter" });

    await notSaved();
    expect(box).toHaveValue("Box room");
  });

  it("adding an item to a place", async () => {
    const floor = await placeRepository.createFloor("Attic");
    vi.spyOn(itemRepository, "create").mockRejectedValueOnce(full());
    await placeScreen(floor.id);
    const box = screen.getByPlaceholderText(/Add an item/);
    type(box, "Tent");
    fireEvent.keyDown(box, { key: "Enter" });

    await notSaved();
    expect(box).toHaveValue("Tent");
  });

  it("Save Debrief", async () => {
    const trip = await seedTrip();
    vi.spyOn(debriefRepository, "record").mockRejectedValueOnce(full());
    await tripScreen(trip.id);
    const box = screen.getByText("What worked?").parentElement!.querySelector("textarea")!;
    type(box, "The big tent");
    fireEvent.click(button("Save Debrief"));

    await notSaved();
    expect(box).toHaveValue("The big tent");
  });

  it("Add a note under a person", async () => {
    await personRepository.create("Ada");
    vi.spyOn(travelNoteRepository, "create").mockRejectedValueOnce(full());
    render(<PeopleScreen />);
    const box = await screen.findByPlaceholderText("Add a note");
    type(box, "Hates early starts");
    fireEvent.keyDown(box, { key: "Enter" });

    await notSaved();
    expect(box).toHaveValue("Hates early starts");
  });

  it("Add person", async () => {
    vi.spyOn(personRepository, "create").mockRejectedValueOnce(full());
    render(<PeopleScreen />);
    const box = screen.getByPlaceholderText("Name");
    type(box, "Ada");
    fireEvent.click(button("Add person"));

    await notSaved();
    expect(box).toHaveValue("Ada");
  });

  it("a household note", async () => {
    vi.spyOn(travelNoteRepository, "create").mockRejectedValueOnce(full());
    render(<PeopleScreen />);
    const box = screen.getByPlaceholderText("Add a household note");
    type(box, "Lock the shed");
    fireEvent.keyDown(box, { key: "Enter" });

    await notSaved();
    expect(box).toHaveValue("Lock the shed");
  });

  it("Save profile", async () => {
    await personRepository.create("Ada");
    vi.spyOn(travellerProfileRepository, "upsert").mockRejectedValueOnce(full());
    render(<PeopleScreen />);
    const box = await screen.findByPlaceholderText("e.g. low-FODMAP");
    type(box, "No nuts");
    fireEvent.click(button("Save profile"));

    await notSaved();
    expect(box).toHaveValue("No nuts");
  });

  it("adding a floor", async () => {
    vi.spyOn(placeRepository, "createFloor").mockRejectedValueOnce(full());
    at("/", "/", <InventoryHome />);
    const box = screen.getByPlaceholderText(/Add a floor/);
    type(box, "Cellar");
    fireEvent.keyDown(box, { key: "Enter" });

    await notSaved();
    expect(box).toHaveValue("Cellar");
  });

  it.each([
    ["Found it", "stampVerified"],
    ["Not here", "delete"],
  ] as const)("%s on an item", async (name, write) => {
    const floor = await placeRepository.createFloor("Attic");
    await addSweptItems(floor.id, [{ name: "Tent" }]);
    vi.spyOn(placementRepository, write).mockRejectedValueOnce(full());
    await placeScreen(floor.id);
    fireEvent.click(await screen.findByRole("button", { name }));

    await notSaved();
    expect(screen.getByText("Tent")).toBeInTheDocument();
  });

  it("Actually at…, and the same place can be picked again", async () => {
    const floor = await placeRepository.createFloor("Attic");
    const cellar = await placeRepository.createFloor("Cellar");
    await addSweptItems(floor.id, [{ name: "Tent" }]);
    vi.spyOn(placementRepository, "find").mockRejectedValueOnce(full());
    await placeScreen(floor.id);
    fireEvent.click(await screen.findByRole("button", { name: "Actually at…" }));
    const select = screen.getByRole("combobox", { name: "Move to place" });
    await screen.findByRole("option", { name: "Cellar" });
    fireEvent.change(select, { target: { value: cellar.id } });

    await notSaved();
    expect(select).toHaveValue("");

    fireEvent.change(select, { target: { value: cellar.id } });
    await waitFor(() => expect(screen.queryByText("Tent")).not.toBeInTheDocument());
    expect(await placementRepository.byPlace(cellar.id)).toHaveLength(1);
  });

  it("adding the items of a Sweep Result", async () => {
    const floor = await placeRepository.createFloor("Attic");
    vi.spyOn(placementRepository, "place").mockRejectedValueOnce(full());
    await placeScreen(floor.id);
    fireEvent.change(screen.getByPlaceholderText("Paste the Sweep Result JSON"), {
      target: {
        value: JSON.stringify({
          schemaVersion: "1.0",
          responseType: "sweep-result",
          placeName: "Attic",
          items: [{ name: "Lamp" }],
        }),
      },
    });
    fireEvent.click(button("Add to Attic"));

    await notSaved();
    expect(screen.getByDisplayValue("Lamp")).toBeInTheDocument();

    fireEvent.click(button("Add to Attic"));
    await screen.findByRole("button", { name: "Found it" });
    noNotice();
    expect(await itemRepository.all()).toHaveLength(1);
  });

  it("Save plan", async () => {
    const trip = await seedTrip();
    vi.spyOn(tripPlanRepository, "save").mockRejectedValueOnce(full());
    await tripScreen(trip.id);
    const json = JSON.stringify({
      schemaVersion: "1.0",
      responseType: "trip-plan",
      packingList: [{ item: "Torch" }],
      sections: [],
    });
    const paste = () =>
      screen.getByPlaceholderText("Paste the Trip Plan JSON");
    fireEvent.change(paste(), { target: { value: json } });
    fireEvent.click(button("Save plan"));

    await notSaved();
    expect(screen.getByDisplayValue("Torch")).toBeInTheDocument();

    // A plan read in afresh has not failed to save.
    fireEvent.click(button("Cancel"));
    fireEvent.change(paste(), { target: { value: `${json} ` } });
    expect(button("Save plan")).toBeInTheDocument();
    noNotice();
  });

  it("Create trip", async () => {
    await personRepository.create("Ada");
    vi.spyOn(tripRepository, "create").mockRejectedValueOnce(full());
    at("/trips/new", "/trips/new", <NewTripScreen />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Ada" }));
    const destination = screen.getByPlaceholderText("e.g. Norman's house");
    type(destination, "Lakes");
    type(screen.getByPlaceholderText("e.g. family visit, camping"), "camping");
    type(screen.getByLabelText("Start"), "2030-01-01");
    type(screen.getByLabelText("End"), "2030-01-02");
    fireEvent.click(button("Create trip"));

    await notSaved();
    expect(destination).toHaveValue("Lakes");

    fireEvent.click(button("Create trip"));
    await screen.findByText("Elsewhere");
    expect(await tripRepository.all()).toHaveLength(1);
  });
});

describe("the notice", () => {
  it("goes when a second try works, which saves once", async () => {
    const ada = await personRepository.create("Ada");
    vi.spyOn(travelNoteRepository, "create").mockRejectedValueOnce(full());
    render(<PeopleScreen />);
    const box = await screen.findByPlaceholderText("Add a note");
    type(box, "Hates early starts");
    fireEvent.keyDown(box, { key: "Enter" });
    await notSaved();

    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(box).toHaveValue(""));
    await settle();

    noNotice();
    expect(
      (await travelNoteRepository.byScope("person", ada.id)).map((n) => n.text),
    ).toEqual(["Hates early starts"]);
  });

  it("is not shown when the write works and the reload after it fails", async () => {
    const floor = await placeRepository.createFloor("Attic");
    await placeScreen(floor.id);
    vi.spyOn(placeRepository, "all").mockRejectedValue(new Error("the database is closed"));
    const box = screen.getByPlaceholderText("Add a room");
    type(box, "Box room");
    fireEvent.keyDown(box, { key: "Enter" });

    expect(await screen.findByText("Could not load this place.")).toBeInTheDocument();
    await settle();
    noNotice();
    expect(box).toHaveValue("");
  });
});

describe("a packing tick that is not saved", () => {
  it("says so and reads as unticked, until a tick works", async () => {
    const trip = await seedTrip();
    await tripPlanRepository.save(
      trip.id,
      [
        { item: "Torch", assignedTo: null, checked: false },
        { item: "Tent", assignedTo: null, checked: false },
      ],
      [],
    );
    vi.spyOn(tripPlanRepository, "setChecked").mockRejectedValueOnce(full());
    await tripScreen(trip.id);
    const torch = screen.getByRole("checkbox", { name: "Torch" });
    fireEvent.click(torch);

    await notSaved();
    expect(torch).not.toBeChecked();

    // Another box saving does not say this one did.
    fireEvent.click(screen.getByRole("checkbox", { name: "Tent" }));
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Tent" })).toBeChecked(),
    );
    await notSaved();

    fireEvent.click(torch);
    await waitFor(() => expect(torch).toBeChecked());
    await settle();
    noNotice();
  });
});

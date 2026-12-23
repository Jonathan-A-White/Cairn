import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { resetDb } from "../test/reset";
import { personRepository } from "../shared/data/personRepository";
import { placeRepository } from "../contexts/inventory/data/placeRepository";
import { PlaceScreen } from "../contexts/inventory/features/PlaceScreen";
import { addSweptItems } from "../contexts/inventory/core/sweep";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripPlanRepository } from "../contexts/trips/data/tripPlanRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { TripScreen } from "../contexts/trips/features/TripScreen";

beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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

function at(path: string, route: string, element: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

const hintBox = () =>
  screen.getByPlaceholderText("Optional hint (what to focus on)");

const type = (box: HTMLElement, value: string) =>
  fireEvent.change(box, { target: { value } });

describe("a reload keeps what is not saved yet", () => {
  it("the Debrief answers, when a packing item is ticked", async () => {
    const trip = await seedTrip();
    await tripPlanRepository.save(
      trip.id,
      [{ item: "Tent", assignedTo: null, checked: false }],
      [],
    );
    at(`/trips/${trip.id}`, "/trips/:tripId", <TripScreen />);

    const prompt = await screen.findByText("What worked?");
    type(prompt.parentElement!.querySelector("textarea")!, "The big tent");
    fireEvent.click(screen.getByRole("checkbox"));

    await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    expect(
      screen.getByText("What worked?").parentElement!.querySelector("textarea"),
    ).toHaveValue("The big tent");
  });

  it("the sweep hint and the swept items, when an item is added", async () => {
    const floor = await placeRepository.createFloor("Attic");
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);
    await screen.findByPlaceholderText("Add a room");

    type(hintBox(), "the top shelf");
    type(screen.getByPlaceholderText("Paste the Sweep Result JSON"), JSON.stringify({
      schemaVersion: "1.0",
      responseType: "sweep-result",
      placeName: "Attic",
      items: [{ name: "Torch" }],
    }));
    const itemBox = screen.getByPlaceholderText(/^Add an item/);
    type(itemBox, "Rope");
    fireEvent.keyDown(itemBox, { key: "Enter" });

    expect(await screen.findByText("Rope")).toBeInTheDocument();
    expect(hintBox()).toHaveValue("the top shelf");
    expect(screen.getByDisplayValue("Torch")).toBeInTheDocument();
  });

  it("but a saved plan and added swept items empty their paste boxes", async () => {
    const floor = await placeRepository.createFloor("Attic");
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);
    await screen.findByPlaceholderText("Add a room");
    const pasteBox = () =>
      screen.getByPlaceholderText("Paste the Sweep Result JSON");
    type(pasteBox(), JSON.stringify({
      schemaVersion: "1.0",
      responseType: "sweep-result",
      placeName: "Attic",
      items: [{ name: "Torch" }],
    }));
    fireEvent.click(screen.getByRole("button", { name: "Add to Attic" }));

    expect(await screen.findByText("Torch")).toBeInTheDocument();
    expect(pasteBox()).toHaveValue("");
    cleanup();

    const trip = await seedTrip();
    at(`/trips/${trip.id}`, "/trips/:tripId", <TripScreen />);
    const planBox = () =>
      screen.getByPlaceholderText("Paste the Trip Plan JSON");
    await screen.findByPlaceholderText("Paste the Trip Plan JSON");
    type(planBox(), JSON.stringify({
      schemaVersion: "1.0",
      responseType: "trip-plan",
      packingList: [{ item: "Tent" }],
      sections: [],
    }));
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));

    expect(await screen.findByRole("checkbox")).toBeInTheDocument();
    expect(planBox()).toHaveValue("");
  });

  it("but a place added here is offered to move an item to", async () => {
    const floor = await placeRepository.createFloor("Attic");
    await addSweptItems(floor.id, [{ name: "Torch" }]);
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Actually at…" }),
    );
    const roomBox = screen.getByPlaceholderText("Add a room");
    type(roomBox, "Den");
    fireEvent.keyDown(roomBox, { key: "Enter" });

    expect(
      await screen.findByRole("option", { name: /Den/ }),
    ).toBeInTheDocument();
  });

  it("but nothing is carried to a place inside, not even while it loads", async () => {
    const floor = await placeRepository.createFloor("Attic");
    await placeRepository.createRoom("Den", floor.id);
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);
    await screen.findByText("Den");
    type(hintBox(), "the top shelf");
    type(screen.getByPlaceholderText("Add a room"), "Loft");

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const all = placeRepository.all.bind(placeRepository);
    vi.spyOn(placeRepository, "all").mockImplementation(async () => {
      await held;
      return all();
    });
    fireEvent.click(screen.getByRole("link", { name: /Den/ }));

    expect(screen.queryByText("Attic")).not.toBeInTheDocument();
    expect(screen.queryByText("Den")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("the top shelf")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Loft")).not.toBeInTheDocument();

    release();
    expect(
      await screen.findByRole("heading", { name: "Den" }),
    ).toBeInTheDocument();
    expect(hintBox()).toHaveValue("");
    expect(screen.getByPlaceholderText("Add a container")).toHaveValue("");
  });
});

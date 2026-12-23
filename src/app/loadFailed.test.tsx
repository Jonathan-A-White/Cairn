import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { resetDb } from "../test/reset";
import { personRepository } from "../shared/data/personRepository";
import { placeRepository } from "../contexts/inventory/data/placeRepository";
import { itemRepository } from "../contexts/inventory/data/itemRepository";
import { addSweptItems } from "../contexts/inventory/core/sweep";
import { InventoryHome } from "../contexts/inventory/features/InventoryHome";
import { PlaceScreen } from "../contexts/inventory/features/PlaceScreen";
import { SearchScreen } from "../contexts/inventory/features/SearchScreen";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripPlanRepository } from "../contexts/trips/data/tripPlanRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { NewTripScreen } from "../contexts/trips/features/NewTripScreen";
import { PeopleScreen } from "../contexts/trips/features/PeopleScreen";
import { TripScreen } from "../contexts/trips/features/TripScreen";
import { TripsHome } from "../contexts/trips/features/TripsHome";

beforeEach(async () => {
  localStorage.clear();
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

const broken = () => Promise.reject(new Error("the database is closed"));
const tryAgain = () => screen.getByRole("button", { name: "Try again" });

describe("a failed load says so, and offers to try again", () => {
  it("a place, which is not said to be gone", async () => {
    const floor = await placeRepository.createFloor("Attic");
    const spy = vi.spyOn(placeRepository, "all").mockImplementation(broken);
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);

    expect(
      await screen.findByText("Could not load this place."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(
      await screen.findByRole("heading", { name: "Attic" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("a trip, which is not said to be gone", async () => {
    const trip = await seedTrip();
    const spy = vi.spyOn(tripRepository, "get").mockImplementation(broken);
    at(`/trips/${trip.id}`, "/trips/:tripId", <TripScreen />);

    expect(
      await screen.findByText("Could not load this trip."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(
      await screen.findByRole("heading", { name: "Lakes" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("but a place that is truly absent no longer exists", async () => {
    at("/place/nowhere", "/place/:placeId", <PlaceScreen />);

    expect(
      await screen.findByText("That place no longer exists."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("but a trip that is truly absent no longer exists", async () => {
    at("/trips/nowhere", "/trips/:tripId", <TripScreen />);

    expect(
      await screen.findByText("That trip no longer exists."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("a trip's failed reload keeps the Debrief answers", async () => {
    const trip = await seedTrip();
    await tripPlanRepository.save(
      trip.id,
      [{ item: "Tent", assignedTo: null, checked: false }],
      [],
    );
    at(`/trips/${trip.id}`, "/trips/:tripId", <TripScreen />);
    const answer = () =>
      screen.getByText("What worked?").parentElement!.querySelector("textarea")!;
    await screen.findByText("What worked?");
    fireEvent.change(answer(), { target: { value: "The big tent" } });

    vi.spyOn(tripRepository, "get").mockImplementation(broken);
    fireEvent.click(screen.getByRole("checkbox"));

    expect(
      await screen.findByText("Could not load this trip."),
    ).toBeInTheDocument();
    expect(answer()).toHaveValue("The big tent");
    expect(screen.queryByText(/no longer exists/)).not.toBeInTheDocument();
  });

  it("the Home Tree, with no claim that there are no floors", async () => {
    await placeRepository.createFloor("Attic");
    const spy = vi
      .spyOn(placeRepository, "children")
      .mockImplementation(broken);
    at("/", "/", <InventoryHome />);

    expect(
      await screen.findByText("Could not load your floors."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No floors yet/)).not.toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(await screen.findByText("Attic")).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("the Home Tree's failed reload does not repeat that there are no floors", async () => {
    at("/", "/", <InventoryHome />);
    await screen.findByText(/No floors yet/);

    vi.spyOn(placeRepository, "children").mockImplementation(broken);
    const box = screen.getByPlaceholderText(/^Add a floor/);
    fireEvent.change(box, { target: { value: "Attic" } });
    fireEvent.keyDown(box, { key: "Enter" });

    expect(
      await screen.findByText("Could not load your floors."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No floors yet/)).not.toBeInTheDocument();
  });

  it("a search, which does not say that nothing matches", async () => {
    const floor = await placeRepository.createFloor("Attic");
    await addSweptItems(floor.id, [{ name: "Torch" }]);
    const spy = vi.spyOn(itemRepository, "all").mockImplementation(broken);
    at("/search", "/search", <SearchScreen />);
    fireEvent.change(screen.getByPlaceholderText(/^Search by name/), {
      target: { value: "torch" },
    });

    expect(
      await screen.findByText("Could not load the search results."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing matches/)).not.toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(await screen.findByText("Torch")).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("a failed search does not keep another search's hits", async () => {
    const floor = await placeRepository.createFloor("Attic");
    await addSweptItems(floor.id, [{ name: "Torch" }]);
    at("/search", "/search", <SearchScreen />);
    const box = screen.getByPlaceholderText(/^Search by name/);
    fireEvent.change(box, { target: { value: "torch" } });
    await screen.findByText("Torch");

    vi.spyOn(itemRepository, "all").mockImplementation(broken);
    fireEvent.change(box, { target: { value: "rope" } });

    expect(
      await screen.findByText("Could not load the search results."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Torch")).not.toBeInTheDocument();
  });

  it("the places and people an item can be verified with", async () => {
    const floor = await placeRepository.createFloor("Attic");
    await addSweptItems(floor.id, [{ name: "Torch" }]);
    await personRepository.create("Ada");
    const spy = vi.spyOn(personRepository, "all").mockImplementation(broken);
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);

    expect(
      await screen.findByText("Could not load people and places."),
    ).toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(await screen.findByRole("option", { name: "Ada" })).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("the trips list, with no claim that there are no trips", async () => {
    await seedTrip();
    const spy = vi
      .spyOn(tripRepository, "allByDate")
      .mockImplementation(broken);
    at("/trips", "/trips", <TripsHome />);

    expect(
      await screen.findByText("Could not load your trips."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No trips yet/)).not.toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(await screen.findByText("Lakes")).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("People & Notes", async () => {
    await personRepository.create("Ada");
    const spy = vi.spyOn(personRepository, "all").mockImplementation(broken);
    at("/people", "/people", <PeopleScreen />);

    expect(
      await screen.findByText("Could not load your people and notes."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("No household members yet."),
    ).not.toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(
      await screen.findByRole("heading", { name: "Ada" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it("the choices for a new trip", async () => {
    await personRepository.create("Ada");
    const spy = vi.spyOn(personRepository, "all").mockImplementation(broken);
    at("/trips/new", "/trips/new", <NewTripScreen />);

    expect(
      await screen.findByText("Could not load your travellers and past trips."),
    ).toBeInTheDocument();

    spy.mockRestore();
    fireEvent.click(tryAgain());
    expect(
      await screen.findByRole("checkbox", { name: "Ada" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });
});

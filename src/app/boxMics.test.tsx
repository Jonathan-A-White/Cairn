import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { installMic, type MicFake } from "voice-kit/testing/mic";
import { resetDb } from "../test/reset";
import { FORM_TALK_QUESTION_MAX } from "../bridge/formTalk";
import { personRepository } from "../shared/data/personRepository";
import { placeRepository } from "../contexts/inventory/data/placeRepository";
import { itemRepository } from "../contexts/inventory/data/itemRepository";
import { InventoryHome } from "../contexts/inventory/features/InventoryHome";
import { PlaceScreen } from "../contexts/inventory/features/PlaceScreen";
import { SearchScreen } from "../contexts/inventory/features/SearchScreen";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { travelNoteRepository } from "../contexts/trips/data/travelNoteRepository";
import { NewTripScreen } from "../contexts/trips/features/NewTripScreen";
import { PeopleScreen } from "../contexts/trips/features/PeopleScreen";
import { TripScreen } from "../contexts/trips/features/TripScreen";
import { SettingsScreen } from "./SettingsScreen";

/** What the fake microphone's clip says, as the recogniser hears it word by word. */
const HEARD = "Please read me the first chapter";
const WAIT = { timeout: 8000 };

let mic: MicFake | undefined;

beforeEach(async () => {
  localStorage.clear();
  await resetDb();
});
afterEach(() => {
  cleanup();
  mic?.uninstall();
  mic = undefined;
  vi.restoreAllMocks();
});

const withSpeech = () => {
  mic = installMic(window);
};

/** The names of every microphone on the screen, in order. */
const mics = () =>
  screen
    .queryAllByRole("button", { name: /^Hold to talk/ })
    .map((b) => b.getAttribute("aria-label"));

const micFor = (name: string) =>
  screen.getByRole("button", { name: `Hold to talk: ${name}` });

function hold(name: string) {
  fireEvent.pointerDown(micFor(name));
}
function release(name: string) {
  fireEvent.pointerUp(micFor(name), { clientX: 10, clientY: 10 });
}

/** Holds the box's mic until the whole clip is in the box, then lets go. */
async function dictate(name: string, box: HTMLElement, expected: string) {
  hold(name);
  await waitFor(() => expect(box).toHaveValue(expected), WAIT);
  release(name);
  await waitFor(() =>
    expect(micFor(name)).toHaveAttribute("data-state", "idle"),
  );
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

const tripScreen = (tripId: string) =>
  at(`/trips/${tripId}`, "/trips/:tripId", <TripScreen />);

const placeScreen = (placeId: string) =>
  at(`/place/${placeId}`, "/place/:placeId", <PlaceScreen />);

const pastePlan = () =>
  fireEvent.change(screen.getByPlaceholderText("Paste the Trip Plan JSON"), {
    target: {
      value: JSON.stringify({
        schemaVersion: "1.0",
        responseType: "trip-plan",
        packingList: [{ item: "Tent" }, { item: "Stove" }],
        sections: [],
      }),
    },
  });

const pasteSweep = () =>
  fireEvent.change(screen.getByPlaceholderText("Paste the Sweep Result JSON"), {
    target: {
      value: JSON.stringify({
        schemaVersion: "1.0",
        responseType: "sweep-result",
        placeName: "Attic",
        items: [{ name: "Torch" }],
      }),
    },
  });

describe("every free-text box has a microphone", () => {
  beforeEach(withSpeech);

  it("the floor box on the Home Tree", () => {
    render(
      <MemoryRouter>
        <InventoryHome />
      </MemoryRouter>,
    );
    expect(mics()).toEqual(["Hold to talk: Floor name"]);
  });

  it("the place, item, sweep hint and swept item boxes, not the paste box", async () => {
    const floor = await placeRepository.createFloor("Attic");
    placeScreen(floor.id);
    await screen.findByPlaceholderText("Add a room");
    expect(mics()).toEqual([
      "Hold to talk: Room name",
      "Hold to talk: Item name",
      "Hold to talk: Sweep hint",
    ]);
    pasteSweep();
    expect(mics()).toContain("Hold to talk: Item 1 name");
    expect(mics()).toHaveLength(4);
  });

  it("the person, household note, profile and person note boxes, not the date", async () => {
    await personRepository.create("Ada");
    render(<PeopleScreen />);
    await screen.findByText("Notes about Ada");
    expect(mics()).toEqual([
      "Hold to talk: Name",
      "Hold to talk: Dietary needs for Ada",
      "Hold to talk: Packing quirks for Ada",
      "Hold to talk: Note about Ada",
      "Hold to talk: Household note",
    ]);
  });

  it("the destination, trip kind and tutor answer boxes, not the dates", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NewTripScreen
          askTutor={async () => ({ answer: "Where to?", form_ask: "destination" })}
        />
      </MemoryRouter>,
    );
    expect(mics()).toEqual([
      "Hold to talk: Destination",
      "Hold to talk: Trip kind",
    ]);
    await user.click(screen.getByRole("button", { name: "Let the tutor do it" }));
    await screen.findByText("Where to?");
    expect(mics()).toContain("Hold to talk: Your answer");
    expect(mics()).toHaveLength(3);
  });

  it("the debrief answers and the packing items, not the paste box", async () => {
    const trip = await seedTrip();
    tripScreen(trip.id);
    await screen.findByText("Debrief");
    expect(mics()).toEqual([
      "Hold to talk: What worked?",
      "Hold to talk: What was missing?",
      "Hold to talk: What to remember next time?",
    ]);
    pastePlan();
    expect(mics()).toContain("Hold to talk: Packing item 1");
    expect(mics()).toContain("Hold to talk: Packing item 2");
    expect(mics()).toHaveLength(5);
  });

  it("search and settings have none", () => {
    render(
      <MemoryRouter>
        <SearchScreen />
        <SettingsScreen />
      </MemoryRouter>,
    );
    expect(mics()).toEqual([]);
  });
});

describe("a hold puts the words in the box", () => {
  beforeEach(withSpeech);

  it("shows them as he speaks, after what the box holds, and saves only on Add", async () => {
    const user = userEvent.setup();
    render(<PeopleScreen />);
    const box = screen.getByPlaceholderText("Add a household note");
    await user.type(box, "Bring");

    hold("Household note");
    // part way through the clip: the first words are in the box, the finger still down
    await waitFor(() => expect((box as HTMLInputElement).value).toMatch(/^Bring Please/), WAIT);
    expect(micFor("Household note")).toHaveAttribute("data-state", "listening");
    await waitFor(() => expect(box).toHaveValue(`Bring ${HEARD}`), WAIT);
    release("Household note");
    await waitFor(() =>
      expect(micFor("Household note")).toHaveAttribute("data-state", "idle"),
    );
    expect(box).toHaveValue(`Bring ${HEARD}`);
    expect(await travelNoteRepository.all()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(async () =>
      expect((await travelNoteRepository.all()).map((n) => n.text)).toEqual([
        `Bring ${HEARD}`,
      ]),
    );
  }, 20000);

  it("adds to a debrief answer and saves only on Save Debrief", async () => {
    const user = userEvent.setup();
    const trip = await seedTrip();
    tripScreen(trip.id);
    await screen.findByText("Debrief");
    const box = screen.getAllByRole("textbox")[1];
    await dictate("What worked?", box, HEARD);
    expect(await travelNoteRepository.all()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Save Debrief" }));
    await waitFor(async () =>
      expect((await travelNoteRepository.all()).map((n) => n.text)).toEqual([HEARD]),
    );
  }, 20000);

  it("fills an item name, added only on Add", async () => {
    const floor = await placeRepository.createFloor("Attic");
    placeScreen(floor.id);
    const box = await screen.findByPlaceholderText("Add an item (rapid Sweep — stays here)");
    await dictate("Item name", box, HEARD);
    expect(await itemRepository.all()).toEqual([]);
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(async () =>
      expect((await itemRepository.all()).map((i) => i.name)).toEqual([HEARD]),
    );
  }, 20000);

  it("keeps the tutor's answer within its limit, and sends it only on Reply", async () => {
    const user = userEvent.setup();
    const ask = vi.fn(async () => ({ answer: "Where to?", form_ask: "destination" }));
    render(
      <MemoryRouter>
        <NewTripScreen askTutor={ask} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Let the tutor do it" }));
    await screen.findByText("Where to?");
    const box = screen.getByLabelText("Your answer");
    const nearly = "a".repeat(FORM_TALK_QUESTION_MAX - 4);
    fireEvent.change(box, { target: { value: nearly } });
    await dictate("Your answer", box, `${nearly} Ple`);
    expect(ask).toHaveBeenCalledTimes(1);
  }, 20000);
});

describe("a phone with no speech support", () => {
  it("shows no microphone, and each box works as before", async () => {
    const user = userEvent.setup();
    const trip = await seedTrip();
    const floor = await placeRepository.createFloor("Attic");

    const people = render(<PeopleScreen />);
    await screen.findByText("Notes about Ada");
    expect(mics()).toEqual([]);
    await user.type(screen.getByPlaceholderText("Add a household note"), "Typed note{Enter}");
    await waitFor(async () =>
      expect((await travelNoteRepository.all()).map((n) => n.text)).toEqual(["Typed note"]),
    );
    people.unmount();

    const place = placeScreen(floor.id);
    await screen.findByPlaceholderText("Add a room");
    pasteSweep();
    expect(mics()).toEqual([]);
    place.unmount();

    const tripView = tripScreen(trip.id);
    await screen.findByText("Debrief");
    pastePlan();
    expect(mics()).toEqual([]);
    tripView.unmount();

    render(
      <MemoryRouter>
        <NewTripScreen askTutor={async () => ({ answer: "Where to?", form_ask: "destination" })} />
        <InventoryHome />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Let the tutor do it" }));
    await screen.findByText("Where to?");
    expect(mics()).toEqual([]);
  });
});

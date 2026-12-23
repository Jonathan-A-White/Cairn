import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dexie from "dexie";
import { resetDb } from "../test/reset";
import { personRepository } from "../shared/data/personRepository";
import { placeRepository } from "../contexts/inventory/data/placeRepository";
import { itemRepository } from "../contexts/inventory/data/itemRepository";
import { InventoryHome } from "../contexts/inventory/features/InventoryHome";
import { PlaceScreen } from "../contexts/inventory/features/PlaceScreen";
import { travelNoteRepository } from "../contexts/trips/data/travelNoteRepository";
import { PeopleScreen } from "../contexts/trips/features/PeopleScreen";
import * as debriefCore from "../contexts/trips/core/debrief";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripPlanRepository } from "../contexts/trips/data/tripPlanRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { NewTripScreen } from "../contexts/trips/features/NewTripScreen";
import { TripScreen } from "../contexts/trips/features/TripScreen";
import * as file from "../bridge/file";

beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Long enough for the save to finish and the screen to be read again. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 100)));

/**
 * Holds `repository[method]` back until `end()`, then lets the real write happen;
 * `fail()` rejects it instead. A write may sit inside a transaction, which
 * `Dexie.waitFor` keeps open meanwhile.
 */
function holdWrite<R extends object>(repository: R, method: keyof R & string) {
  const target = repository as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  const real = target[method].bind(target);
  let end = () => {};
  let fail = () => {};
  const gate = new Promise<void>((resolve, reject) => {
    end = resolve;
    fail = () => reject(new Error("the disk is full"));
  });
  const write: MockInstance = vi.spyOn(target, method).mockImplementation(async (...args) => {
    await Dexie.waitFor(gate);
    return real(...args);
  });
  return { write, end: () => end(), fail: () => fail() };
}

async function placeScreen() {
  const floor = await placeRepository.createFloor("Attic");
  render(
    <MemoryRouter initialEntries={[`/place/${floor.id}`]}>
      <Routes>
        <Route path="/place/:placeId" element={<PlaceScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

const enter = (box: HTMLElement) => fireEvent.keyDown(box, { key: "Enter" });

const BOXES = [
  {
    box: "Add a floor",
    open: async () => {
      render(
        <MemoryRouter>
          <InventoryHome />
        </MemoryRouter>,
      );
    },
    find: () => screen.findByPlaceholderText(/Add a floor/),
    send: enter,
    hold: () => holdWrite(placeRepository, "createFloor"),
  },
  {
    box: "Add a room",
    open: placeScreen,
    find: () => screen.findByPlaceholderText("Add a room"),
    send: enter,
    hold: () => holdWrite(placeRepository, "createRoom"),
  },
  {
    box: "Add an item",
    open: placeScreen,
    find: () => screen.findByPlaceholderText(/Add an item/),
    send: enter,
    hold: () => holdWrite(itemRepository, "create"),
  },
  {
    box: "Name of a household member",
    open: async () => void render(<PeopleScreen />),
    find: () => screen.findByPlaceholderText("Name"),
    send: () => fireEvent.click(screen.getByRole("button", { name: "Add person" })),
    hold: () => holdWrite(personRepository, "create"),
  },
  {
    box: "Add a household note",
    open: async () => void render(<PeopleScreen />),
    find: () => screen.findByPlaceholderText("Add a household note"),
    send: enter,
    hold: () => holdWrite(travelNoteRepository, "create"),
  },
  {
    box: "Add a note about a person",
    open: async () => {
      await personRepository.create("Ada");
      render(<PeopleScreen />);
    },
    find: () => screen.findByPlaceholderText("Add a note"),
    send: enter,
    hold: () => holdWrite(travelNoteRepository, "create"),
  },
];

describe.each(BOXES)("$box, while its save is running", ({ open, find, send, hold }) => {
  async function saving() {
    await open();
    const box = await find();
    const held = hold();
    fireEvent.change(box, { target: { value: "Saved words" } });
    send(box);
    await waitFor(() => expect(held.write).toHaveBeenCalled());
    return { box, ...held };
  }

  it("keeps the words typed meanwhile, and saves the first ones once", async () => {
    const { box, write, end } = await saving();
    fireEvent.change(box, { target: { value: "Newer words" } });

    end();
    await settle();

    expect(box).toHaveValue("Newer words");
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]).toContain("Saved words");
  });

  it("empties the box when nothing more was typed", async () => {
    const { box, write, end } = await saving();

    end();

    await waitFor(() => expect(box).toHaveValue(""));
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe("Birthdate of a household member, while the save is running", () => {
  it("keeps a date picked meanwhile", async () => {
    render(<PeopleScreen />);
    const name = await screen.findByPlaceholderText("Name");
    const date = screen.getByLabelText("Birthdate (optional)");
    const { write, end } = holdWrite(personRepository, "create");
    fireEvent.change(name, { target: { value: "Ada" } });
    fireEvent.change(date, { target: { value: "2001-02-03" } });
    fireEvent.click(screen.getByRole("button", { name: "Add person" }));
    await waitFor(() => expect(write).toHaveBeenCalled());

    fireEvent.change(date, { target: { value: "2004-05-06" } });
    end();
    await settle();

    expect(date).toHaveValue("2004-05-06");
    expect(name).toHaveValue("");
  });
});

const pasted = (items: object) => JSON.stringify({ schemaVersion: "1.0", ...items });

const sweepResult = pasted({
  responseType: "sweep-result",
  placeName: "Attic",
  items: [{ name: "Kettle" }],
});

describe("Add to a place, while the sweep's save is running", () => {
  async function saving() {
    await placeScreen();
    const paste = await screen.findByPlaceholderText("Paste the Sweep Result JSON");
    fireEvent.change(paste, { target: { value: sweepResult } });
    const held = holdWrite(itemRepository, "create");
    fireEvent.click(screen.getByRole("button", { name: "Add to Attic" }));
    await waitFor(() => expect(held.write).toHaveBeenCalled());
    return held;
  }

  it("keeps a list edited meanwhile, and the paste box", async () => {
    const { end } = await saving();
    fireEvent.change(screen.getByDisplayValue("Kettle"), { target: { value: "Teapot" } });

    end();
    await settle();

    expect(screen.getByDisplayValue("Teapot")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Paste the Sweep Result JSON")).toHaveValue(sweepResult);
  });

  it("shuts the list and empties the paste box when nothing was edited", async () => {
    const { end } = await saving();

    end();
    await settle();

    expect(screen.queryByRole("button", { name: "Add to Attic" })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Paste the Sweep Result JSON")).toHaveValue("");
  });
});

async function newTrip(endDate: string, travellerIds: string[] = []) {
  const destination = await destinationRepository.findOrCreate("Lakes");
  const kind = await tripKindRepository.findOrCreate("camping");
  return tripRepository.create({
    destinationId: destination.id,
    kind: kind.id,
    startDate: "2000-01-01",
    endDate,
    travellerIds,
  });
}

async function tripScreen(endDate: string) {
  const trip = await newTrip(endDate);
  render(
    <MemoryRouter initialEntries={[`/trips/${trip.id}`]}>
      <Routes>
        <Route path="/trips/:tripId" element={<TripScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

const tripPlan = (item: string) =>
  pasted({ responseType: "trip-plan", packingList: [{ item }], sections: [] });

describe("Save plan, while its save is running", () => {
  async function saving() {
    await tripScreen("2030-01-02");
    const paste = await screen.findByPlaceholderText("Paste the Trip Plan JSON");
    fireEvent.change(paste, { target: { value: tripPlan("Tent") } });
    const held = holdWrite(tripPlanRepository, "save");
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(held.write).toHaveBeenCalled());
    return { paste, ...held };
  }

  it("keeps a second plan read in meanwhile, and the paste box", async () => {
    const { paste, end } = await saving();
    fireEvent.change(paste, { target: { value: tripPlan("Stove") } });

    end();
    await settle();

    expect(screen.getByDisplayValue("Stove")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Paste the Trip Plan JSON")).toHaveValue(tripPlan("Stove"));
  });

  it("shuts the list and empties the paste box when nothing came in", async () => {
    const { end } = await saving();

    end();
    await settle();

    expect(screen.queryByRole("button", { name: "Save plan" })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Paste the Trip Plan JSON")).toHaveValue("");
  });
});

describe("The Debrief, while its save is running", () => {
  const boxes = () => screen.getAllByRole("textbox").filter((b) => b.getAttribute("rows") === "2");
  const choices = () => screen.getAllByRole("combobox", { name: "Note scope" });

  async function saving() {
    await tripScreen("2000-01-02");
    await screen.findByText("What worked?");
    boxes().forEach((box, i) => fireEvent.change(box, { target: { value: `Answer ${i}` } }));
    const held = holdWrite(debriefCore, "completeDebrief");
    fireEvent.click(screen.getByRole("button", { name: "Save Debrief" }));
    await waitFor(() => expect(held.write).toHaveBeenCalled());
    return held;
  }

  it("disables its boxes and choices until the save ends", async () => {
    const { end } = await saving();

    expect(boxes()).toHaveLength(3);
    [...boxes(), ...choices()].forEach((control) => expect(control).toBeDisabled());

    end();
    await screen.findByText(/This trip has been debriefed/);
  });

  it("enables them again when the save fails, with the words still there", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { fail } = await saving();
    boxes().forEach((box) => expect(box).toBeDisabled());

    fail();
    await screen.findByRole("alert");

    [...boxes(), ...choices()].forEach((control) => expect(control).toBeEnabled());
    boxes().forEach((box, i) => expect(box).toHaveValue(`Answer ${i}`));
  });

  it("stays disabled once saved, until the Trip is read again", async () => {
    const { end } = await saving();
    const reload = vi
      .spyOn(tripRepository, "get")
      .mockReturnValue(new Promise<never>(() => {}) as never);

    end();
    await waitFor(() => expect(reload).toHaveBeenCalled());
    await settle();

    boxes().forEach((box) => expect(box).toBeDisabled());
  });
});

describe("New trip, while its save is running", () => {
  async function saving() {
    const ada = await personRepository.create("Ada");
    render(
      <MemoryRouter>
        <NewTripScreen />
      </MemoryRouter>,
    );
    const traveller = await screen.findByRole("checkbox", { name: "Ada" });
    const controls = [
      screen.getByLabelText("Destination"),
      screen.getByLabelText("Trip kind"),
      screen.getByLabelText("Start"),
      screen.getByLabelText("End"),
    ];
    const words = ["Lakes", "camping", "2030-01-01", "2030-01-02"];
    controls.forEach((box, i) => fireEvent.change(box, { target: { value: words[i] } }));
    fireEvent.click(traveller);
    const held = holdWrite(tripRepository, "create");
    fireEvent.click(screen.getByRole("button", { name: "Create trip" }));
    await waitFor(() => expect(held.write).toHaveBeenCalled());
    return { ada, controls, words, traveller, ...held };
  }

  it("disables its boxes and choices, and enables them again when the save fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { controls, words, traveller, fail } = await saving();

    [...controls, traveller].forEach((control) => expect(control).toBeDisabled());

    fail();
    await screen.findByRole("alert");

    [...controls, traveller].forEach((control) => expect(control).toBeEnabled());
    controls.forEach((box, i) => expect(box).toHaveValue(words[i]));
    expect(traveller).toBeChecked();
  });
});

describe("Export Sweep Request", () => {
  it("says so when it cannot be exported, until an export works", async () => {
    const download = vi.spyOn(file, "downloadJson").mockImplementation(() => {
      throw new Error("no room");
    });
    await placeScreen();
    const button = await screen.findByRole("button", { name: "Export Sweep Request" });

    fireEvent.click(button);
    expect(screen.getByText("Could not export the sweep request.")).toBeInTheDocument();

    download.mockImplementation(() => {});
    fireEvent.click(button);
    expect(screen.queryByText("Could not export the sweep request.")).not.toBeInTheDocument();
  });
});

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
 * Holds `repository[method]` back until `end()`, then lets the real write happen.
 * A write may sit inside a transaction, which `Dexie.waitFor` keeps open meanwhile.
 */
function holdWrite<R extends object>(repository: R, method: keyof R & string) {
  const target = repository as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  const real = target[method].bind(target);
  let end = () => {};
  const gate = new Promise<void>((r) => (end = r));
  const write: MockInstance = vi.spyOn(target, method).mockImplementation(async (...args) => {
    await Dexie.waitFor(gate);
    return real(...args);
  });
  return { write, end: () => end() };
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

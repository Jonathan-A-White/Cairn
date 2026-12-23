import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { resetDb } from "../test/reset";
import { personRepository } from "../shared/data/personRepository";
import { debriefRepository } from "../contexts/trips/data/debriefRepository";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { travelNoteRepository } from "../contexts/trips/data/travelNoteRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { PeopleScreen } from "../contexts/trips/features/PeopleScreen";
import { TripScreen } from "../contexts/trips/features/TripScreen";

beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ANSWERS = ["The big tent", "A torch", "Leave earlier"];
const DEBRIEFED = /This trip has been debriefed/;

/** Long enough for a second save, had one started, to finish writing. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 100)));

async function debriefScreen() {
  const person = await personRepository.create("Ada");
  const destination = await destinationRepository.findOrCreate("Lakes");
  const kind = await tripKindRepository.findOrCreate("camping");
  const trip = await tripRepository.create({
    destinationId: destination.id,
    kind: kind.id,
    startDate: "2000-01-01",
    endDate: "2000-01-02",
    travellerIds: [person.id],
  });
  render(
    <MemoryRouter initialEntries={[`/trips/${trip.id}`]}>
      <Routes>
        <Route path="/trips/:tripId" element={<TripScreen />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByText("What worked?");
  answerBoxes().forEach((box, i) =>
    fireEvent.change(box, { target: { value: ANSWERS[i] } }),
  );
  return trip;
}

const answerBoxes = () =>
  ["What worked?", "What was missing?", "What to remember next time?"].map(
    (prompt) =>
      screen.getByText(prompt).parentElement!.querySelector("textarea")!,
  );

const saveDebrief = () => screen.getByRole("button", { name: "Save Debrief" });

const noteTexts = async () =>
  (await travelNoteRepository.all()).map((n) => n.text).sort();

describe("a save that is running is not started again", () => {
  it("two taps on Save Debrief leave one Travel Note per answer", async () => {
    await debriefScreen();
    const button = saveDebrief();

    // Both in one tick: no redraw, and no wait, between them.
    act(() => {
      button.click();
      button.click();
    });
    await screen.findByText(DEBRIEFED);
    await settle();

    expect(await noteTexts()).toEqual([...ANSWERS].sort());
    expect(await debriefRepository.all()).toHaveLength(1);
  });

  it("a failed Debrief keeps the answers, and a second try saves them once", async () => {
    await debriefScreen();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    // The last write fails, after the three notes have been put.
    const record = vi
      .spyOn(debriefRepository, "record")
      .mockRejectedValueOnce(new Error("the disk is full"));

    fireEvent.click(saveDebrief());
    await waitFor(() => expect(logged).toHaveBeenCalled());
    await settle();

    expect(record).toHaveBeenCalledTimes(1);
    expect(answerBoxes().map((box) => box.value)).toEqual(ANSWERS);

    fireEvent.click(saveDebrief());
    await screen.findByText(DEBRIEFED);
    await settle();

    expect(await noteTexts()).toEqual([...ANSWERS].sort());
    expect(await debriefRepository.all()).toHaveLength(1);
  });

  it("a tap after the save, before the Trip is read again, saves nothing", async () => {
    await debriefScreen();
    const reload = vi
      .spyOn(tripRepository, "get")
      .mockReturnValue(new Promise<never>(() => {}) as never);

    fireEvent.click(saveDebrief());
    await waitFor(() => expect(reload).toHaveBeenCalled());
    fireEvent.click(saveDebrief());
    await settle();

    expect(await noteTexts()).toEqual([...ANSWERS].sort());
    expect(await debriefRepository.all()).toHaveLength(1);
  });

  it("Enter twice at once in Add a note under a person leaves one note", async () => {
    const ada = await personRepository.create("Ada");
    render(<PeopleScreen />);
    const box = await screen.findByPlaceholderText("Add a note");
    fireEvent.change(box, { target: { value: "Hates early starts" } });

    act(() => {
      fireEvent.keyDown(box, { key: "Enter" });
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await waitFor(() => expect(box).toHaveValue(""));
    await settle();

    expect(
      (await travelNoteRepository.byScope("person", ada.id)).map((n) => n.text),
    ).toEqual(["Hates early starts"]);
  });
});

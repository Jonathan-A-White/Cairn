import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { resetDb } from "../test/reset";
import { placeRepository } from "../contexts/inventory/data/placeRepository";
import { PlaceScreen } from "../contexts/inventory/features/PlaceScreen";
import { destinationRepository } from "../contexts/trips/data/destinationRepository";
import { tripKindRepository } from "../contexts/trips/data/tripKindRepository";
import { tripRepository } from "../contexts/trips/data/tripRepository";
import { TripScreen } from "../contexts/trips/features/TripScreen";

beforeEach(resetDb);
afterEach(cleanup);

function at(path: string, route: string, element: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Picks, by the named control's file input, a file that will not be read. */
function pickUnreadable(input: HTMLInputElement) {
  const file = new File(["{}"], "gone.json", { type: "application/json" });
  file.text = () => Promise.reject(new Error("the file is gone"));
  fireEvent.change(input, { target: { files: [file] } });
}

describe("a chosen file that cannot be read says so", () => {
  it("Import Trip Plan", async () => {
    const destination = await destinationRepository.findOrCreate("Lakes");
    const kind = await tripKindRepository.findOrCreate("camping");
    const trip = await tripRepository.create({
      destinationId: destination.id,
      kind: kind.id,
      startDate: "2030-01-01",
      endDate: "2030-01-02",
      travellerIds: [],
    });
    at(`/trips/${trip.id}`, "/trips/:tripId", <TripScreen />);
    const label = (await screen.findByText("Import Trip Plan")).closest("label")!;

    pickUnreadable(label.querySelector("input")!);

    expect(await screen.findByText("Could not read that file.")).toBeInTheDocument();
  });

  it("Import Sweep Result", async () => {
    const floor = await placeRepository.createFloor("Attic");
    at(`/place/${floor.id}`, "/place/:placeId", <PlaceScreen />);
    const button = await screen.findByRole("button", { name: "Import Sweep Result" });

    pickUnreadable(button.parentElement!.querySelector<HTMLInputElement>('input[type="file"]')!);

    expect(await screen.findByText("Could not read that file.")).toBeInTheDocument();
  });
});

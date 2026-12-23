import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { SettingsScreen } from "./SettingsScreen";
import { readSweepGrind, SWEEP_GRIND_KEY } from "../bridge/sweepGrind";
import * as snapshot from "../shared/data/snapshot";
import * as file from "../bridge/file";
import { resetDb } from "../test/reset";

beforeEach(async () => {
  localStorage.clear();
  await resetDb();
});
afterEach(() => vi.restoreAllMocks());

describe("Settings: Photo sweeps", () => {
  it("shows Sonnet and Low, and reads them, when nothing is stored", () => {
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    expect(screen.getByText("Photo sweeps")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Used for each photo sent to the factory. Higher costs more fuel.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue("sonnet");
    expect(screen.getByLabelText("Effort")).toHaveValue("low");
    expect(readSweepGrind()).toEqual({ model: "sonnet", effort: "low" });
  });

  it("keeps Opus and High on the device across a fresh render", async () => {
    const user = userEvent.setup();
    const first = render(<SettingsScreen />, { wrapper: MemoryRouter });
    await user.selectOptions(screen.getByLabelText("Model"), "opus");
    await user.selectOptions(screen.getByLabelText("Effort"), "high");
    first.unmount();

    render(<SettingsScreen />, { wrapper: MemoryRouter });
    expect(screen.getByLabelText("Model")).toHaveValue("opus");
    expect(screen.getByLabelText("Effort")).toHaveValue("high");
    expect(readSweepGrind()).toEqual({ model: "opus", effort: "high" });
    expect(localStorage.getItem(SWEEP_GRIND_KEY)).toBe(
      '{"model":"opus","effort":"high"}',
    );
    expect(SWEEP_GRIND_KEY).toBe("cairn.sweep.grind");
  });

  it("offers the three models and the three efforts", () => {
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    const options = (label: string) =>
      Array.from(
        (screen.getByLabelText(label) as HTMLSelectElement).options,
      ).map((o) => o.textContent);
    expect(options("Model")).toEqual(["Haiku", "Sonnet", "Opus"]);
    expect(options("Effort")).toEqual(["Low", "Medium", "High"]);
  });
});

describe("Settings: a setting that is not kept", () => {
  it("says so, reads as before, and clears once a choice is kept", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("the quota is exceeded");
    });

    await user.selectOptions(screen.getByLabelText("Model"), "opus");

    expect(await screen.findByText("Not saved. Try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue("sonnet");

    await user.selectOptions(screen.getByLabelText("Model"), "haiku");

    expect(screen.queryByText("Not saved. Try again.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue("haiku");
    expect(readSweepGrind().model).toBe("haiku");
  });
});

describe("Settings: Export snapshot", () => {
  it("says so when it fails, and drops the old 'Snapshot exported.'", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(file, "downloadJson").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    const button = screen.getByRole("button", { name: "Export snapshot" });
    await user.click(button);
    expect(await screen.findByText("Snapshot exported.")).toBeInTheDocument();
    vi.spyOn(snapshot, "exportSnapshot").mockRejectedValueOnce(new Error("the database is closed"));

    await user.click(button);

    expect(await screen.findByText("Could not export the snapshot.")).toBeInTheDocument();
    expect(screen.queryByText("Snapshot exported.")).not.toBeInTheDocument();
  });
});

describe("readSweepGrind", () => {
  it.each([
    ["not JSON", "{{nope"],
    ["a string", '"opus"'],
    ["null", "null"],
    ["unknown values", '{"model":"gpt","effort":"max"}'],
    ["wrong types", '{"model":1,"effort":2}'],
  ])("reads the defaults when the key holds %s", (_name, raw) => {
    localStorage.setItem(SWEEP_GRIND_KEY, raw);
    expect(readSweepGrind()).toEqual({ model: "sonnet", effort: "low" });
  });

  it("keeps a valid half and defaults the other", () => {
    localStorage.setItem(SWEEP_GRIND_KEY, '{"model":"haiku","effort":"x"}');
    expect(readSweepGrind()).toEqual({ model: "haiku", effort: "low" });
  });
});

describe("sweep grind is not in a snapshot", () => {
  it("exports neither the model nor the effort", async () => {
    const user = userEvent.setup();
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    await user.selectOptions(screen.getByLabelText("Model"), "opus");
    await user.selectOptions(screen.getByLabelText("Effort"), "high");
    const json = await snapshot.exportSnapshotJson();
    expect(json).not.toContain("opus");
    expect(json).not.toContain("effort");
    expect(json).not.toContain("cairn.sweep.grind");
  });
});

describe("Settings: build stamp", () => {
  it("shows 'v<version> · <UTC time>Z · <commit>' under About", () => {
    render(<SettingsScreen />, { wrapper: MemoryRouter });
    expect(screen.getByTestId("build-version")).toHaveTextContent(
      /^v\d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2} \d{2}:\d{2}Z · ([0-9a-f]{7,}|dev)$/,
    );
    expect(screen.getByTestId("build-version")).toHaveTextContent(
      `v${__APP_VERSION__}`,
    );
  });
});

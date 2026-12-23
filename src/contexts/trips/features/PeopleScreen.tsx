import { useState } from "react";
import {
  Button,
  Card,
  EmptyHint,
  LoadError,
  NotSaved,
  Screen,
  SpokenInput,
  TextInput,
} from "../../../app/ui";
import { useAsync } from "../../../app/useAsync";
import { emptyIfStill, useSaveGuard } from "../../../app/useSaveGuard";
import { personRepository } from "../../../shared/data/personRepository";
import { travellerProfileRepository } from "../data/travellerProfileRepository";
import { travelNoteRepository } from "../data/travelNoteRepository";
import type { Person } from "../../../shared/contracts/person";
import type { TravelNote, TravellerProfile } from "../contracts/types";

async function loadPeople() {
  const [persons, profiles, household, allNotes] = await Promise.all([
    personRepository.all(),
    travellerProfileRepository.all(),
    travelNoteRepository.byScope("household", null),
    travelNoteRepository.all(),
  ]);
  const profileByPerson = new Map(profiles.map((p) => [p.personId, p]));
  const personNotes = new Map<string, TravelNote[]>();
  for (const note of allNotes) {
    if (note.scopeType === "person" && note.scopeId) {
      const list = personNotes.get(note.scopeId) ?? [];
      list.push(note);
      personNotes.set(note.scopeId, list);
    }
  }
  return { persons, profileByPerson, household, personNotes };
}

export function PeopleScreen() {
  const view = useAsync(loadPeople);
  const [name, setName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [householdNote, setHouseholdNote] = useState("");
  const { guard, notSaved } = useSaveGuard();

  async function addPerson() {
    if (!name.trim()) return;
    await guard(async () => {
      await personRepository.create(name, birthdate || undefined);
      setName(emptyIfStill(name));
      setBirthdate(emptyIfStill(birthdate));
      view.reload();
    }, "person");
  }

  async function addHouseholdNote() {
    if (!householdNote.trim()) return;
    await guard(async () => {
      await travelNoteRepository.create("household", null, householdNote);
      setHouseholdNote(emptyIfStill(householdNote));
      view.reload();
    }, "household-note");
  }

  return (
    <Screen title="People & Notes">
      {view.error && (
        <LoadError what="your people and notes" onRetry={view.reload} />
      )}
      <Card className="mb-4">
        <h2 className="mb-2 font-semibold">Add a household member</h2>
        <div className="space-y-2">
          <SpokenInput
            micLabel="Name"
            placeholder="Name"
            value={name}
            onText={setName}
          />
          <label className="block text-sm text-cairn-dim">
            Birthdate (optional)
            <TextInput
              type="date"
              value={birthdate}
              onChange={(e) => setBirthdate(e.target.value)}
            />
          </label>
          <NotSaved when={notSaved("person")} />
          <Button onClick={addPerson}>Add person</Button>
        </div>
      </Card>

      {!view.error && view.data?.persons.length === 0 && (
        <EmptyHint>No household members yet.</EmptyHint>
      )}

      <div className="space-y-4">
        {view.data?.persons.map((person) => (
          <PersonCard
            key={person.id}
            person={person}
            profile={view.data!.profileByPerson.get(person.id)}
            notes={view.data!.personNotes.get(person.id) ?? []}
            onChange={view.reload}
          />
        ))}
      </div>

      <Card className="mt-6">
        <h2 className="mb-2 font-semibold">Household travel notes</h2>
        <p className="mb-2 text-sm text-cairn-dim">
          Knowledge that applies to every trip; bundled into each Plan Request.
        </p>
        <ul className="mb-2 list-disc pl-5 text-sm text-cairn-ink">
          {view.data?.household.map((n) => <li key={n.id}>{n.text}</li>)}
        </ul>
        <div className="flex items-start gap-2">
          <SpokenInput
            micLabel="Household note"
            placeholder="Add a household note"
            value={householdNote}
            onText={setHouseholdNote}
            onKeyDown={(e) => e.key === "Enter" && addHouseholdNote()}
          />
          <Button onClick={addHouseholdNote}>Add</Button>
        </div>
        <NotSaved when={notSaved("household-note")} className="mt-2" />
      </Card>
    </Screen>
  );
}

function PersonCard({
  person,
  profile,
  notes,
  onChange,
}: {
  person: Person;
  profile: TravellerProfile | undefined;
  notes: TravelNote[];
  onChange: () => void;
}) {
  const [dietary, setDietary] = useState(profile?.dietary ?? "");
  const [quirks, setQuirks] = useState(
    (profile?.packingQuirks ?? []).join(", "),
  );
  const [note, setNote] = useState("");
  const { guard, notSaved } = useSaveGuard();

  async function saveProfile() {
    await guard(async () => {
      await travellerProfileRepository.upsert({
        personId: person.id,
        dietary,
        packingQuirks: quirks.split(",").map((q) => q.trim()).filter(Boolean),
      });
      onChange();
    }, "profile");
  }

  async function addNote() {
    if (!note.trim()) return;
    await guard(async () => {
      await travelNoteRepository.create("person", person.id, note);
      setNote(emptyIfStill(note));
      onChange();
    }, "note");
  }

  return (
    <Card>
      <h3 className="mb-2 font-semibold">{person.name}</h3>
      <div className="space-y-2">
        <SpokenInput
          label="Dietary needs (treated as hard constraints)"
          micLabel={`Dietary needs for ${person.name}`}
          value={dietary}
          onText={setDietary}
          placeholder="e.g. low-FODMAP"
        />
        <SpokenInput
          label="Packing quirks (comma-separated)"
          micLabel={`Packing quirks for ${person.name}`}
          value={quirks}
          onText={setQuirks}
          placeholder="e.g. always forgets a charger"
        />
        <NotSaved when={notSaved("profile")} />
        <Button variant="secondary" onClick={saveProfile}>
          Save profile
        </Button>
      </div>

      <div className="mt-3">
        <span className="text-sm font-medium">Notes about {person.name}</span>
        <ul className="mb-2 list-disc pl-5 text-sm text-cairn-ink">
          {notes.map((n) => <li key={n.id}>{n.text}</li>)}
        </ul>
        <div className="flex items-start gap-2">
          <SpokenInput
            micLabel={`Note about ${person.name}`}
            placeholder="Add a note"
            value={note}
            onText={setNote}
            onKeyDown={(e) => e.key === "Enter" && addNote()}
          />
          <Button onClick={addNote}>Add</Button>
        </div>
        <NotSaved when={notSaved("note")} className="mt-2" />
      </div>
    </Card>
  );
}

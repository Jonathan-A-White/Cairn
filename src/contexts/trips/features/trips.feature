Feature: TripPlanning — turn a decided trip into a structured plan and learn from it

  Scenario: Plan an already-decided trip
    Given a Trip to "Norman's house" for 3 named travellers in "family visit"
    When I export the Plan Request
    Then the file matches plan-request.schema.json and bundles every Travel Note
      whose scope (household, this kind, a traveller, or this destination) applies

  Scenario: Import a plan and pack from it
    When I import a valid Trip Plan file
    Then the Packing List is interactive (check off items, see who each is for)
      and the other sections render as read-only titled prose

  Scenario: Debrief captures knowledge
    Given a Trip whose end date has passed
    When I complete the Debrief (what worked / missing / remember)
    Then each answer is saved as a Travel Note with a confirmable scope

  Scenario: Every free-text box of Trips has a microphone
    Given a phone that can hear speech
    When I open People, New trip, the tutor's panel, a Debrief or a pending Packing List
    Then each free-text box has a microphone to hold
    And the date, checkbox, file and paste-JSON boxes have none

  Scenario: Dictation adds to what the box holds and saves nothing by itself
    Given a household note box already holding "Bring"
    When I hold its microphone and speak
    Then my words appear while I speak, after "Bring"
    And nothing is saved until I tap the box's own "Add"

  Scenario: A dictated Debrief answer
    Given a Trip whose end date has passed
    When I hold the microphone by "What worked?", speak, and tap "Save Debrief"
    Then what I said is saved as a Travel Note

  Scenario: A phone with no speech support
    Given a phone whose browser cannot hear speech
    When I open any form of Trips
    Then no microphone shows and each box works as before

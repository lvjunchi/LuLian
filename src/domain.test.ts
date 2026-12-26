import test from "node:test";
import assert from "node:assert/strict";
import {
  backupJSON,
  backupReminder,
  adjustNumber,
  dayKey,
  doneCount,
  exportCSV,
  freshEntries,
  initialData,
  muscleVolumes,
  newEntry,
  newWorkout,
  parseBackup,
  trainingPeriods,
  validDate,
  volume,
  weekSummary,
  workoutError,
  validateData,
} from "./domain.ts";
import type { AppData, Workout } from "./domain.ts";

function fixture(): { data: AppData; workout: Workout } {
  const data = initialData();
  const workout = newWorkout("胸肩训练", [newEntry(data.exercises[0])]);
  workout.exercises[0].sets = [
    { id: "warm", weight: "20", reps: "10", kind: "warmup", done: true },
    { id: "work", weight: "50", reps: "8", kind: "normal", done: true },
    { id: "planned", weight: "55", reps: "6", kind: "normal", done: false },
  ];
  return { data, workout };
}
test("volume excludes warmups, unfinished sets, bodyweight and assistance", () => {
  const { workout } = fixture();
  assert.equal(volume(workout), 400);
  assert.equal(doneCount(workout), 2);
  workout.exercises.push({
    ...structuredClone(workout.exercises[0]),
    id: "bw",
    mode: "bodyweight",
  });
  workout.exercises.push({
    ...structuredClone(workout.exercises[0]),
    id: "assist",
    mode: "assisted",
  });
  assert.equal(volume(workout), 400);
});
test("reusing training makes independent sets and resets every completion flag", () => {
  const { workout } = fixture();
  const clone = freshEntries(workout.exercises);
  assert.ok(clone[0].sets.every((s) => !s.done));
  assert.notEqual(clone[0].id, workout.exercises[0].id);
  assert.notEqual(clone[0].sets[0].id, workout.exercises[0].sets[0].id);
  clone[0].sets[0].weight = "99";
  assert.equal(workout.exercises[0].sets[0].weight, "20");
});
test("finish requires actual activity and valid input without rejecting zero load", () => {
  const { workout } = fixture();
  workout.exercises[0].sets.forEach((s) => {
    s.done = false;
  });
  assert.ok(workoutError(workout));
  const s = workout.exercises[0].sets[1];
  s.done = true;
  s.weight = "0";
  assert.equal(workoutError(workout), "");
  for (const value of ["-1", "", "NaN", "Infinity"]) {
    s.weight = value;
    assert.ok(workoutError(workout));
  }
  s.weight = "20";
  s.reps = "2.5";
  assert.ok(workoutError(workout));
});
test("full backup roundtrips templates, snapshots, draft, cardio and bodyweights", () => {
  const { data, workout } = fixture();
  data.workouts = [{ ...workout, endedAt: workout.startedAt + 3600000 }];
  data.templates = [
    {
      id: "template",
      name: "推",
      exercises: freshEntries(workout.exercises),
      note: "",
    },
  ];
  data.draft = newWorkout("未完成训练", workout.exercises);
  data.draft.cardio = [{ id: "c", name: "", minutes: "", distance: "" }];
  data.bodyweights = [{ id: "bw", date: dayKey(), kg: "70.5" }];
  assert.deepEqual(parseBackup(backupJSON(data)), data);
});
test("invalid backups are rejected before replacing existing data", () => {
  const { data, workout } = fixture();
  data.workouts = [{ ...workout, endedAt: workout.startedAt + 1000 }];
  const original = structuredClone(data);
  const corruptions = [
    (d: AppData) => {
      (d as { version: number }).version = 4;
    },
    (d: AppData) => {
      d.workouts[0].exercises[0].sets[1].weight = "-20";
    },
    (d: AppData) => {
      d.workouts[0].exercises[0].exerciseId = "missing";
    },
    (d: AppData) => {
      d.workouts.push(structuredClone(d.workouts[0]));
    },
    (d: AppData) => {
      d.workouts[0].endedAt = 0;
    },
    (d: AppData) => {
      d.workouts[0].date = "2026-02-30";
    },
  ];
  for (const corrupt of corruptions) {
    const copy = structuredClone(data);
    corrupt(copy);
    assert.throws(() => parseBackup(backupJSON(copy)));
  }
  assert.throws(() => parseBackup("{broken"));
  assert.throws(() => parseBackup('{"format":"other"}'));
  assert.deepEqual(data, original);
});
test("validation rejects future records, excessive weight and duplicate bodyweight dates", () => {
  const { data, workout } = fixture();
  data.workouts = [{ ...workout, endedAt: workout.startedAt + 1000 }];
  const futureWorkout = structuredClone(data);
  futureWorkout.workouts[0].date = "2999-01-01";
  assert.throws(() => validateData(futureWorkout));
  const futureWeight = structuredClone(data);
  futureWeight.bodyweights = [{ id: "fw", date: "2999-01-01", kg: "70" }];
  assert.throws(() => validateData(futureWeight));
  const heavy = structuredClone(data);
  heavy.bodyweights = [{ id: "heavy", date: dayKey(), kg: "1000.1" }];
  assert.throws(() => validateData(heavy));
  const duplicate = structuredClone(data);
  duplicate.bodyweights = [
    { id: "first", date: dayKey(), kg: "70" },
    { id: "second", date: dayKey(), kg: "71" },
  ];
  assert.throws(() => validateData(duplicate));
  const boundary = structuredClone(data);
  boundary.bodyweights = [{ id: "max", date: dayKey(), kg: "1000" }];
  assert.deepEqual(validateData(boundary).bodyweights, boundary.bodyweights);
});
test("draft may keep an empty date while editing but malformed draft dates are rejected", () => {
  const { data } = fixture();
  const draft = newWorkout("草稿");
  draft.date = "";
  data.draft = draft;
  assert.equal(validateData(data).draft?.date, "");
  assert.equal(parseBackup(backupJSON(data)).draft?.date, "");
  draft.date = "2026-02-30";
  assert.throws(() => validateData(data));
});
test("training trends aggregate weekly and monthly count and volume without future records", () => {
  const { workout } = fixture();
  const workouts = [
    { ...workout, id: "a", date: "2026-01-05" },
    { ...workout, id: "b", date: "2026-01-07" },
    { ...workout, id: "c", date: "2026-01-04" },
    { ...workout, id: "future", date: "2026-01-08" },
    { ...workout, id: "empty", date: "2026-01-06", exercises: [] },
  ];
  const weeks = trainingPeriods(workouts, "week", new Date(2026, 0, 7));
  assert.equal(weeks.length, 8);
  assert.equal(weeks.at(-1)!.start, "2026-01-05");
  assert.equal(weeks.at(-1)!.end, "2026-01-11");
  assert.equal(weeks.at(-1)!.count, 2);
  assert.equal(weeks.at(-1)!.volume, 800);
  assert.equal(weeks.at(-2)!.start, "2025-12-29");
  assert.equal(weeks.at(-2)!.count, 1);
  assert.equal(weeks.at(-2)!.volume, 400);
  const months = trainingPeriods(workouts, "month", new Date(2026, 0, 7));
  assert.equal(months.length, 6);
  assert.equal(months.at(-1)!.start, "2026-01-01");
  assert.equal(months.at(-1)!.count, 3);
  assert.equal(months.at(-1)!.volume, 1200);
});
test("muscle volume only counts completed formal external-load sets", () => {
  const { data, workout } = fixture();
  const back = data.exercises.find((e) => e.name === "高位下拉")!;
  const backEntry = newEntry(back);
  backEntry.sets = [
    { id: "back-set", weight: "60", reps: "10", kind: "normal", done: true },
  ];
  const bodyweight = data.exercises.find((e) => e.mode === "bodyweight")!;
  const bodyweightEntry = newEntry(bodyweight);
  bodyweightEntry.sets = [
    { id: "bw-set", weight: "", reps: "20", kind: "normal", done: true },
  ];
  workout.exercises.push(backEntry, bodyweightEntry);
  assert.deepEqual(muscleVolumes([workout], data.exercises), [
    { muscle: "背部", volume: 600 },
    { muscle: "胸部", volume: 400 },
  ]);
});
test("v2 data without restAlert migrates to version 3 and keeps alert enabled by default", () => {
  const data = initialData();
  const legacy = structuredClone(data) as unknown as {
    version: number;
    settings: Record<string, unknown>;
  };
  legacy.version = 2;
  delete legacy.settings.restAlert;
  assert.equal(validateData(legacy).version, 3);
  assert.equal(validateData(legacy).settings.restAlert, true);
  legacy.settings.restAlert = false;
  assert.equal(validateData(legacy).settings.restAlert, false);
  const invalid = structuredClone(data) as unknown as {
    settings: Record<string, unknown>;
  };
  delete invalid.settings.restAlert;
  assert.throws(() => validateData(invalid));
});
test("CSV keeps planned sets distinguishable and escapes spreadsheet formulas and quotes", () => {
  const { data, workout } = fixture();
  workout.name = '=HYPERLINK("bad")';
  workout.note = "第一行\n第二行";
  data.workouts = [{ ...workout, endedAt: workout.startedAt }];
  const csv = exportCSV(data);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes('""bad""'));
  assert.ok(csv.includes('"否"'));
  assert.ok(csv.includes('"第一行\n第二行"'));
});
test("editing history immediately changes derived totals without mutating templates", () => {
  const { data, workout } = fixture();
  data.templates = [
    {
      id: "t",
      name: "模板",
      exercises: freshEntries(workout.exercises),
      note: "",
    },
  ];
  workout.exercises[0].sets[1].weight = "60";
  assert.equal(volume(workout), 480);
  assert.equal(data.templates[0].exercises[0].sets[1].weight, "50");
});
test("dates reject impossible days and correctly handle leap years", () => {
  assert.ok(validDate("2024-02-29"));
  assert.equal(validDate("2026-02-29"), false);
  assert.equal(validDate("2026-13-01"), false);
  assert.equal(validDate("2026-1-1"), false);
});

test("reusing cardio does not count the previous duration or distance as actual activity", () => {
  const draft = newWorkout(
    "有氧",
    [],
    [{ id: "old", name: "跑步", minutes: "30", distance: "5" }],
  );
  assert.equal(draft.cardio[0].name, "跑步");
  assert.notEqual(draft.cardio[0].id, "old");
  assert.equal(draft.cardio[0].minutes, "");
  assert.equal(draft.cardio[0].distance, "");
  assert.ok(workoutError(draft));
});
test("weekly totals start on Monday and exclude earlier and future dates", () => {
  const { workout } = fixture();
  const workouts = ["2026-01-04", "2026-01-05", "2026-01-07", "2026-01-08"].map(
    (date, i) => ({ ...workout, id: String(i), date }),
  );
  const summary = weekSummary(workouts, new Date(2026, 0, 7));
  assert.equal(summary.weekDays[0], "2026-01-05");
  assert.equal(summary.weekDays[6], "2026-01-11");
  assert.deepEqual(
    summary.week.map((w) => w.date),
    ["2026-01-05", "2026-01-07"],
  );
});

test("numeric steps clamp weight and reps without producing floating point noise or fractional reps", () => {
  assert.equal(adjustNumber("20", 2.5), "22.5");
  assert.equal(adjustNumber("0", -2.5), "0");
  assert.equal(adjustNumber("1", -1, 1), "1");
  assert.equal(adjustNumber("", 1, 1), "1");
  assert.equal(adjustNumber("0.1", 0.2), "0.3");
  assert.equal(adjustNumber("2.5", 1, 1), null);
  assert.equal(adjustNumber("abc", 2.5), null);
});
test("legacy data without reminder metadata is read without losing training records", () => {
  const { data, workout } = fixture();
  data.workouts = [{ ...workout, endedAt: workout.startedAt + 1000 }];
  const legacy = structuredClone(data) as Partial<AppData>;
  delete legacy.backup;
  (legacy as { version: number }).version = 1;
  const restored = validateData(legacy);
  assert.deepEqual(restored.workouts, data.workouts);
  assert.deepEqual(restored.backup, {
    lastExportedAt: null,
    workoutsSinceExport: 1,
    snoozedUntil: null,
  });
});
test("reminders respect new training count, a week since export, snooze, and empty libraries", () => {
  const { data, workout } = fixture();
  const now = Date.now();
  data.workouts = [{ ...workout, endedAt: now }];
  data.backup.workoutsSinceExport = 3;
  assert.ok(backupReminder(data, now));
  data.backup.snoozedUntil = now + 86400000;
  assert.equal(backupReminder(data, now), "");
  data.backup = {
    lastExportedAt: now,
    workoutsSinceExport: 0,
    snoozedUntil: null,
  };
  assert.equal(backupReminder(data, now), "");
  assert.ok(backupReminder(data, now + 7 * 86400000));
  assert.equal(backupReminder(initialData(), now + 30 * 86400000), "");
});
test("invalid reminder metadata cannot replace a valid library", () => {
  const data = initialData();
  data.backup.workoutsSinceExport = -1;
  assert.throws(() => validateData(data));
});

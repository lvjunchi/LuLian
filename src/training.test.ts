import test from "node:test";
import assert from "node:assert/strict";
import type { AppData, Entry, LiftSet, Template, Workout } from "./domain.ts";
import {
  initialData,
  newEntry,
  newWorkout,
  uid,
  validateData,
  parseBackup,
  backupJSON,
} from "./domain.ts";
import {
  applyPreferences,
  deleteExercise,
  duplicateTemplate,
  exerciseHistory,
  exerciseInUse,
  fillReference,
  matchingSet,
  mergeExercises,
  moveExercise,
  personalRecords,
  recentExerciseIds,
  renameExercise,
  startFromEntries,
  templateChanges,
  templateValues,
  workoutProgress,
  workoutTemplate,
} from "./training.ts";

const row = (
  weight: string,
  reps: string,
  done = true,
  kind: LiftSet["kind"] = "normal",
): LiftSet => ({ id: uid(), weight, reps, done, kind });
function session(
  date: string,
  sets: LiftSet[],
  exercise = initialData().exercises[0],
) {
  const result = newWorkout("训练");
  result.date = date;
  result.startedAt = new Date(`${date}T10:00:00`).getTime();
  result.endedAt = result.startedAt + 3600000;
  result.exercises = [{ ...newEntry(exercise), sets }];
  return result;
}
function fromTemplate() {
  const data = initialData();
  data.exercises[0].pinnedNote = "座椅 4 档";
  data.exercises[0].restSeconds = 120;
  data.exercises[0].weightStep = 1;
  const template: Template = {
    id: "t",
    name: "推日",
    note: "控制动作节奏",
    exercises: [newEntry(data.exercises[0])],
  };
  template.exercises[0].note = "握距保持一致";
  template.exercises[0].sets = [
    row("20", "10", false, "warmup"),
    row("50", "8", false),
    row("50", "8", false),
  ];
  data.templates = [template];
  const workout = startFromEntries(
    data,
    template.name,
    template.exercises,
    template.note,
    [],
    template.id,
  );
  return { data, template, workout };
}

test("template start separates persistent instructions, captured preferences and current feelings", () => {
  const { template, workout } = fromTemplate();
  const e = workout.exercises[0];
  assert.equal(workout.note, "");
  assert.equal(workout.instructions, template.note);
  assert.equal(workout.templateId, template.id);
  assert.equal(e.note, "");
  assert.equal(e.instruction, template.exercises[0].note);
  assert.equal(e.pinnedNote, "座椅 4 档");
  assert.equal(e.restSeconds, 120);
  assert.equal(e.weightStep, 1);
  assert.equal(e.sourceEntryId, template.exercises[0].id);
  assert.ok(e.sets.every((s) => !s.done));
});
test("history reuse clears session notes but preserves plan instructions and takes current global preferences", () => {
  const { data, workout } = fromTemplate();
  workout.note = "昨天没睡好";
  workout.exercises[0].note = "最后一组有借力";
  data.exercises[0].pinnedNote = "改用 5 档";
  const reused = startFromEntries(
    data,
    workout.name,
    workout.exercises,
    workout.instructions,
  );
  assert.equal(reused.note, "");
  assert.equal(reused.exercises[0].note, "");
  assert.equal(reused.exercises[0].instruction, "握距保持一致");
  assert.equal(reused.exercises[0].pinnedNote, "改用 5 档");
  assert.equal(reused.templateId, undefined);
  assert.equal(reused.exercises[0].sourceEntryId, undefined);
  assert.equal(workout.exercises[0].pinnedNote, "座椅 4 档");
  assert.equal(workout.note, "昨天没睡好");
});
test("a preference change never changes sets, actual notes or previous snapshots", () => {
  const { data, workout } = fromTemplate();
  const original = structuredClone(workout.exercises[0]);
  original.sets[1].done = true;
  original.note = "当次感受";
  const updated = applyPreferences(original, {
    ...data.exercises[0],
    restSeconds: 0,
    pinnedNote: "新提示",
    weightStep: 5,
  });
  assert.deepEqual(updated.sets, original.sets);
  assert.equal(updated.note, original.note);
  assert.equal(updated.instruction, original.instruction);
  assert.equal(original.pinnedNote, "座椅 4 档");
  assert.equal(updated.restSeconds, 0);
});
test("repeating linked history retains a real template slot without promoting session notes", () => {
  const { data, template, workout } = fromTemplate();
  workout.exercises[0].note = "当次感受不能变成模板提示";
  const repeat = startFromEntries(
    data,
    workout.name,
    workout.exercises,
    workout.instructions,
    workout.cardio,
    workout.templateId,
  );
  assert.equal(repeat.templateId, template.id);
  assert.equal(repeat.exercises[0].sourceEntryId, template.exercises[0].id);
  assert.equal(repeat.exercises[0].instruction, "握距保持一致");
  assert.equal(repeat.exercises[0].note, "");
});
test("row references align warmups and formal groups without shifting an unfinished middle group", () => {
  const e = newEntry(initialData().exercises[0]);
  e.sets = [row("", "", false), row("", "", false), row("", "", false)];
  const previous = [
    row("20", "10", true, "warmup"),
    row("50", "8"),
    row("55", "6", false),
    row("60", "5"),
  ];
  assert.equal(matchingSet(e.sets, 0, previous)?.weight, "50");
  assert.equal(matchingSet(e.sets, 1, previous)?.done, false);
  const before = structuredClone(e);
  const filled = fillReference(
    e,
    e.sets[2].id,
    matchingSet(e.sets, 2, previous)!,
  );
  assert.equal(filled.sets[2].weight, "60");
  assert.equal(filled.sets[2].done, false);
  assert.deepEqual(filled.sets.slice(0, 2), before.sets.slice(0, 2));
  assert.deepEqual(e, before);
  assert.deepEqual(fillReference(e, e.sets[0].id, previous[2]), e);
});
test("references respect date, time, load mode and selected template", () => {
  const current = session("2026-01-05", [row("", "", false)]);
  current.templateId = "A";
  const older = session("2026-01-03", [row("40", "8")]);
  older.templateId = "A";
  const latest = session("2026-01-04", [row("50", "8")]);
  latest.templateId = "B";
  const later = session("2026-01-06", [row("100", "8")]);
  const otherMode = session("2026-01-04", [row("25", "8")]);
  otherMode.exercises[0].mode = "assisted";
  const history = [later, current, latest, older, otherMode];
  assert.equal(
    exerciseHistory(history, current.exercises[0], current)[0].workoutId,
    latest.id,
  );
  assert.equal(
    exerciseHistory(history, current.exercises[0], current, true)[0].workoutId,
    older.id,
  );
  const sameDayLater = {
    ...latest,
    id: uid(),
    date: current.date,
    startedAt: current.startedAt + 1,
  };
  assert.equal(
    exerciseHistory([sameDayLater], current.exercises[0], current).length,
    0,
  );
});
test("duplicate exercises in a template reference their own slot", () => {
  const { data, template } = fromTemplate();
  template.exercises.push({
    ...newEntry(data.exercises[0]),
    note: "第二次安排",
  });
  const past = startFromEntries(
    data,
    template.name,
    template.exercises,
    "",
    [],
    template.id,
  );
  past.date = "2026-01-01";
  past.startedAt = 1;
  past.endedAt = 2;
  past.exercises[0].sets = [row("40", "8")];
  past.exercises[1].sets = [row("60", "6")];
  const current = startFromEntries(
    data,
    template.name,
    template.exercises,
    "",
    [],
    template.id,
  );
  assert.equal(
    exerciseHistory([past], current.exercises[1], current, true)[0].sets[0]
      .weight,
    "60",
  );
});
test("value-only updates preserve template shape and leave uncompleted targets unchanged", () => {
  const { template, workout } = fromTemplate();
  const saved = structuredClone(template);
  Object.assign(workout.exercises[0].sets[0], {
    weight: "25",
    reps: "12",
    done: true,
  });
  Object.assign(workout.exercises[0].sets[1], {
    weight: "60",
    reps: "10",
    done: true,
  });
  Object.assign(workout.exercises[0].sets[2], {
    weight: "999",
    reps: "1",
    done: false,
  });
  const updated = templateValues(template, workout);
  assert.deepEqual(
    updated.exercises[0].sets.map((s) => s.id),
    template.exercises[0].sets.map((s) => s.id),
  );
  assert.deepEqual(
    updated.exercises[0].sets.map((s) => s.weight),
    ["25", "60", "50"],
  );
  assert.equal(updated.exercises[0].note, template.exercises[0].note);
  assert.ok(updated.exercises[0].sets.every((s) => !s.done));
  assert.deepEqual(template, saved);
  assert.equal(templateChanges(template, workout).values.length, 1);
});
test("replacement and reordered duplicate exercises never update the wrong template slot", () => {
  const { data, template, workout } = fromTemplate();
  const replacement = newEntry(data.exercises[1]);
  replacement.sourceEntryId = template.exercises[0].id;
  replacement.sets = [row("99", "8")];
  workout.exercises = [replacement];
  assert.deepEqual(templateValues(template, workout), template);
  assert.ok(templateChanges(template, workout).structure.length);
  const second = newEntry(data.exercises[0]);
  template.exercises.push(second);
  const same = startFromEntries(
    data,
    template.name,
    template.exercises,
    "",
    [],
    template.id,
  );
  same.exercises[0].sets[1] = row("40", "8");
  same.exercises[1].sets[0] = row("70", "8");
  same.exercises.reverse();
  const values = templateValues(template, same);
  assert.equal(values.exercises[0].sets[1].weight, "40");
  assert.equal(values.exercises[1].sets[0].weight, "70");
});
test("full template update keeps stable existing slots, resets completion and excludes today notes", () => {
  const { template, workout } = fromTemplate();
  workout.exercises[0].sets[1].done = true;
  workout.exercises[0].note = "今天肩部不适";
  workout.note = "睡眠不好";
  workout.exercises[0].sets.pop();
  const updated = workoutTemplate(workout, template.id, template);
  assert.equal(updated.exercises[0].id, template.exercises[0].id);
  assert.equal(updated.exercises[0].note, "握距保持一致");
  assert.equal(updated.note, "控制动作节奏");
  assert.ok(updated.exercises[0].sets.every((s) => !s.done));
  assert.equal(updated.exercises[0].sourceEntryId, undefined);
  assert.equal(workout.exercises[0].note, "今天肩部不适");
});
test("unchanged templates and session-only notes do not trigger a template update", () => {
  const { template, workout } = fromTemplate();
  workout.note = "当次感受";
  workout.exercises[0].note = "当次动作感受";
  assert.equal(templateChanges(template, workout).changed, false);
});
test("template instruction differences are visible before a full update", () => {
  const { template, workout } = fromTemplate();
  template.note = "模板后来修改了总提示";
  template.exercises[0].note = "模板后来修改了动作提示";
  const diff = templateChanges(template, workout);
  assert.ok(diff.structure.some((s) => s.includes("计划提示变化")));
  assert.ok(diff.structure.some((s) => s.includes("模板提示变化")));
  assert.equal(templateValues(template, workout).note, "模板后来修改了总提示");
});
test("a date edited before saving uses that date when choosing earlier references", () => {
  const current = session("2026-01-01", [row("50", "8")]);
  current.date = "2026-01-05";
  const earlierSameDay = session("2026-01-05", [row("40", "8")]);
  earlierSameDay.startedAt -= 1000;
  assert.equal(
    exerciseHistory([earlierSameDay], current.exercises[0], current)[0]
      .workoutId,
    earlierSameDay.id,
  );
});

test("a first formal entry creates a baseline; warmups and unfinished rows never create PRs", () => {
  const workout = session("2026-01-02", [
    row("200", "20", true, "warmup"),
    row("50", "8"),
    row("300", "50", false),
  ]);
  const item = workoutProgress([workout], workout)[0];
  assert.equal(item.baseline, true);
  assert.equal(item.records.length, 0);
  assert.equal(item.current.volume, 400);
  assert.equal(item.current.sets, 1);
});
test("same-weight reps, same-rep weight and absolute weight records are distinguished", () => {
  const past = session("2026-01-01", [row("60", "8"), row("80", "1")]);
  const current = session("2026-01-02", [row("60", "10"), row("70", "8")]);
  const changes = workoutProgress([past, current], current)[0];
  assert.ok(
    changes.records.some((r) => r.includes("60 kg 下次数纪录：8 → 10")),
  );
  assert.ok(changes.records.some((r) => r.includes("8 次重量纪录：60 → 70")));
  assert.equal(
    changes.records.some((r) => r.startsWith("重量纪录")),
    false,
  );
  current.exercises[0].sets.push(row("85", "1"));
  assert.ok(
    workoutProgress([past], current)[0].records.some((r) =>
      r.includes("重量纪录：85"),
    ),
  );
});
test("progress recomputes after history changes and does not compare with future workouts or load modes", () => {
  const past = session("2026-01-01", [row("60", "8")]);
  const current = session("2026-01-02", [row("60", "10")]);
  const future = session("2026-01-03", [row("100", "20")]);
  assert.ok(
    workoutProgress([past, current, future], current)[0].records.length,
  );
  past.exercises[0].sets[0].reps = "12";
  assert.equal(workoutProgress([past, current], current)[0].records.length, 0);
  assert.equal(workoutProgress([current, future], current)[0].baseline, true);
  past.exercises[0].mode = "assisted";
  assert.equal(workoutProgress([past], current)[0].baseline, true);
});
test("bodyweight and assistance records use their own comparisons and never external-load volume", () => {
  const exercise = { ...initialData().exercises[0], mode: "assisted" as const };
  const past = session("2026-01-01", [row("30", "8")], exercise);
  const current = session("2026-01-02", [row("25", "8")], exercise);
  const result = workoutProgress([past], current)[0];
  assert.equal(result.current.volume, null);
  assert.ok(result.records.some((r) => r.includes("8 次时辅助减少：30 → 25")));
  current.exercises[0].sets[0].reps = "3";
  assert.equal(workoutProgress([past], current)[0].records.length, 0);
  past.exercises[0].mode = "bodyweight";
  current.exercises[0].mode = "bodyweight";
  current.exercises[0].sets[0].reps = "10";
  assert.ok(
    workoutProgress([past], current)[0].records.some((r) =>
      r.includes("自重次数纪录：8 → 10"),
    ),
  );
});
test("progress aggregates repeated entries while recent actions contain only completed exercises", () => {
  const past = session("2026-01-01", [row("40", "8")]);
  past.exercises.push({
    ...newEntry(initialData().exercises[0]),
    sets: [row("50", "8")],
  });
  const current = session("2026-01-02", [row("40", "10")]);
  current.exercises.push({
    ...newEntry(initialData().exercises[0]),
    sets: [row("50", "10")],
  });
  const result = workoutProgress([past], current);
  assert.equal(result.length, 1);
  assert.equal(result[0].previous?.sets, 2);
  assert.equal(result[0].current.reps, 20);
  const undone = newEntry(initialData().exercises[1]);
  current.exercises.push(undone);
  assert.deepEqual(recentExerciseIds([past, current]), [
    current.exercises[0].exerciseId,
  ]);
});

function legacyEntry(e: Entry) {
  return {
    id: e.id,
    exerciseId: e.exerciseId,
    name: e.name,
    mode: e.mode,
    sets: structuredClone(e.sets),
    note: e.note,
  };
}
function legacyWorkout(w: Workout) {
  const { instructions: _instructions, templateId: _templateId, ...old } = w;
  return { ...old, exercises: w.exercises.map(legacyEntry) };
}
function legacyData(data: AppData) {
  return {
    ...data,
    version: 1,
    exercises: data.exercises.map(({ id, name, muscle, mode }) => ({
      id,
      name,
      muscle,
      mode,
    })),
    templates: data.templates.map((t) => ({
      ...t,
      exercises: t.exercises.map(legacyEntry),
    })),
    workouts: data.workouts.map(legacyWorkout),
    draft: data.draft ? legacyWorkout(data.draft) : null,
  };
}
test("v1 migration preserves old notes, original IDs and actual sets without guessing pinned notes or template lineage", () => {
  const { data, template, workout } = fromTemplate();
  workout.exercises[0].sets[1].done = true;
  workout.endedAt = workout.startedAt + 1000;
  workout.note = "旧训练感受";
  workout.exercises[0].note = "旧当次备注";
  data.workouts = [workout];
  data.draft = newWorkout("旧草稿");
  const legacy = legacyData(data);
  const before = structuredClone(legacy);
  const migrated = validateData(legacy);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.workouts[0].note, "旧训练感受");
  assert.equal(migrated.workouts[0].exercises[0].note, "旧当次备注");
  assert.equal(migrated.workouts[0].exercises[0].pinnedNote, "");
  assert.equal(migrated.workouts[0].templateId, undefined);
  assert.equal(
    migrated.templates[0].exercises[0].note,
    template.exercises[0].note,
  );
  assert.deepEqual(
    migrated.workouts[0].exercises[0].sets,
    workout.exercises[0].sets,
  );
  assert.deepEqual(legacy, before);
  assert.equal(
    parseBackup(JSON.stringify({ format: "lulian-backup", data: legacy }))
      .version,
    3,
  );
});
test("duplicating a template creates independent ids and keeps target values", () => {
  const { template } = fromTemplate();
  const copy = duplicateTemplate(template);
  assert.notEqual(copy.id, template.id);
  assert.equal(copy.name, "推日 副本");
  assert.equal(copy.note, template.note);
  assert.notEqual(copy.exercises[0].id, template.exercises[0].id);
  assert.ok(
    copy.exercises[0].sets.every(
      (s, i) => s.id !== template.exercises[0].sets[i].id && !s.done,
    ),
  );
  assert.deepEqual(
    copy.exercises[0].sets.map((s) => [s.weight, s.reps, s.kind]),
    template.exercises[0].sets.map((s) => [s.weight, s.reps, s.kind]),
  );
  copy.exercises[0].sets[0].weight = "99";
  assert.equal(template.exercises[0].sets[0].weight, "20");
  const longName = { ...template, name: "a".repeat(100) };
  assert.ok(duplicateTemplate(longName).name.length <= 100);
});
test("exercise library supports rename, reorder, delete unused and merge duplicate records", () => {
  const base = initialData();
  const target = base.exercises[0];
  const duplicate = { ...target, id: "duplicate", name: "重复卧推" };
  const unused = { ...target, id: "unused", name: "未使用动作" };
  base.exercises.push(duplicate, unused);
  const workout = newWorkout("训练", [newEntry(duplicate)]);
  workout.exercises[0].sets[0] = {
    id: uid(),
    weight: "50",
    reps: "8",
    kind: "normal",
    done: true,
  };
  workout.endedAt = workout.startedAt + 1000;
  base.workouts = [workout];
  base.templates = [
    { id: "template", name: "模板", note: "", exercises: [newEntry(duplicate)] },
  ];
  base.draft = newWorkout("草稿", [newEntry(duplicate)]);
  assert.ok(exerciseInUse(base, "duplicate"));
  assert.equal(exerciseInUse(base, "unused"), false);
  const renamed = renameExercise(base, target.id, "  平板卧推  ");
  assert.equal(
    renamed.exercises.find((e) => e.id === target.id)!.name,
    "平板卧推",
  );
  const moved = moveExercise(base, "unused", -1);
  assert.equal(moved.exercises.at(-2)!.id, "unused");
  assert.deepEqual(moveExercise(base, base.exercises[0].id, -1), base);
  const deleted = deleteExercise(base, "unused");
  assert.ok(!deleted.exercises.some((e) => e.id === "unused"));
  assert.equal(deleteExercise(base, "duplicate"), base);
  const merged = mergeExercises(base, "duplicate", target.id);
  assert.ok(!merged.exercises.some((e) => e.id === "duplicate"));
  for (const entries of [
    merged.templates[0].exercises,
    merged.workouts[0].exercises,
    merged.draft!.exercises,
  ]) {
    assert.equal(entries[0].exerciseId, target.id);
    assert.equal(entries[0].name, target.name);
    assert.equal(entries[0].mode, target.mode);
  }
  assert.doesNotThrow(() => validateData(merged));
  assert.equal(base.exercises.at(-2)!.id, "duplicate");
});
test("personal records summarize best formal sets for weight, bodyweight and assistance", () => {
  const weightExercise = initialData().exercises[0];
  const bodyweightExercise = initialData().exercises.find(
    (e) => e.mode === "bodyweight",
  )!;
  const assistedExercise = initialData().exercises.find(
    (e) => e.mode === "assisted",
  )!;
  const weightA = session(
    "2026-01-01",
    [
      row("90", "1", true, "warmup"),
      row("60", "8"),
      row("50", "10"),
    ],
    weightExercise,
  );
  const weightB = session(
    "2026-01-02",
    [row("60", "10"), row("55", "12"), row("100", "1", false)],
    weightExercise,
  );
  const weightC = session("2026-01-03", [row("80", "2")], weightExercise);
  const bodyweightA = session(
    "2026-01-04",
    [row("", "12")],
    bodyweightExercise,
  );
  const bodyweightB = session(
    "2026-01-05",
    [row("", "10")],
    bodyweightExercise,
  );
  const assistedA = session(
    "2026-01-06",
    [row("30", "8")],
    assistedExercise,
  );
  const assistedB = session(
    "2026-01-07",
    [row("25", "6")],
    assistedExercise,
  );
  const assistedC = session(
    "2026-01-08",
    [row("25", "9"), row("20", "1", false)],
    assistedExercise,
  );
  const history = [
    weightC,
    weightA,
    weightB,
    bodyweightB,
    bodyweightA,
    assistedC,
    assistedB,
    assistedA,
  ];
  const records = personalRecords(history, [
    weightExercise,
    bodyweightExercise,
    assistedExercise,
  ]);
  const byId = new Map(records.map((r) => [r.exerciseId, r]));
  assert.equal(byId.get(weightExercise.id)!.detail, "80 kg × 2 次");
  assert.equal(byId.get(weightExercise.id)!.date, "2026-01-03");
  assert.equal(byId.get(weightExercise.id)!.workoutId, weightC.id);
  assert.equal(byId.get(bodyweightExercise.id)!.detail, "自重 × 12 次");
  assert.equal(byId.get(bodyweightExercise.id)!.date, "2026-01-04");
  assert.equal(byId.get(bodyweightExercise.id)!.workoutId, bodyweightA.id);
  assert.equal(byId.get(assistedExercise.id)!.detail, "辅助 25 kg × 9 次");
  assert.equal(byId.get(assistedExercise.id)!.date, "2026-01-08");
  assert.equal(byId.get(assistedExercise.id)!.workoutId, assistedC.id);
});
test("current backups retain preferences and snapshots and reject malformed new fields", () => {
  const { data, workout } = fromTemplate();
  data.draft = workout;
  data.exercises[0].favorite = true;
  assert.deepEqual(parseBackup(backupJSON(data)), data);
  for (const corrupt of [
    (d: AppData) => {
      d.exercises[0].weightStep = 3;
    },
    (d: AppData) => {
      d.exercises[0].restSeconds = -1;
    },
    (d: AppData) => {
      d.draft!.exercises[0].pinnedNote = 1 as unknown as string;
    },
  ]) {
    const invalid = structuredClone(data);
    corrupt(invalid);
    assert.throws(() => validateData(invalid));
  }
});

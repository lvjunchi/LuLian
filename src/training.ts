import type {
  AppData,
  Entry,
  Exercise,
  LiftSet,
  Mode,
  Template,
  Workout,
} from "./domain.ts";
import { dayKey, freshEntries, newWorkout, uid, validSet } from "./domain.ts";

export function startFromEntries(
  data: AppData,
  name: string,
  entries: Entry[],
  instructions = "",
  cardio: Workout["cardio"] = [],
  templateId?: string,
) {
  const workout = newWorkout(name, entries, cardio);
  const source = data.templates.find((t) => t.id === templateId);
  return {
    ...workout,
    instructions,
    ...(source ? { templateId: source.id } : {}),
    exercises: workout.exercises.map((entry, i) => {
      const exercise = data.exercises.find(
        (e) => e.id === entry.exerciseId && e.mode === entry.mode,
      );
      const original = source?.exercises.find(
        (e) =>
          (e.id === entries[i].id || e.id === entries[i].sourceEntryId) &&
          e.exerciseId === entry.exerciseId &&
          e.mode === entry.mode,
      );
      return {
        ...entry,
        note: "",
        instruction:
          original?.id === entries[i].id ? entries[i].note : entry.instruction,
        pinnedNote: exercise?.pinnedNote ?? entry.pinnedNote,
        restSeconds: exercise?.restSeconds ?? null,
        weightStep: exercise?.weightStep ?? entry.weightStep,
        ...(original ? { sourceEntryId: original.id } : {}),
      };
    }),
  };
}
export function applyPreferences(entry: Entry, exercise: Exercise): Entry {
  return {
    ...entry,
    pinnedNote: exercise.pinnedNote,
    restSeconds: exercise.restSeconds,
    weightStep: exercise.weightStep,
  };
}
export function duplicateTemplate(template: Template): Template {
  const suffix = " 副本";
  return {
    id: uid(),
    name: `${template.name.slice(0, 100 - suffix.length)}${suffix}`,
    note: template.note,
    exercises: freshEntries(template.exercises).map((entry) => {
      const copy = { ...entry };
      delete copy.sourceEntryId;
      return copy;
    }),
  };
}
const mapEntries = (data: AppData, fn: (entry: Entry) => Entry): AppData => ({
  ...data,
  templates: data.templates.map((t) => ({
    ...t,
    exercises: t.exercises.map(fn),
  })),
  workouts: data.workouts.map((w) => ({
    ...w,
    exercises: w.exercises.map(fn),
  })),
  draft: data.draft
    ? { ...data.draft, exercises: data.draft.exercises.map(fn) }
    : null,
});
export function exerciseInUse(data: AppData, id: string) {
  return [
    ...data.templates,
    ...data.workouts,
    ...(data.draft ? [data.draft] : []),
  ].some((w) => w.exercises.some((e) => e.exerciseId === id));
}
export function renameExercise(
  data: AppData,
  id: string,
  name: string,
): AppData {
  const trimmed = name.trim();
  if (!trimmed || !data.exercises.some((e) => e.id === id)) return data;
  const defined = {
    ...data,
    exercises: data.exercises.map((e) =>
      e.id === id ? { ...e, name: trimmed } : e,
    ),
  };
  return mapEntries(defined, (entry) =>
    entry.exerciseId === id ? { ...entry, name: trimmed } : entry,
  );
}
export function deleteExercise(data: AppData, id: string): AppData {
  if (exerciseInUse(data, id)) return data;
  return { ...data, exercises: data.exercises.filter((e) => e.id !== id) };
}
export function mergeExercises(
  data: AppData,
  sourceId: string,
  targetId: string,
): AppData {
  const target = data.exercises.find((e) => e.id === targetId);
  if (
    !target ||
    sourceId === targetId ||
    !data.exercises.some((e) => e.id === sourceId)
  )
    return data;
  const defined = {
    ...data,
    exercises: data.exercises.filter((e) => e.id !== sourceId),
  };
  return mapEntries(defined, (entry) =>
    entry.exerciseId === sourceId
      ? {
          ...entry,
          exerciseId: target.id,
          name: target.name,
          mode: target.mode,
        }
      : entry,
  );
}
export function moveExercise(
  data: AppData,
  id: string,
  delta: number,
): AppData {
  const index = data.exercises.findIndex((e) => e.id === id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= data.exercises.length) return data;
  const exercises = [...data.exercises];
  [exercises[index], exercises[target]] = [exercises[target], exercises[index]];
  return { ...data, exercises };
}
export function exerciseHistory(
  workouts: Workout[],
  entry: Entry,
  current: Workout,
  templateOnly = false,
  combineEntries = false,
) {
  const currentDay = new Date(current.startedAt);
  const cutoff =
    dayKey(current.startedAt) === current.date
      ? current.startedAt
      : new Date(
          `${current.date}T${currentDay.toTimeString().slice(0, 8)}`,
        ).getTime();
  return workouts
    .filter(
      (w) =>
        w.id !== current.id &&
        (w.date < current.date ||
          (w.date === current.date && w.startedAt < cutoff)) &&
        (!templateOnly ||
          (current.templateId && w.templateId === current.templateId)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)
    .flatMap((w) => {
      let matches = w.exercises.filter(
        (e) => e.exerciseId === entry.exerciseId && e.mode === entry.mode,
      );
      if (!combineEntries) {
        if (
          entry.sourceEntryId &&
          current.templateId &&
          current.templateId === w.templateId
        )
          matches = matches.filter(
            (e) => e.sourceEntryId === entry.sourceEntryId,
          );
        else {
          const occurrence = Math.max(
            0,
            current.exercises
              .filter(
                (e) =>
                  e.exerciseId === entry.exerciseId && e.mode === entry.mode,
              )
              .findIndex((e) => e.id === entry.id),
          );
          matches = matches.slice(occurrence, occurrence + 1);
        }
      }
      const sets = matches.flatMap((e) => e.sets);
      return sets.some((s) => s.done && validSet(s, entry.mode))
        ? [
            {
              date: w.date,
              workoutId: w.id,
              sets,
              notes: matches
                .map((e) => e.note)
                .filter(Boolean)
                .join("；"),
            },
          ]
        : [];
    });
}
export function matchingSet(
  sets: LiftSet[],
  index: number,
  reference: LiftSet[],
) {
  const kind = sets[index].kind;
  const ordinal =
    sets.slice(0, index + 1).filter((s) => s.kind === kind).length - 1;
  return reference.filter((s) => s.kind === kind)[ordinal];
}
export function fillReference(
  entry: Entry,
  setId: string,
  reference: LiftSet,
): Entry {
  if (!reference.done || !validSet(reference, entry.mode)) return entry;
  return {
    ...entry,
    sets: entry.sets.map((s) =>
      s.id === setId
        ? { ...s, weight: reference.weight, reps: reference.reps, done: false }
        : s,
    ),
  };
}
export function recentExerciseIds(workouts: Workout[]) {
  return [
    ...new Set(
      [...workouts]
        .sort(
          (a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt,
        )
        .flatMap((w) =>
          w.exercises
            .filter((e) => e.sets.some((s) => s.done))
            .map((e) => e.exerciseId),
        ),
    ),
  ];
}

function asTargets(entries: Entry[]) {
  return freshEntries(entries).map((e) => {
    const copy = { ...e, note: e.instruction, instruction: "" };
    delete copy.sourceEntryId;
    return copy;
  });
}
export function workoutTemplate(
  w: Workout,
  id: string,
  existing?: Template,
): Template {
  return {
    id,
    name: w.name.trim(),
    note: w.instructions,
    exercises: asTargets(w.exercises).map((entry, i) => {
      const original = existing?.exercises.find(
        (e) =>
          e.id === w.exercises[i].sourceEntryId &&
          e.exerciseId === entry.exerciseId &&
          e.mode === entry.mode,
      );
      return original ? { ...entry, id: original.id } : entry;
    }),
  };
}
export function templateValues(template: Template, workout: Workout): Template {
  return {
    ...template,
    exercises: template.exercises.map((original) => {
      const actual = workout.exercises.find(
        (e) =>
          e.sourceEntryId === original.id &&
          e.exerciseId === original.exerciseId &&
          e.mode === original.mode,
      );
      if (!actual) return original;
      return {
        ...original,
        sets: original.sets.map((set, index) => {
          const source = matchingSet(original.sets, index, actual.sets);
          return source?.done && validSet(source, actual.mode)
            ? { ...set, weight: source.weight, reps: source.reps, done: false }
            : set;
        }),
      };
    }),
  };
}
const valueKey = (s: string) => (s.trim() === "" ? "" : String(Number(s)));
export function templateChanges(template: Template, workout: Workout) {
  const structure: string[] = [];
  const originals = template.exercises;
  const actuals = workout.exercises;
  const added = actuals.filter(
    (e) =>
      !originals.some(
        (o) =>
          o.id === e.sourceEntryId &&
          o.exerciseId === e.exerciseId &&
          o.mode === e.mode,
      ),
  );
  const removed = originals.filter(
    (o) =>
      !actuals.some(
        (e) =>
          e.sourceEntryId === o.id &&
          e.exerciseId === o.exerciseId &&
          e.mode === o.mode,
      ),
  );
  if (added.length)
    structure.push(`新增或替换：${added.map((e) => e.name).join("、")}`);
  if (removed.length)
    structure.push(`移除：${removed.map((e) => e.name).join("、")}`);
  if (
    !added.length &&
    !removed.length &&
    actuals.some((e, i) => e.sourceEntryId !== originals[i]?.id)
  )
    structure.push("动作顺序已调整");
  for (const original of originals) {
    const actual = actuals.find(
      (e) =>
        e.sourceEntryId === original.id &&
        e.exerciseId === original.exerciseId &&
        e.mode === original.mode,
    );
    if (
      actual &&
      (actual.sets.length !== original.sets.length ||
        actual.sets.some((s, i) => s.kind !== original.sets[i]?.kind))
    )
      structure.push(`${original.name}：组数或组类型变化`);
    if (actual && actual.instruction !== original.note)
      structure.push(`${original.name}：模板提示变化`);
  }
  if (template.name !== workout.name.trim())
    structure.push(`名称：${template.name} → ${workout.name.trim()}`);
  if (template.note !== workout.instructions)
    structure.push("训练计划提示变化");
  const updated = templateValues(template, workout);
  const values: string[] = [];
  originals.forEach((entry, i) => {
    if (
      entry.sets.some(
        (s, j) =>
          valueKey(s.weight) !==
            valueKey(updated.exercises[i].sets[j].weight) ||
          valueKey(s.reps) !== valueKey(updated.exercises[i].sets[j].reps),
      )
    )
      values.push(entry.name);
  });
  return {
    structure,
    values,
    changed: Boolean(structure.length || values.length),
  };
}

export type PersonalRecord = {
  exerciseId: string;
  mode: Mode;
  name: string;
  detail: string;
  date: string;
  workoutId: string;
};
export function personalRecords(
  history: Workout[],
  exercises: Exercise[],
): PersonalRecord[] {
  type Best = { weight: number; reps: number; date: string; workoutId: string };
  const best = new Map<
    string,
    { exerciseId: string; mode: Mode; name: string; best: Best }
  >();
  const sorted = [...history].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt,
  );
  for (const workout of sorted) {
    for (const entry of workout.exercises) {
      const sets = formal(entry);
      if (!sets.length) continue;
      const key = `${entry.exerciseId}:${entry.mode}`;
      let current = best.get(key);
      if (!current) {
        current = {
          exerciseId: entry.exerciseId,
          mode: entry.mode,
          name: entry.name,
          best: {
            weight: 0,
            reps: -1,
            date: workout.date,
            workoutId: workout.id,
          },
        };
        best.set(key, current);
      }
      for (const set of sets) {
        const weight = entry.mode === "bodyweight" ? 0 : Number(set.weight);
        const reps = Number(set.reps);
        const previous = current.best;
        const better =
          previous.reps < 0 ||
          (entry.mode === "assisted"
            ? weight < previous.weight ||
              (weight === previous.weight && reps > previous.reps)
            : entry.mode === "bodyweight"
              ? reps > previous.reps
              : weight > previous.weight ||
                (weight === previous.weight && reps > previous.reps));
        if (better) {
          current.best = {
            weight,
            reps,
            date: workout.date,
            workoutId: workout.id,
          };
        }
      }
    }
  }
  const order = new Map(exercises.map((e, index) => [e.id, index]));
  return [...best.values()]
    .map(({ exerciseId, mode, name, best: record }) => {
      const definition = exercises.find((e) => e.id === exerciseId);
      return {
        exerciseId,
        mode,
        name: definition?.name ?? name,
        detail:
          mode === "bodyweight"
            ? `自重 × ${record.reps} 次`
            : mode === "assisted"
              ? `辅助 ${record.weight} kg × ${record.reps} 次`
              : `${record.weight} kg × ${record.reps} 次`,
        date: record.date,
        workoutId: record.workoutId,
      };
    })
    .sort(
      (a, b) =>
        (order.get(a.exerciseId) ?? 1e9) - (order.get(b.exerciseId) ?? 1e9) ||
        a.mode.localeCompare(b.mode),
    );
}

const formal = (entry: Entry) =>
  entry.sets.filter(
    (s) => s.done && s.kind === "normal" && validSet(s, entry.mode),
  );
const totals = (sets: LiftSet[], mode: Mode) => ({
  sets: sets.length,
  reps: sets.reduce((n, s) => n + Number(s.reps), 0),
  volume:
    mode === "weight"
      ? sets.reduce((n, s) => n + Number(s.weight) * Number(s.reps), 0)
      : null,
});
export function workoutProgress(history: Workout[], current: Workout) {
  const grouped = new Map<string, Entry>();
  for (const entry of current.exercises) {
    const key = `${entry.exerciseId}:${entry.mode}`;
    const previous = grouped.get(key);
    grouped.set(
      key,
      previous
        ? { ...previous, sets: [...previous.sets, ...entry.sets] }
        : entry,
    );
  }
  return [...grouped.values()].flatMap((entry) => {
    const sets = formal(entry);
    if (!sets.length) return [];
    const sessions = exerciseHistory(history, entry, current, false, true)
      .map((s) => ({
        ...s,
        sets: s.sets.filter(
          (s) => s.done && s.kind === "normal" && validSet(s, entry.mode),
        ),
      }))
      .filter((s) => s.sets.length);
    const all = sessions.flatMap((s) => s.sets);
    const records: string[] = [];
    const topReps = (items: LiftSet[]) =>
      Math.max(...items.map((s) => Number(s.reps)));
    if (all.length) {
      if (entry.mode === "bodyweight") {
        if (topReps(sets) > topReps(all))
          records.push(`自重次数纪录：${topReps(all)} → ${topReps(sets)} 次`);
      } else {
        const maxWeight = Math.max(...sets.map((s) => Number(s.weight)));
        const weightRecord =
          entry.mode === "weight" &&
          maxWeight > Math.max(...all.map((s) => Number(s.weight)));
        if (weightRecord)
          records.push(
            `重量纪录：${maxWeight} kg（${topReps(sets.filter((s) => Number(s.weight) === maxWeight))} 次）`,
          );
        const weights = [...new Set(sets.map((s) => Number(s.weight)))].sort(
          (a, b) => b - a,
        );
        for (const weight of weights) {
          const past = all.filter((s) => Number(s.weight) === weight);
          const count = topReps(
            sets.filter((s) => Number(s.weight) === weight),
          );
          if (past.length && count > topReps(past))
            records.push(
              `${entry.mode === "assisted" ? "辅助 " : ""}${weight} kg 下次数纪录：${topReps(past)} → ${count} 次`,
            );
        }
        for (const count of [...new Set(sets.map((s) => Number(s.reps)))].sort(
          (a, b) => b - a,
        )) {
          const past = all.filter((s) => Number(s.reps) === count);
          if (!past.length) continue;
          const currentWeights = sets
            .filter((s) => Number(s.reps) === count)
            .map((s) => Number(s.weight));
          const previousWeights = past.map((s) => Number(s.weight));
          if (
            entry.mode === "assisted" &&
            Math.min(...currentWeights) < Math.min(...previousWeights)
          )
            records.push(
              `${count} 次时辅助减少：${Math.min(...previousWeights)} → ${Math.min(...currentWeights)} kg`,
            );
          if (
            entry.mode === "weight" &&
            Math.max(...currentWeights) > Math.max(...previousWeights) &&
            !(weightRecord && Math.max(...currentWeights) === maxWeight)
          )
            records.push(
              `${count} 次重量纪录：${Math.max(...previousWeights)} → ${Math.max(...currentWeights)} kg`,
            );
        }
      }
    }
    return [
      {
        id: entry.exerciseId,
        mode: entry.mode,
        name: entry.name,
        baseline: !all.length,
        records,
        current: totals(sets, entry.mode),
        previous: sessions[0]
          ? { date: sessions[0].date, ...totals(sessions[0].sets, entry.mode) }
          : null,
      },
    ];
  });
}

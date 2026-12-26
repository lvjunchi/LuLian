export type Mode = "weight" | "bodyweight" | "assisted";
export type LiftSet = {
  id: string;
  weight: string;
  reps: string;
  kind: "normal" | "warmup";
  done: boolean;
};
export type ExercisePreferences = {
  pinnedNote: string;
  restSeconds: number | null;
  weightStep: number;
  favorite: boolean;
};
export const DEFAULT_EXERCISE_PREFERENCES: ExercisePreferences = {
  pinnedNote: "",
  restSeconds: null,
  weightStep: 2.5,
  favorite: false,
};
export type Exercise = {
  id: string;
  name: string;
  muscle: string;
  mode: Mode;
} & ExercisePreferences;
export type Entry = {
  id: string;
  exerciseId: string;
  name: string;
  mode: Mode;
  sets: LiftSet[];
  note: string;
  pinnedNote: string;
  instruction: string;
  restSeconds: number | null;
  weightStep: number;
  sourceEntryId?: string;
};
export type Cardio = {
  id: string;
  name: string;
  minutes: string;
  distance: string;
};
export type Workout = {
  id: string;
  name: string;
  date: string;
  startedAt: number;
  endedAt: number | null;
  exercises: Entry[];
  cardio: Cardio[];
  note: string;
  instructions: string;
  templateId?: string;
};
export type Template = {
  id: string;
  name: string;
  exercises: Entry[];
  note: string;
};
export type AppData = {
  version: 3;
  exercises: Exercise[];
  templates: Template[];
  workouts: Workout[];
  draft: Workout | null;
  bodyweights: { id: string; date: string; kg: string }[];
  settings: { restSeconds: number; restAlert: boolean };
  restUntil: number | null;
  backup: {
    lastExportedAt: number | null;
    workoutsSinceExport: number;
    snoozedUntil: number | null;
  };
};

export const uid = (): string =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
export function dayKey(value: Date | number = new Date()) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const d = new Date(`${value}T12:00:00`);
  return !Number.isNaN(d.getTime()) && dayKey(d) === value;
}
export const numberOK = (s: string, positive = false, integer = false) =>
  /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s.trim()) &&
  Number.isFinite(Number(s)) &&
  Number(s) >= (positive ? Number.MIN_VALUE : 0) &&
  Number(s) <= 100000 &&
  (!integer || Number.isInteger(Number(s)));
export function adjustNumber(value: string, delta: number, minimum = 0) {
  if (value.trim() && !numberOK(value, false, minimum === 1)) return null;
  return String(
    Math.min(
      100000,
      Math.max(minimum, Math.round((Number(value || 0) + delta) * 100) / 100),
    ),
  );
}
export function backupReminder(data: AppData, now = Date.now()) {
  const { lastExportedAt, workoutsSinceExport, snoozedUntil } = data.backup;
  if (snoozedUntil && snoozedUntil > now) return "";
  if (
    !data.workouts.length &&
    !data.bodyweights.length &&
    !data.templates.length &&
    !data.draft
  )
    return "";
  if (workoutsSinceExport >= 3)
    return `已有 ${workoutsSinceExport} 次新增训练，记得导出一份备份。`;
  const weekAgo = now - 7 * 86400000;
  if (lastExportedAt !== null && lastExportedAt <= weekAgo)
    return "距离上次导出已满 7 天，留一份新的备份吧。";
  if (
    lastExportedAt === null &&
    [...data.workouts, ...data.bodyweights].some(
      (r) => Date.parse(`${r.date}T00:00:00`) <= weekAgo,
    )
  )
    return "还没有导出过备份，给积累的记录留一份副本吧。";
  return "";
}
export function validSet(set: LiftSet, mode: Mode) {
  return (
    numberOK(set.reps, true, true) &&
    (mode === "bodyweight" || numberOK(set.weight))
  );
}
export function volume(w: Workout) {
  return w.exercises.reduce(
    (sum, e) =>
      sum +
      (e.mode === "weight"
        ? e.sets.reduce(
            (n, s) =>
              n +
              (s.done && s.kind === "normal" && validSet(s, e.mode)
                ? Number(s.weight) * Number(s.reps)
                : 0),
            0,
          )
        : 0),
    0,
  );
}
export const doneCount = (w: Workout) =>
  w.exercises.reduce(
    (n, e) => n + e.sets.filter((s) => s.done && validSet(s, e.mode)).length,
    0,
  );
export const validCardio = (c: Cardio) =>
  c.name.trim() !== "" &&
  numberOK(c.minutes, true) &&
  (c.distance === "" || numberOK(c.distance, true));
export const hasActivity = (w: Workout) =>
  doneCount(w) > 0 || w.cardio.some(validCardio);
export function weekSummary(workouts: Workout[], today = new Date()) {
  const monday = new Date(today);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + i);
    return dayKey(date);
  });
  return {
    weekDays,
    week: workouts.filter(
      (w) => w.date >= weekDays[0] && w.date <= dayKey(today) && hasActivity(w),
    ),
  };
}
export type TrainingPeriod = {
  start: string;
  end: string;
  count: number;
  volume: number;
};
export function trainingPeriods(
  workouts: Workout[],
  unit: "week" | "month",
  today = new Date(),
): TrainingPeriod[] {
  const periods: { start: Date; end: Date }[] = [];
  if (unit === "week") {
    const monday = new Date(today);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    for (let i = 7; i >= 0; i--) {
      const start = new Date(monday);
      start.setDate(monday.getDate() - i * 7);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      periods.push({ start, end });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      periods.push({
        start: new Date(today.getFullYear(), today.getMonth() - i, 1),
        end: new Date(today.getFullYear(), today.getMonth() - i + 1, 0),
      });
    }
  }
  const todayKey = dayKey(today);
  return periods.map(({ start, end }) => {
    const startKey = dayKey(start);
    const endKey = dayKey(end);
    const inPeriod = workouts.filter(
      (w) =>
        w.date >= startKey &&
        w.date <= endKey &&
        w.date <= todayKey &&
        hasActivity(w),
    );
    return {
      start: startKey,
      end: endKey,
      count: inPeriod.length,
      volume: inPeriod.reduce((sum, w) => sum + volume(w), 0),
    };
  });
}
export function muscleVolumes(workouts: Workout[], exercises: Exercise[]) {
  const muscles = new Map(exercises.map((e) => [e.id, e.muscle]));
  const totals = new Map<string, number>();
  for (const w of workouts) {
    for (const e of w.exercises) {
      if (e.mode !== "weight") continue;
      const amount = e.sets.reduce(
        (n, s) =>
          n +
          (s.done && s.kind === "normal" && validSet(s, e.mode)
            ? Number(s.weight) * Number(s.reps)
            : 0),
        0,
      );
      if (!amount) continue;
      const muscle = muscles.get(e.exerciseId) ?? "其他";
      totals.set(muscle, (totals.get(muscle) ?? 0) + amount);
    }
  }
  return [...totals.entries()]
    .map(([muscle, volume]) => ({ muscle, volume }))
    .sort((a, b) => b.volume - a.volume);
}
export function workoutError(w: Workout) {
  if (!w.name.trim()) return "请填写训练名称";
  if (!validDate(w.date) || w.date > dayKey())
    return "请选择今天或之前的有效日期";
  if (
    w.exercises.some((e) => e.sets.some((s) => s.done && !validSet(s, e.mode)))
  )
    return "已完成的组需要有效的次数和重量";
  if (w.cardio.some((c) => !validCardio(c)))
    return "请填写有氧类型、有效时长和距离（距离可留空）";
  if (!hasActivity(w)) return "至少完成一组，或记录一项有氧运动";
  return "";
}
export function newSet(previous?: LiftSet): LiftSet {
  return {
    id: uid(),
    weight: previous?.weight ?? "",
    reps: previous?.reps ?? "",
    kind: previous?.kind ?? "normal",
    done: false,
  };
}
export function newEntry(exercise: Exercise): Entry {
  return {
    id: uid(),
    exerciseId: exercise.id,
    name: exercise.name,
    mode: exercise.mode,
    note: "",
    pinnedNote: exercise.pinnedNote,
    instruction: "",
    restSeconds: exercise.restSeconds,
    weightStep: exercise.weightStep,
    sets: [newSet(), newSet(), newSet()],
  };
}
export function freshEntries(entries: Entry[]) {
  return entries.map((e) => ({
    ...e,
    id: uid(),
    sets: e.sets.map((s) => newSet(s)),
  }));
}
export function newWorkout(
  name = "自由训练",
  entries: Entry[] = [],
  cardio: Cardio[] = [],
): Workout {
  return {
    id: uid(),
    name,
    date: dayKey(),
    startedAt: Date.now(),
    endedAt: null,
    exercises: freshEntries(entries).map((e) => {
      const copy = { ...e, note: "" };
      delete copy.sourceEntryId;
      return copy;
    }),
    cardio: cardio.map((c) => ({
      id: uid(),
      name: c.name,
      minutes: "",
      distance: "",
    })),
    note: "",
    instructions: "",
  };
}
export function initialData(): AppData {
  const groups: [string, string[]][] = [
    [
      "胸部",
      [
        "杠铃卧推",
        "哑铃卧推（单只）",
        "上斜哑铃卧推（单只）",
        "器械夹胸",
        "俯卧撑",
      ],
    ],
    ["背部", ["高位下拉", "坐姿划船", "杠铃划船", "引体向上", "辅助引体向上"]],
    [
      "腿部",
      ["杠铃深蹲", "腿举", "罗马尼亚硬拉", "腿屈伸", "坐姿腿弯举", "提踵"],
    ],
    ["肩部", ["哑铃推举（单只）", "哑铃侧平举（单只）", "面拉"]],
    ["手臂", ["哑铃弯举（单只）", "绳索下压"]],
    ["核心", ["卷腹", "悬垂举腿"]],
  ];
  return {
    version: 3,
    exercises: groups.flatMap(([muscle, names]) =>
      names.map((name, i) => ({
        ...DEFAULT_EXERCISE_PREFERENCES,
        id: `${muscle}-${i}`,
        name,
        muscle,
        mode: (["引体向上", "俯卧撑", "卷腹", "悬垂举腿"].includes(name)
          ? "bodyweight"
          : name === "辅助引体向上"
            ? "assisted"
            : "weight") as Mode,
      })),
    ),
    templates: [],
    workouts: [],
    draft: null,
    bodyweights: [],
    settings: { restSeconds: 90, restAlert: true },
    restUntil: null,
    backup: {
      lastExportedAt: null,
      workoutsSinceExport: 0,
      snoozedUntil: null,
    },
  };
}

// Validate the whole file before replacing any local records.
export function validateData(input: unknown): AppData {
  const fail = (): never => {
    throw new Error("文件内容无效或版本不受支持，原数据未改动");
  };
  const obj = (v: unknown): Record<string, unknown> =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : fail();
  const str = (v: unknown, max = 2000): v is string =>
    typeof v === "string" && v.length <= max;
  const finite = (v: unknown): v is number =>
    typeof v === "number" &&
    Number.isFinite(v) &&
    v >= 0 &&
    v <= 8640000000000000;
  const seconds = (v: unknown) =>
    v === null ||
    (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 3600);
  const preferences = (e: Record<string, unknown>) => {
    if (
      !str(e.pinnedNote) ||
      !seconds(e.restSeconds) ||
      ![0.5, 1, 2.5, 5].includes(e.weightStep as number)
    )
      fail();
  };
  const mode = (v: unknown) =>
    ["weight", "bodyweight", "assisted"].includes(String(v));
  const array = (v: unknown, check: (v: Record<string, unknown>) => void) => {
    if (!Array.isArray(v) || v.length > 50000) fail();
    const ids = new Set();
    for (const item of v as unknown[]) {
      const o = obj(item);
      if (!str(o.id, 100) || !o.id || ids.has(o.id)) fail();
      ids.add(o.id);
      check(o);
    }
  };
  const entries = (v: unknown) =>
    array(v, (e) => {
      if (
        !str(e.exerciseId, 100) ||
        !str(e.name, 100) ||
        !e.name.trim() ||
        !mode(e.mode) ||
        !str(e.note)
      )
        fail();
      preferences(e);
      if (
        !str(e.instruction) ||
        (e.sourceEntryId !== undefined &&
          (!str(e.sourceEntryId, 100) || !e.sourceEntryId))
      )
        fail();
      array(e.sets, (s) => {
        if (
          !str(s.weight, 30) ||
          !str(s.reps, 30) ||
          !["normal", "warmup"].includes(String(s.kind)) ||
          typeof s.done !== "boolean"
        )
          fail();
        if (s.done && !validSet(s as unknown as LiftSet, e.mode as Mode))
          fail();
      });
    });
  const workout = (w: Record<string, unknown>, history: boolean) => {
    const dateOK = history
      ? validDate(w.date) && w.date <= dayKey()
      : w.date === "" || validDate(w.date);
    if (
      !str(w.id, 100) ||
      !w.id ||
      !str(w.name, 100) ||
      !dateOK ||
      !finite(w.startedAt) ||
      !str(w.note)
    )
      fail();
    if (
      !str(w.instructions) ||
      (w.templateId !== undefined && (!str(w.templateId, 100) || !w.templateId))
    )
      fail();
    if (
      history
        ? !finite(w.endedAt) || (w.endedAt as number) < (w.startedAt as number)
        : w.endedAt !== null
    )
      fail();
    entries(w.exercises);
    array(w.cardio, (c) => {
      if (
        !str(c.name, 100) ||
        !str(c.minutes, 30) ||
        !str(c.distance, 30) ||
        (history && !validCardio(c as unknown as Cardio))
      )
        fail();
    });
    if (history && !hasActivity(w as unknown as Workout)) fail();
  };
  const d = structuredClone(obj(input));
  if (d.version !== 1 && d.version !== 2 && d.version !== 3) fail();
  const inputVersion = d.version as 1 | 2 | 3;
  const legacy = inputVersion === 1;
  if (legacy) {
    // Old notes stay in their original scope; never infer pinned notes or template links.
    if (Array.isArray(d.exercises))
      d.exercises.forEach((value) => {
        const e = obj(value);
        for (const [key, fallback] of Object.entries(
          DEFAULT_EXERCISE_PREFERENCES,
        ))
          if (e[key] === undefined) e[key] = fallback;
      });
    const migrateEntries = (value: unknown) => {
      if (Array.isArray(value))
        value.forEach((item) => {
          const e = obj(item);
          for (const [key, fallback] of Object.entries({
            pinnedNote: "",
            instruction: "",
            restSeconds: null,
            weightStep: 2.5,
          }))
            if (e[key] === undefined) e[key] = fallback;
        });
    };
    if (Array.isArray(d.templates))
      d.templates.forEach((value) => migrateEntries(obj(value).exercises));
    const records = [
      ...(Array.isArray(d.workouts) ? d.workouts : []),
      ...(d.draft ? [d.draft] : []),
    ];
    records.forEach((value) => {
      const w = obj(value);
      if (w.instructions === undefined) w.instructions = "";
      migrateEntries(w.exercises);
    });
  }
  array(d.exercises, (e) => {
    if (
      !str(e.name, 100) ||
      !e.name.trim() ||
      !str(e.muscle, 30) ||
      !mode(e.mode)
    )
      fail();
    preferences(e);
    if (typeof e.favorite !== "boolean") fail();
  });
  array(d.templates, (t) => {
    if (!str(t.name, 100) || !t.name.trim() || !str(t.note)) fail();
    entries(t.exercises);
  });
  array(d.workouts, (w) => workout(w, true));
  if (d.draft !== null) workout(obj(d.draft), false);
  const weightDates = new Set<string>();
  array(d.bodyweights, (b) => {
    if (
      !validDate(b.date) ||
      (b.date as string) > dayKey() ||
      weightDates.has(b.date as string) ||
      !str(b.kg, 30) ||
      !numberOK(b.kg as string, true) ||
      Number(b.kg) > 1000
    )
      fail();
    weightDates.add(b.date as string);
  });
  const settings = obj(d.settings);
  if (inputVersion < 3) {
    if (settings.restAlert === undefined) settings.restAlert = true;
    d.version = 3;
  }
  if (
    typeof settings.restSeconds !== "number" ||
    !Number.isInteger(settings.restSeconds) ||
    settings.restSeconds < 0 ||
    settings.restSeconds > 3600 ||
    typeof settings.restAlert !== "boolean"
  )
    fail();
  if (d.restUntil !== null && !finite(d.restUntil)) fail();
  if (!legacy && d.backup === undefined) fail();
  const backup =
    d.backup === undefined
      ? {
          lastExportedAt: null,
          workoutsSinceExport: (d.workouts as unknown[]).length,
          snoozedUntil: null,
        }
      : obj(d.backup);
  if (
    (backup.lastExportedAt !== null && !finite(backup.lastExportedAt)) ||
    !Number.isInteger(backup.workoutsSinceExport) ||
    (backup.workoutsSinceExport as number) < 0 ||
    (backup.workoutsSinceExport as number) > 1000000 ||
    (backup.snoozedUntil !== null && !finite(backup.snoozedUntil))
  )
    fail();
  const data = d as unknown as AppData;
  if (data.draft && data.workouts.some((w) => w.id === data.draft!.id)) fail();
  const known = new Set(data.exercises.map((e) => e.id));
  const allEntries = [
    ...data.templates.flatMap((t) => t.exercises),
    ...data.workouts.flatMap((w) => w.exercises),
    ...(data.draft?.exercises ?? []),
  ];
  if (allEntries.some((e) => !known.has(e.exerciseId))) fail();
  return structuredClone({ ...data, backup: backup as AppData["backup"] });
}
export function backupJSON(data: AppData) {
  return JSON.stringify(
    { format: "lulian-backup", exportedAt: new Date().toISOString(), data },
    null,
    2,
  );
}
export function parseBackup(text: string) {
  if (text.length > 20 * 1024 * 1024)
    throw new Error("备份文件超过 20 MB，请检查是否选错文件");
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("无法读取 JSON，请选择鹿练导出的备份文件");
  }
  if (value?.format !== "lulian-backup") throw new Error("这不是鹿练备份文件");
  return validateData(value.data);
}
export function exportCSV(data: AppData) {
  const rows: unknown[][] = [
    [
      "日期",
      "训练",
      "类型",
      "动作",
      "负重口径",
      "组序号",
      "组类型",
      "重量kg",
      "次数",
      "完成",
      "有氧分钟",
      "距离km",
      "动作备注",
      "训练备注",
      "固定说明",
      "模板动作提示",
      "训练计划提示",
    ],
  ];
  for (const w of [...data.workouts].sort((a, b) =>
    a.date.localeCompare(b.date),
  )) {
    for (const e of w.exercises)
      e.sets.forEach((s, i) =>
        rows.push([
          w.date,
          w.name,
          "力量",
          e.name,
          e.mode === "bodyweight"
            ? "自重"
            : e.mode === "assisted"
              ? "辅助重量"
              : "外部负重",
          i + 1,
          s.kind === "warmup" ? "热身" : "正式",
          e.mode === "bodyweight" ? "" : s.weight,
          s.reps,
          s.done ? "是" : "否",
          "",
          "",
          e.note,
          w.note,
          e.pinnedNote,
          e.instruction,
          w.instructions,
        ]),
      );
    for (const c of w.cardio)
      rows.push([
        w.date,
        w.name,
        "有氧",
        c.name,
        "",
        "",
        "",
        "",
        "",
        "是",
        c.minutes,
        c.distance,
        "",
        w.note,
        "",
        "",
        w.instructions,
      ]);
  }
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[\s]*[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

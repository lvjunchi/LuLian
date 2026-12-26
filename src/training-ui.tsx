import { useState } from "react";
import type { AppData, Exercise, Template, Workout } from "./domain";
import { Modal, fmt } from "./components";
import {
  deleteExercise,
  exerciseInUse,
  mergeExercises,
  moveExercise,
  renameExercise,
  templateChanges,
  workoutProgress,
} from "./training";

const modeName = (mode: Exercise["mode"]) =>
  mode === "weight"
    ? "外部负重"
    : mode === "bodyweight"
      ? "自重"
      : "辅助重量";

export function ExercisePreferencesEditor({
  exercise,
  onSave,
  onClose,
}: {
  exercise: Exercise;
  onSave: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(exercise);
  return (
    <Modal title={`${exercise.name} · 动作偏好`} onClose={onClose}>
      <form
        className="sheet-body"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value);
        }}
      >
        <label>
          固定说明
          <textarea
            rows={3}
            maxLength={2000}
            value={value.pinnedNote}
            placeholder="座椅第几档、握距、器械设置…"
            onChange={(e) =>
              setValue((v) => ({ ...v, pinnedNote: e.target.value }))
            }
          />
        </label>
        <label>
          组间休息
          <select
            value={value.restSeconds ?? "default"}
            onChange={(e) =>
              setValue((v) => ({
                ...v,
                restSeconds:
                  e.target.value === "default" ? null : Number(e.target.value),
              }))
            }
          >
            <option value="default">沿用全局默认</option>
            {[
              0,
              30,
              60,
              90,
              120,
              180,
              240,
              300,
              ...(value.restSeconds !== null ? [value.restSeconds] : []),
            ]
              .filter((n, i, all) => all.indexOf(n) === i)
              .sort((a, b) => a - b)
              .map((s) => (
                <option key={s} value={s}>
                  {s ? `${s} 秒` : "不自动计时"}
                </option>
              ))}
          </select>
        </label>
        {value.mode !== "bodyweight" && (
          <label>
            重量微调步长
            <select
              value={value.weightStep}
              onChange={(e) =>
                setValue((v) => ({ ...v, weightStep: Number(e.target.value) }))
              }
            >
              {[0.5, 1, 2.5, 5].map((s) => (
                <option key={s} value={s}>
                  {s} kg
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="check-label">
          <input
            type="checkbox"
            checked={value.favorite}
            onChange={(e) =>
              setValue((v) => ({ ...v, favorite: e.target.checked }))
            }
          />
          加入常用动作
        </label>
        <p>
          用于当前和之后的训练。已有历史保留当时的说明；今天的状态请写在当次备注中。
        </p>
        <button className="primary full" type="submit">
          保存动作偏好
        </button>
      </form>
    </Modal>
  );
}

export function ExerciseManager({
  data,
  update,
  notify,
  onClose,
}: {
  data: AppData;
  update: (fn: (data: AppData) => AppData) => void;
  notify: (message: string) => void;
  onClose: () => void;
}) {
  const [renameId, setRenameId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [mergeSource, setMergeSource] = useState("");
  const [mergeTarget, setMergeTarget] = useState("");
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("全部");
  const keyword = search.trim().toLocaleLowerCase();
  const muscleOptions = [
    "全部",
    ...new Set(data.exercises.map((e) => e.muscle)),
  ];
  const shown = data.exercises
    .map((exercise, index) => ({ exercise, index }))
    .filter(
      ({ exercise }) =>
        (!keyword ||
          exercise.name.toLocaleLowerCase().includes(keyword)) &&
        (muscle === "全部" || exercise.muscle === muscle),
    );
  const source = data.exercises.find((e) => e.id === mergeSource);
  const targets = data.exercises.filter(
    (e) => e.id !== mergeSource && (!source || e.mode === source.mode),
  );
  const submitRename = (exercise: Exercise) => {
    const name = renameValue.trim();
    if (!name) {
      notify("请填写动作名称");
      return;
    }
    if (
      data.exercises.some(
        (e) => e.id !== exercise.id && e.mode === exercise.mode && e.name === name,
      )
    ) {
      notify("已有同名同口径动作，可以直接合并它们");
      return;
    }
    update((d) => renameExercise(d, exercise.id, name));
    setRenameId("");
    notify("动作已重命名");
  };
  const submitMerge = () => {
    const target = data.exercises.find((e) => e.id === mergeTarget);
    if (!source || !target || source.id === target.id) return;
    if (source.mode !== target.mode) {
      notify("请选择相同负重口径的动作");
      return;
    }
    if (
      !confirm(
        `将「${source.name}」合并到「${target.name}」？原动作会被删除，已有训练和模板记录会转到目标动作。`,
      )
    )
      return;
    update((d) => mergeExercises(d, source.id, target.id));
    setMergeSource("");
    setMergeTarget("");
    notify("动作已合并");
  };
  return (
    <Modal title="动作库管理" wide onClose={onClose}>
      <div className="sheet-body">
        <p>
          重命名会同步已有训练和模板中的动作名称；删除只允许未使用的动作；合并会把重复动作的记录转入同口径动作。
        </p>
        <div className="manager-filters">
          <input
            className="search"
            aria-label="搜索动作库"
            placeholder="搜索动作名称…"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="chips">
            {muscleOptions.map((m) => (
              <button
                className={muscle === m ? "chip active" : "chip"}
                key={m}
                onClick={() => setMuscle(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="exercise-manager-list">
          {shown.map(({ exercise, index }) => {
            const used = exerciseInUse(data, exercise.id);
            return (
              <div className="manager-row" key={exercise.id}>
                {renameId === exercise.id ? (
                  <form
                    className="manager-rename"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitRename(exercise);
                    }}
                  >
                    <input
                      aria-label={`重命名${exercise.name}`}
                      value={renameValue}
                      maxLength={100}
                      onChange={(e) => setRenameValue(e.target.value)}
                      autoFocus
                    />
                    <button className="primary compact" type="submit">
                      保存
                    </button>
                    <button
                      className="text-btn"
                      type="button"
                      onClick={() => setRenameId("")}
                    >
                      取消
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="manager-title">
                      <strong>{exercise.name}</strong>
                      <small>
                        {exercise.muscle} · {modeName(exercise.mode)}
                        {used ? " · 已使用" : " · 未使用"}
                      </small>
                    </div>
                    <div className="manager-actions">
                      <button
                        className="text-btn"
                        aria-label={`上移${exercise.name}`}
                        disabled={index === 0}
                        onClick={() => update((d) => moveExercise(d, exercise.id, -1))}
                      >
                        ↑
                      </button>
                      <button
                        className="text-btn"
                        aria-label={`下移${exercise.name}`}
                        disabled={index === data.exercises.length - 1}
                        onClick={() => update((d) => moveExercise(d, exercise.id, 1))}
                      >
                        ↓
                      </button>
                      <button
                        className="text-btn"
                        onClick={() => {
                          setRenameId(exercise.id);
                          setRenameValue(exercise.name);
                        }}
                      >
                        重命名
                      </button>
                      <button
                        className="text-btn danger-text"
                        disabled={used}
                        onClick={() => {
                          if (confirm(`删除动作「${exercise.name}」？`)) {
                            update((d) => deleteExercise(d, exercise.id));
                            notify("动作已删除");
                          }
                        }}
                      >
                        删除
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
          {!shown.length && (
            <p className="chart-empty">
              {data.exercises.length ? "没有匹配的动作。" : "动作库为空。"}
            </p>
          )}
        </div>
        <section className="manager-merge">
          <h3>合并重复动作</h3>
          <p>
            只合并相同负重口径的动作，历史训练、模板和草稿里的记录会一起转到目标动作。
          </p>
          <div className="form-row">
            <label>
              重复动作
              <select
                value={mergeSource}
                onChange={(e) => {
                  setMergeSource(e.target.value);
                  setMergeTarget("");
                }}
              >
                <option value="">请选择</option>
                {data.exercises.map((exercise) => (
                  <option key={exercise.id} value={exercise.id}>
                    {exercise.name}（{modeName(exercise.mode)} ·{" "}
                    {exercise.muscle}）
                  </option>
                ))}
              </select>
            </label>
            <label>
              合并到
              <select
                value={mergeTarget}
                disabled={!source}
                onChange={(e) => setMergeTarget(e.target.value)}
              >
                <option value="">请选择</option>
                {targets.map((exercise) => (
                  <option key={exercise.id} value={exercise.id}>
                    {exercise.name} · {exercise.muscle}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            className="outline full"
            disabled={!source || !mergeTarget}
            onClick={submitMerge}
          >
            合并动作
          </button>
        </section>
      </div>
    </Modal>
  );
}

export function WorkoutProgress({
  workout,
  history,
}: {
  workout: Workout;
  history: Workout[];
}) {
  const progress = workoutProgress(history, workout);
  if (!progress.length) return null;
  return (
    <section className="card progress-summary">
      <h2>本次变化</h2>
      {progress.map((item) => (
        <div className="progress-item" key={`${item.id}:${item.mode}`}>
          <h3>{item.name}</h3>
          {item.baseline ? (
            <p>首次正式记录 · 从这里建立基线</p>
          ) : (
            <>
              <p>
                对比 {item.previous!.date}：正式组 {item.previous!.sets} →{" "}
                {item.current.sets} 组，合计 {item.previous!.reps} →{" "}
                {item.current.reps} 次
              </p>
              {item.current.volume !== null && (
                <p>
                  正式容量 {fmt(item.previous!.volume!)} →{" "}
                  {fmt(item.current.volume)} kg·次
                </p>
              )}
              {!item.records.length && (
                <p className="muted small">
                  这次没有新增个人纪录，完成的训练同样值得记录。
                </p>
              )}
            </>
          )}
          {item.records.map((record) => (
            <p className="record-badge" key={record}>
              ✦ {record}
            </p>
          ))}
        </div>
      ))}
      <p className="footnote">
        只比较同动作、同负重口径的已完成正式组。总量变化不直接代表训练效果，首次记录不标为新纪录。
      </p>
    </section>
  );
}

export function TemplateUpdateDialog({
  template,
  workout,
  onApply,
  onClose,
}: {
  template: Template;
  workout: Workout;
  onApply: (choice: "values" | "full") => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<"keep" | "values" | "full">("keep");
  const diff = templateChanges(template, workout);
  return (
    <Modal title="是否更新原模板？" onClose={onClose}>
      <div className="sheet-body">
        <p>
          训练记录已单独保存。下面对比的是「{template.name}
          」当前设置与本次训练。
        </p>
        {diff.structure.length > 0 && (
          <ul className="template-differences">
            {diff.structure.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {diff.values.length > 0 && (
          <p>已完成组的数字变化：{diff.values.join("、")}</p>
        )}
        {!diff.changed && <p>与当前模板一致，无需更新。</p>}
        <label className="choice-row">
          <input
            type="radio"
            name="template-update"
            checked={choice === "keep"}
            onChange={() => setChoice("keep")}
          />
          <span>
            <strong>保留原模板</strong>
            <small>仅保存本次训练，模板不变</small>
          </span>
        </label>
        <label className="choice-row">
          <input
            type="radio"
            name="template-update"
            disabled={!diff.values.length}
            checked={choice === "values"}
            onChange={() => setChoice("values")}
          />
          <span>
            <strong>只更新目标数字</strong>
            <small>用已完成组更新对应目标，保留原动作、组数与顺序</small>
          </span>
        </label>
        <label className="choice-row">
          <input
            type="radio"
            name="template-update"
            disabled={!diff.changed}
            checked={choice === "full"}
            onChange={() => setChoice("full")}
          />
          <span>
            <strong>同步动作、组数和目标</strong>
            <small>
              按本次安排替换模板；未完成组仍仅作为目标。当次感受不会写入模板
            </small>
          </span>
        </label>
        <button
          className="primary full"
          onClick={() => (choice === "keep" ? onClose() : onApply(choice))}
        >
          {choice === "keep" ? "保留原模板并关闭" : "确认更新模板"}
        </button>
      </div>
    </Modal>
  );
}

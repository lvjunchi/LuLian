import { useMemo, useState } from "react";
import type { Entry, LiftSet, Workout } from "./domain";
import { adjustNumber, dayKey, newSet, validSet, uid } from "./domain";
import { Icon, Modal, shortDate } from "./components";
import { exerciseHistory, fillReference, matchingSet } from "./training";

function SetNumber({
  label,
  value,
  step,
  minimum = 0,
  onChange,
  notify,
}: {
  label: string;
  value: string;
  step: number;
  minimum?: number;
  onChange: (value: string) => void;
  notify: (message: string) => void;
}) {
  const adjust = (delta: number) => {
    const next = adjustNumber(value, delta, minimum);
    if (next === null) notify("请先输入有效数字，再使用微调");
    else onChange(next);
  };
  return (
    <div className="set-number">
      <input
        aria-label={label}
        inputMode={minimum ? "numeric" : "decimal"}
        autoComplete="off"
        type="text"
        maxLength={minimum ? 5 : 8}
        value={value}
        placeholder="—"
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="number-steps">
        <button
          type="button"
          aria-label={`${label}减少${step}`}
          onClick={() => adjust(-step)}
        >
          −
        </button>
        <button
          type="button"
          aria-label={`${label}增加${step}`}
          onClick={() => adjust(step)}
        >
          ＋
        </button>
      </div>
    </div>
  );
}
export function WorkEditor({
  workout: w,
  onChange,
  history,
  template = false,
  onPick,
  restSeconds,
  onRest,
  onPreferences,
  notify,
}: {
  workout: Workout;
  onChange: (w: Workout) => void;
  history: Workout[];
  template?: boolean;
  onPick: (replace?: string) => void;
  restSeconds: number;
  onRest: (seconds: number) => void;
  onPreferences?: (exerciseId: string) => void;
  notify: (s: string) => void;
}) {
  const [referenceScope, setReferenceScope] = useState("all");
  const [historyEntryId, setHistoryEntryId] = useState("");
  const historyEntry = w.exercises.find((e) => e.id === historyEntryId);
  const templateOnly = referenceScope === "template";
  const entrySignature = w.exercises
    .map(
      (e) =>
        `${e.id}:${e.exerciseId}:${e.mode}:${e.sourceEntryId ?? ""}`,
    )
    .join("|");
  const previousByEntry = useMemo(() => {
    const result = new Map<string, ReturnType<typeof exerciseHistory>>();
    for (const entry of w.exercises)
      result.set(entry.id, exerciseHistory(history, entry, w, templateOnly));
    return result;
    // Only reference-relevant shape changes require rescanning history.
  }, [
    history,
    w.id,
    w.date,
    w.startedAt,
    w.templateId,
    entrySignature,
    templateOnly,
  ]);
  const historySessions = historyEntry
    ? (previousByEntry.get(historyEntry.id) ?? [])
    : [];
  const changeEntry = (id: string, fn: (e: Entry) => Entry) =>
    onChange({
      ...w,
      exercises: w.exercises.map((e) => (e.id === id ? fn(e) : e)),
    });
  const changeSet = (id: string, sid: string, values: Partial<LiftSet>) =>
    changeEntry(id, (e) => ({
      ...e,
      sets: e.sets.map((s) => (s.id === sid ? { ...s, ...values } : s)),
    }));
  return (
    <div className="work-editor">
      <div className="card workout-meta">
        <label>
          {template ? "模板名称" : "训练名称"}
          <input
            value={w.name}
            maxLength={100}
            onChange={(e) => onChange({ ...w, name: e.target.value })}
            placeholder="例如：胸肩三头"
          />
        </label>
        {!template && (
          <label>
            训练日期
            <input
              type="date"
              value={w.date}
              max={dayKey()}
              onChange={(e) => onChange({ ...w, date: e.target.value })}
            />
          </label>
        )}
      </div>
      {!template && w.instructions && (
        <div className="plan-guidance">
          <strong>本次计划提示</strong>
          <p>{w.instructions}</p>
        </div>
      )}
      {!template && w.templateId && (
        <label className="reference-scope">
          上次数据参考范围
          <select
            value={referenceScope}
            onChange={(e) => setReferenceScope(e.target.value)}
          >
            <option value="all">该动作最近一次</option>
            <option value="template">同一模板中的上次</option>
          </select>
        </label>
      )}
      {w.exercises.map((entry, index) => {
        const previous = previousByEntry.get(entry.id)?.[0];
        return (
          <section className="card exercise" key={entry.id}>
            <div className="exercise-title">
              <span className="exercise-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <h3>
                  {template ? (
                    entry.name
                  ) : (
                    <button
                      className="exercise-name"
                      onClick={() => setHistoryEntryId(entry.id)}
                    >
                      {entry.name}
                    </button>
                  )}
                </h3>
                <small>
                  {entry.mode === "bodyweight"
                    ? "自重 · 记录次数"
                    : entry.mode === "assisted"
                      ? "辅助重量 kg · 越小辅助越少"
                      : "外部负重 kg"}
                </small>
              </div>
            </div>
            <div className="exercise-preferences">
              <span>
                休息{" "}
                {entry.restSeconds === null
                  ? `默认 ${restSeconds}`
                  : entry.restSeconds}{" "}
                秒
                {entry.mode !== "bodyweight"
                  ? ` · 步长 ${entry.weightStep} kg`
                  : ""}
              </span>
              {onPreferences && (
                <button onClick={() => onPreferences(entry.exerciseId)}>
                  动作偏好
                </button>
              )}
            </div>
            {entry.pinnedNote && (
              <div className="pinned-note">
                <strong>固定说明</strong>
                <p>{entry.pinnedNote}</p>
              </div>
            )}
            {!template && entry.instruction && (
              <div className="plan-guidance">
                <strong>模板动作提示</strong>
                <p>{entry.instruction}</p>
              </div>
            )}
            <div className="exercise-tools">
              <button onClick={() => onPick(entry.id)}>替换</button>
              <button
                aria-label={`上移动作${entry.name}`}
                disabled={index === 0}
                onClick={() => {
                  const entries = [...w.exercises];
                  [entries[index - 1], entries[index]] = [
                    entries[index],
                    entries[index - 1],
                  ];
                  onChange({ ...w, exercises: entries });
                }}
              >
                ↑ 上移
              </button>
              <button
                disabled={index === w.exercises.length - 1}
                onClick={() => {
                  const entries = [...w.exercises];
                  [entries[index], entries[index + 1]] = [
                    entries[index + 1],
                    entries[index],
                  ];
                  onChange({ ...w, exercises: entries });
                }}
              >
                ↓ 下移
              </button>
              <button
                className="danger-text"
                onClick={() => {
                  if (
                    !entry.sets.some((s) => s.done) ||
                    confirm(`移除「${entry.name}」及其已完成记录？`)
                  )
                    onChange({
                      ...w,
                      exercises: w.exercises.filter((e) => e.id !== entry.id),
                    });
                }}
              >
                移除
              </button>
            </div>
            {!template && (
              <div className="previous">
                <span>
                  {previous
                    ? `上次 ${previous.date} · ${previous.sets.filter((s) => s.done).length} 组完成，逐组点参考数据带入`
                    : "暂无此范围内的已完成记录"}
                </span>
                <button onClick={() => setHistoryEntryId(entry.id)}>
                  最近记录
                </button>
              </div>
            )}
            <div className="set-head">
              <span>组 / 类型</span>
              <span>{entry.mode === "assisted" ? "辅助 kg" : "重量 kg"}</span>
              <span>次数</span>
              <span>{template ? "目标" : "完成"}</span>
            </div>
            {entry.sets.map((set, i) => (
              <div
                className={`set-row ${set.done ? "completed" : ""}`}
                key={set.id}
              >
                <div className="set-index">
                  <button
                    className={`set-kind ${set.kind}`}
                    title="点击切换热身组或正式组"
                    aria-label={`第${i + 1}组，${set.kind === "warmup" ? "热身组" : "正式组"}，点击切换`}
                    onClick={() =>
                      changeSet(entry.id, set.id, {
                        kind: set.kind === "warmup" ? "normal" : "warmup",
                      })
                    }
                  >
                    {set.kind === "warmup" ? "热身" : i + 1}
                  </button>
                  <button
                    className="remove-set"
                    aria-label={`删除第${i + 1}组`}
                    onClick={() => {
                      if (!set.done || confirm("删除这个已完成的组？"))
                        changeEntry(entry.id, (e) => ({
                          ...e,
                          sets: e.sets.filter((s) => s.id !== set.id),
                        }));
                    }}
                  >
                    删除
                  </button>
                </div>
                {entry.mode === "bodyweight" ? (
                  <span className="bodyweight-label">自重</span>
                ) : (
                  <SetNumber
                    label={`${entry.name}第${i + 1}组重量`}
                    value={set.weight}
                    step={entry.weightStep}
                    notify={notify}
                    onChange={(weight) =>
                      changeSet(entry.id, set.id, { weight, done: false })
                    }
                  />
                )}
                <SetNumber
                  label={`${entry.name}第${i + 1}组次数`}
                  value={set.reps}
                  step={1}
                  minimum={1}
                  notify={notify}
                  onChange={(reps) =>
                    changeSet(entry.id, set.id, { reps, done: false })
                  }
                />
                <div className="set-tools">
                  {!template ? (
                    <button
                      className={`check-btn ${set.done ? "checked" : ""}`}
                      aria-label={`第${i + 1}组${set.done ? "取消完成" : "标记完成"}`}
                      aria-pressed={set.done}
                      onClick={() => {
                        if (!set.done && !validSet(set, entry.mode)) {
                          notify("请填写有效重量和次数，次数须为正整数");
                          return;
                        }
                        changeSet(entry.id, set.id, { done: !set.done });
                        const seconds = entry.restSeconds ?? restSeconds;
                        if (!set.done) onRest(seconds);
                      }}
                    >
                      <Icon name="check" size={22} />
                    </button>
                  ) : (
                    <span className="set-target">待练</span>
                  )}
                  <button
                    className="copy-set"
                    disabled={i === 0}
                    aria-label={`第${i + 1}组复制上一组数据`}
                    onClick={() => {
                      if (
                        set.done &&
                        !confirm(
                          "复制上一组会覆盖本组数据，并取消完成状态。继续？",
                        )
                      )
                        return;
                      const previous = entry.sets[i - 1];
                      if (previous)
                        changeSet(entry.id, set.id, {
                          weight: previous.weight,
                          reps: previous.reps,
                          done: false,
                        });
                    }}
                  >
                    复制
                  </button>
                </div>
                {!template &&
                  previous &&
                  (() => {
                    const reference = matchingSet(entry.sets, i, previous.sets);
                    return reference?.done ? (
                      <button
                        className="set-reference"
                        onClick={() => {
                          if (
                            set.done &&
                            !confirm(
                              "带入上次将替换本组数据，并取消完成状态。继续？",
                            )
                          )
                            return;
                          changeEntry(entry.id, (value) =>
                            fillReference(value, set.id, reference),
                          );
                        }}
                      >
                        上次 {shortDate(previous.date)}：
                        {entry.mode === "bodyweight"
                          ? "自重"
                          : `${reference.weight} kg`}{" "}
                        × {reference.reps} 次 · 填入本组
                      </button>
                    ) : null;
                  })()}
              </div>
            ))}
            <button
              className="add-set"
              onClick={() =>
                changeEntry(entry.id, (e) => ({
                  ...e,
                  sets: [...e.sets, newSet(e.sets.at(-1))],
                }))
              }
            >
              <Icon name="plus" size={16} />
              添加一组 · 复制上一组数据
            </button>
            <p className="set-hint">
              复制会沿用上一组数字 · 点击组号切换热身 / 正式
            </p>
            <input
              className="note-input"
              value={entry.note}
              maxLength={2000}
              placeholder={
                template
                  ? "模板提示，每次使用这套模板时展示…"
                  : "当次感受，例如最后一组有借力…"
              }
              aria-label={`${entry.name}备注`}
              onChange={(e) =>
                changeEntry(entry.id, (v) => ({ ...v, note: e.target.value }))
              }
            />
          </section>
        );
      })}
      <button className="outline full add-exercise" onClick={() => onPick()}>
        <Icon name="plus" size={20} />
        添加动作
      </button>
      {!template && (
        <section className="card cardio">
          <div className="section-head">
            <h3>有氧记录</h3>
            <button
              className="text-btn"
              onClick={() =>
                onChange({
                  ...w,
                  cardio: [
                    ...w.cardio,
                    { id: uid(), name: "跑步", minutes: "", distance: "" },
                  ],
                })
              }
            >
              ＋ 添加
            </button>
          </div>
          {w.cardio.length === 0 && (
            <p className="muted small">偶尔跑跑步、骑骑车，也记在这里。</p>
          )}
          {w.cardio.map((c) => (
            <div className="cardio-item" key={c.id}>
              <label>
                运动类型
                <input
                  maxLength={100}
                  value={c.name}
                  onChange={(e) =>
                    onChange({
                      ...w,
                      cardio: w.cardio.map((v) =>
                        v.id === c.id ? { ...v, name: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
              <div className="form-row">
                <label>
                  时长（分钟）
                  <input
                    inputMode="decimal"
                    maxLength={8}
                    value={c.minutes}
                    onChange={(e) =>
                      onChange({
                        ...w,
                        cardio: w.cardio.map((v) =>
                          v.id === c.id ? { ...v, minutes: e.target.value } : v,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  距离（km，可选）
                  <input
                    inputMode="decimal"
                    maxLength={8}
                    value={c.distance}
                    onChange={(e) =>
                      onChange({
                        ...w,
                        cardio: w.cardio.map((v) =>
                          v.id === c.id
                            ? { ...v, distance: e.target.value }
                            : v,
                        ),
                      })
                    }
                  />
                </label>
              </div>
              <button
                className="text-btn danger-text"
                onClick={() =>
                  onChange({
                    ...w,
                    cardio: w.cardio.filter((v) => v.id !== c.id),
                  })
                }
              >
                移除此项
              </button>
            </div>
          ))}
        </section>
      )}
      <label className="card block-label">
        {template ? "模板备注" : "训练感受"}
        <textarea
          maxLength={2000}
          value={w.note}
          placeholder={
            template
              ? "每次使用这套模板时展示的训练提示…"
              : "记录本次精力、状态和训练感受…"
          }
          rows={2}
          onChange={(e) => onChange({ ...w, note: e.target.value })}
        />
      </label>
      <p className="footnote">
        {template
          ? "模板中的组只作为目标，新训练需要逐组勾选完成。"
          : "预填数据不会自动算作完成。热身组保留记录，不计入正式训练容量。"}
      </p>
      {historyEntry && (
        <Modal
          title={`${historyEntry.name} · 最近记录`}
          onClose={() => setHistoryEntryId("")}
        >
          <div className="sheet-body">
            {historySessions.slice(0, 3).map((session) => (
              <section className="reference-session" key={session.workoutId}>
                <strong>{session.date}</strong>
                <p>
                  {session.sets
                    .filter((s) => s.done)
                    .map(
                      (s) =>
                        `${s.kind === "warmup" ? "热身 " : ""}${historyEntry.mode === "bodyweight" ? "自重" : `${s.weight} kg`} × ${s.reps} 次`,
                    )
                    .join(" / ")}
                </p>
                {session.notes && (
                  <p className="muted">当次备注：{session.notes}</p>
                )}
              </section>
            ))}
            {!historySessions.length && (
              <p>还没有早于本次训练的已完成记录。</p>
            )}
            <p className="footnote">
              参考范围与训练日期一致；只有实际完成的组会显示。
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}

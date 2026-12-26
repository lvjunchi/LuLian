import { useMemo, useState } from "react";
import type { AppData } from "../domain";
import {
  dayKey,
  muscleVolumes,
  trainingPeriods,
  volume,
  weekSummary,
} from "../domain";
import { Empty, Icon, Trend, fmt, shortDate } from "../components";
import type { Tab } from "../components";
import { personalRecords } from "../training";

type Props = {
  data: AppData;
  update: (fn: (data: AppData) => AppData) => void;
  setDetailId: (id: string) => void;
  setTab: (tab: Tab) => void;
  setSelectedDay: (day: string) => void;
  setBodyDate: (day: string) => void;
  setBodyKg: (kg: string) => void;
  setBodyForm: (open: boolean) => void;
};
export default function StatisticsPage({
  data,
  update,
  setDetailId,
  setTab,
  setSelectedDay,
  setBodyDate,
  setBodyKg,
  setBodyForm,
}: Props) {
  const [statExercise, setStatExercise] = useState("");
  const [metric, setMetric] = useState<"weight" | "volume">("weight");
  const [periodUnit, setPeriodUnit] = useState<"week" | "month">("week");
  const [periodMetric, setPeriodMetric] = useState<"volume" | "count">(
    "volume",
  );
  const todayKey = dayKey();
  const sorted = useMemo(
    () =>
      [...data.workouts].sort(
        (a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt,
      ),
    [data.workouts],
  );
  const { week, weekDays } = useMemo(
    () => weekSummary(data.workouts),
    [data.workouts, todayKey],
  );
  const periods = useMemo(
    () => trainingPeriods(data.workouts, periodUnit),
    [data.workouts, periodUnit, todayKey],
  );
  const periodPoints = useMemo(
    () =>
      periods.map((p) => ({
        id: p.start,
        date: p.start,
        value: periodMetric === "volume" ? p.volume : p.count,
      })),
    [periods, periodMetric],
  );
  const muscles = useMemo(
    () => muscleVolumes(data.workouts, data.exercises),
    [data.workouts, data.exercises],
  );
  const maxMuscleVolume = muscles[0]?.volume ?? 0;
  const records = useMemo(
    () => personalRecords(data.workouts, data.exercises),
    [data.workouts, data.exercises],
  );
  const periodLabel = (start: string, end: string) =>
    periodUnit === "week"
      ? `${shortDate(start)}–${shortDate(end)}`
      : `${start.slice(0, 4)} 年 ${Number(start.slice(5, 7))} 月`;
  const statsExercises = useMemo(
    () =>
      data.exercises.filter((e) =>
        data.workouts.some((w) =>
          w.exercises.some(
            (v) =>
              v.exerciseId === e.id &&
              v.sets.some((s) => s.done && s.kind === "normal"),
          ),
        ),
      ),
    [data.exercises, data.workouts],
  );
  const selectedExercise =
    statsExercises.find((e) => e.id === statExercise) ?? statsExercises[0];
  const points = useMemo(
    () =>
      selectedExercise
        ? [...sorted].reverse().flatMap((w) => {
            const sets = w.exercises
              .filter(
                (e) =>
                  e.exerciseId === selectedExercise.id &&
                  e.mode === selectedExercise.mode,
              )
              .flatMap((e) =>
                e.sets.filter((s) => s.done && s.kind === "normal"),
              );
            if (!sets.length) return [];
            const value =
              selectedExercise.mode === "weight"
                ? metric === "volume"
                  ? sets.reduce(
                      (n, s) => n + Number(s.weight) * Number(s.reps),
                      0,
                    )
                  : Math.max(...sets.map((s) => Number(s.weight)))
                : selectedExercise.mode === "bodyweight"
                  ? Math.max(...sets.map((s) => Number(s.reps)))
                  : Math.min(...sets.map((s) => Number(s.weight)));
            return [{ id: w.id, date: w.date, value }];
          })
        : [],
    [metric, selectedExercise, sorted],
  );
  const bodyPoints = useMemo(
    () =>
      [...data.bodyweights]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((b) => ({ id: b.id, date: b.date, value: Number(b.kg) })),
    [data.bodyweights],
  );

  return (
    <>
      <section className="card week-card">
        <div className="section-head">
          <h2>这一周的坚持</h2>
          <span className="pill">周一至周日</span>
        </div>
        <div className="week-total">
          <strong>{week.length}</strong>
          <span>
            次训练 · {fmt(week.reduce((n, w) => n + volume(w), 0))}{" "}
            kg·次正式容量
          </span>
        </div>
        <div className="week-days">
          {weekDays.map((d, i) => (
            <button
              key={d}
              disabled={!week.some((w) => w.date === d)}
              className={`${week.some((w) => w.date === d) ? "trained" : ""} ${d === dayKey() ? "today" : ""}`}
              onClick={() => {
                setSelectedDay(d);
                setDetailId("");
                setTab("history");
              }}
            >
              <span>{["一", "二", "三", "四", "五", "六", "日"][i]}</span>
              <i>{week.filter((w) => w.date === d).length || "·"}</i>
            </button>
          ))}
        </div>
      </section>
      <section className="card stat-card">
        <div className="section-head">
          <h2>训练量趋势</h2>
          <span className="pill">
            近 {periodUnit === "week" ? "8 周" : "6 个月"}
          </span>
        </div>
        <div className="segmented">
          <button
            className={periodUnit === "week" ? "active" : ""}
            onClick={() => setPeriodUnit("week")}
          >
            按周
          </button>
          <button
            className={periodUnit === "month" ? "active" : ""}
            onClick={() => setPeriodUnit("month")}
          >
            按月
          </button>
        </div>
        <div className="segmented">
          <button
            className={periodMetric === "volume" ? "active" : ""}
            onClick={() => setPeriodMetric("volume")}
          >
            正式容量
          </button>
          <button
            className={periodMetric === "count" ? "active" : ""}
            onClick={() => setPeriodMetric("count")}
          >
            训练次数
          </button>
        </div>
        <p className="muted small">
          训练次数按有活动记录的日期统计，容量仅包含外部负重动作的已完成正式组。
        </p>
        {data.workouts.length ? (
          <>
            <Trend
              points={periodPoints}
              unit={periodMetric === "volume" ? "kg·次" : "次"}
              dateLabel={(date) =>
                periodUnit === "week"
                  ? shortDate(date)
                  : `${Number(date.slice(5, 7))}月`
              }
            />
            <div className="data-rows">
              {[...periods].reverse().map((p) => (
                <div className="period-row" key={p.start}>
                  <span>{periodLabel(p.start, p.end)}</span>
                  <strong>
                    {fmt(periodMetric === "volume" ? p.volume : p.count)}{" "}
                    {periodMetric === "volume" ? "kg·次" : "次"}
                  </strong>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="chart-empty">
            完成训练后，这里会显示每周或每月的训练量变化。
          </p>
        )}
      </section>
      <section className="card stat-card">
        <div className="section-head">
          <h2>肌群容量分布</h2>
          <span className="pill">累计</span>
        </div>
        {muscles.length ? (
          <>
            <div className="muscle-bars">
              {muscles.map(({ muscle, volume: amount }) => (
                <div className="muscle-row" key={muscle}>
                  <span>{muscle}</span>
                  <div className="muscle-track">
                    <i
                      style={{
                        width: `${Math.max(4, (amount / maxMuscleVolume) * 100)}%`,
                      }}
                    />
                  </div>
                  <strong>{fmt(amount)}</strong>
                </div>
              ))}
            </div>
            <p className="footnote">
              仅统计外部负重动作已完成正式组的重量 ×
              次数，数值单位为 kg·次，不含热身、自重和辅助。
            </p>
          </>
        ) : (
          <p className="chart-empty">
            完成外部负重动作的正式组后，这里会显示各肌群容量分布。
          </p>
        )}
      </section>
      <section className="card stat-card">
        <div className="section-head">
          <h2>个人纪录</h2>
          <span className="pill">最佳表现</span>
        </div>
        {records.length ? (
          <>
            <div className="data-rows record-rows">
              {records.map((record) => (
                <button
                  key={`${record.exerciseId}:${record.mode}`}
                  onClick={() => {
                    setDetailId(record.workoutId);
                    setTab("history");
                  }}
                >
                  <span>{record.name}</span>
                  <strong>
                    {record.detail} · {shortDate(record.date)}
                  </strong>
                  <Icon name="arrow" size={16} />
                </button>
              ))}
            </div>
            <p className="footnote">
              外部负重取最大重量（同重量取更高次数），自重取最多次数，辅助重量取最小辅助重量；点击可查看对应训练。
            </p>
          </>
        ) : (
          <p className="chart-empty">
            完成动作的正式组后，这里会汇总每个动作的最佳表现。
          </p>
        )}
      </section>
      <section className="card stat-card">
        <h2>动作进步</h2>
        {statsExercises.length ? (
          <>
            <label className="sr-only" htmlFor="stat-exercise">
              选择统计动作
            </label>
            <select
              id="stat-exercise"
              value={selectedExercise?.id}
              onChange={(e) => setStatExercise(e.target.value)}
            >
              {statsExercises.map((e) => (
                <option value={e.id} key={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            {selectedExercise?.mode === "weight" && (
              <div className="segmented">
                <button
                  className={metric === "weight" ? "active" : ""}
                  onClick={() => setMetric("weight")}
                >
                  单组最大重量
                </button>
                <button
                  className={metric === "volume" ? "active" : ""}
                  onClick={() => setMetric("volume")}
                >
                  正式组容量
                </button>
              </div>
            )}
            <p className="muted small">
              {selectedExercise?.mode === "assisted"
                ? "正式组最小辅助重量，辅助越少通常越接近独立完成。"
                : selectedExercise?.mode === "bodyweight"
                  ? "每次训练正式组的单组最多次数。"
                  : metric === "volume"
                    ? "已完成正式组的重量 × 次数之和。哑铃按单只重量计算。"
                    : "已完成正式组中的最大重量，需结合次数判断进步。"}
            </p>
            <Trend
              points={points}
              unit={
                selectedExercise?.mode === "bodyweight"
                  ? "次"
                  : metric === "volume" && selectedExercise?.mode === "weight"
                    ? "kg·次"
                    : "kg"
              }
              onPoint={(id) => {
                setDetailId(id);
                setTab("history");
              }}
            />
            <div className="data-rows">
              {[...points].reverse().map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setDetailId(p.id);
                    setTab("history");
                  }}
                >
                  <span>{p.date}</span>
                  <strong>
                    {fmt(p.value)}{" "}
                    {selectedExercise?.mode === "bodyweight"
                      ? "次"
                      : metric === "volume" &&
                          selectedExercise?.mode === "weight"
                        ? "kg·次"
                        : "kg"}
                  </strong>
                  <Icon name="arrow" size={16} />
                </button>
              ))}
            </div>
          </>
        ) : (
          <Empty
            icon="chart"
            title="让数字见证变化"
            text="完成动作的正式组后，这里就能查看趋势，并返回原始训练。"
          />
        )}
      </section>
      <section className="card stat-card">
        <div className="section-head">
          <h2>体重手记</h2>
          <button
            className="text-btn"
            onClick={() => {
              setBodyDate(dayKey());
              setBodyKg(
                data.bodyweights.find((b) => b.date === dayKey())?.kg ?? "",
              );
              setBodyForm(true);
            }}
          >
            ＋ 记录
          </button>
        </div>
        {bodyPoints.length ? (
          <>
            <div className="bodyweight-number">
              <strong>{fmt(bodyPoints.at(-1)!.value)}</strong>
              <span>kg · {bodyPoints.at(-1)!.date}</span>
            </div>
            <Trend points={bodyPoints} unit="kg" />
            <div className="data-rows">
              {[...data.bodyweights]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((b) => (
                  <div key={b.id}>
                    <button
                      onClick={() => {
                        setBodyDate(b.date);
                        setBodyKg(b.kg);
                        setBodyForm(true);
                      }}
                    >
                      <span>{b.date}</span>
                      <strong>{b.kg} kg</strong>
                      <span>编辑</span>
                    </button>
                    <button
                      className="delete-weight"
                      aria-label={`删除${b.date}体重`}
                      onClick={() => {
                        if (confirm(`删除 ${b.date} 的体重记录？`))
                          update((d) => ({
                            ...d,
                            bodyweights: d.bodyweights.filter(
                              (v) => v.id !== b.id,
                            ),
                          }));
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
            </div>
          </>
        ) : (
          <p className="muted">偶尔记下体重，关注长期的变化。</p>
        )}
      </section>
    </>
  );
}

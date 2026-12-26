import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { Exercise, Mode, Workout } from "./domain";
import { dayKey, uid, DEFAULT_EXERCISE_PREFERENCES } from "./domain";

export type Tab = "train" | "plan" | "history" | "chart";
export type Editor = {
  kind: "template" | "history" | "backfill";
  workout: Workout;
  templateId?: string;
  minutes: string;
};

const paths = {
  train: "M6 8v8m12-8v8M3 10v4m18-4v4M6 12h12",
  plan: "M8 4H5v17h14V4h-3M9 3h6v4H9zM8 12h8m-8 5h5",
  history:
    "M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2zM7 14h2m3 0h2m3 0h1M7 17h2m3 0h2",
  chart: "M4 3v17h17M8 15l4-5 4 2 5-7",
  settings:
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z",
  plus: "M12 5v14M5 12h14",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12M6 18 18 6",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  back: "M19 12H5m6-6-6 6 6 6",
  clock: "M12 8v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  leaf: "M19 4C7 2 3 8 5 15s14 7 14-11M5 20l9-10",
};
export function Icon({
  name,
  size = 22,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const numberFormat = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 1,
});
export const fmt = (n: number) => numberFormat.format(n);
export const shortDate = (date: string) => date.slice(5).replace("-", "/");
export const elapsed = (seconds: number) =>
  `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, "0")}`;
export const NoticeContext = createContext("");
export function download(
  text: string,
  filename: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  closable = true,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  closable?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const notice = useContext(NoticeContext);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "sheet wide" : "sheet"}
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-head">
        <h2 id={titleId}>{title}</h2>
        {closable && (
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        )}
      </div>
      {children}
      {notice && (
        <div className="dialog-notice" role="alert">
          {notice}
        </div>
      )}
    </dialog>
  );
}
export function Empty({
  icon = "leaf",
  title,
  text,
  children,
}: {
  icon?: keyof typeof paths;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={32} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function ExercisePicker({
  exercises,
  onChoose,
  onCreate,
  onClose,
  recentIds = [],
  onToggleFavorite,
}: {
  exercises: Exercise[];
  onChoose: (e: Exercise) => void;
  onCreate: (e: Exercise) => void;
  onClose: () => void;
  recentIds?: string[];
  onToggleFavorite?: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("全部");
  const [custom, setCustom] = useState(false);
  const [mode, setMode] = useState<Mode>("weight");
  const [group, setGroup] = useState("其他");
  const [collection, setCollection] = useState("all");
  const ordered =
    collection === "recent"
      ? recentIds.flatMap((id) => {
          const exercise = exercises.find((e) => e.id === id);
          return exercise ? [exercise] : [];
        })
      : exercises;
  const shown = ordered.filter(
    (e) =>
      e.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
      (muscle === "全部" || muscle === e.muscle) &&
      (collection !== "favorite" || e.favorite),
  );
  return (
    <Modal title="选择动作" onClose={onClose}>
      <div className="sheet-body">
        <input
          className="search"
          aria-label="搜索动作"
          placeholder="搜索动作名称…"
          value={search}
          maxLength={100}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="segmented">
          {[
            ["all", "全部"],
            ["recent", "最近使用"],
            ["favorite", "常用动作"],
          ].map(([id, label]) => (
            <button
              key={id}
              className={collection === id ? "active" : ""}
              onClick={() => setCollection(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="chips">
          {["全部", ...new Set(exercises.map((e) => e.muscle))].map((m) => (
            <button
              className={muscle === m ? "chip active" : "chip"}
              onClick={() => setMuscle(m)}
              key={m}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="exercise-list">
          {shown.map((e) => (
            <div className="exercise-choice" key={e.id}>
              <button className="list-button" onClick={() => onChoose(e)}>
                <span>
                  <strong>{e.name}</strong>
                  <small>
                    {e.muscle} ·{" "}
                    {e.mode === "weight"
                      ? "外部负重"
                      : e.mode === "bodyweight"
                        ? "自重"
                        : "辅助重量"}
                  </small>
                </span>
                <Icon name="plus" size={19} />
              </button>
              {onToggleFavorite && (
                <button
                  className={`favorite-btn ${e.favorite ? "active" : ""}`}
                  aria-label={`${e.favorite ? "取消常用" : "设为常用"}${e.name}`}
                  aria-pressed={e.favorite}
                  onClick={() => onToggleFavorite(e.id)}
                >
                  {e.favorite ? "★" : "☆"}
                </button>
              )}
            </div>
          ))}
          {!shown.length && (
            <p className="muted small">
              暂无匹配动作，可切换分类，或在“全部”中标记常用。
            </p>
          )}
        </div>
        <button className="outline full" onClick={() => setCustom(!custom)}>
          找不到动作？自定义一个
        </button>
        {custom && (
          <form
            className="custom-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!search.trim()) return;
              const same = exercises.find(
                (e) => e.name === search.trim() && e.mode === mode,
              );
              if (same) onChoose(same);
              else
                onCreate({
                  ...DEFAULT_EXERCISE_PREFERENCES,
                  id: uid(),
                  name: search.trim(),
                  muscle: group,
                  mode,
                });
            }}
          >
            <label>
              动作名称
              <input
                required
                value={search}
                maxLength={100}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className="form-row">
              <label>
                肌群
                <select
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                >
                  {["胸部", "背部", "腿部", "肩部", "手臂", "核心", "其他"].map(
                    (m) => (
                      <option key={m}>{m}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                记录口径
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as Mode)}
                >
                  <option value="weight">外部负重</option>
                  <option value="bodyweight">自重次数</option>
                  <option value="assisted">辅助重量</option>
                </select>
              </label>
            </div>
            <p className="muted small">
              哑铃默认按单只重量记录，建议在名称中注明。改变口径时请新建动作。
            </p>
            <button className="primary full" type="submit">
              创建并添加
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
}
export function Calendar({
  workouts,
  selected,
  onSelect,
}: {
  workouts: Workout[];
  selected: string;
  onSelect: (d: string) => void;
}) {
  const [month, setMonth] = useState(
    (selected || dayKey()).slice(0, 7),
  );
  useEffect(() => {
    if (selected) setMonth(selected.slice(0, 7));
  }, [selected]);
  const [year, m] = month.split("-").map(Number);
  const offset = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const count = new Date(year, m, 0).getDate();
  const days = new Set(workouts.map((w) => w.date));
  const move = (delta: number) =>
    setMonth(dayKey(new Date(year, m - 1 + delta, 1)).slice(0, 7));
  return (
    <div className="card calendar">
      <div className="section-head">
        <button
          className="icon-btn"
          aria-label="上个月"
          onClick={() => move(-1)}
        >
          ‹
        </button>
        <strong>
          {year} 年 {m} 月
        </strong>
        <button
          className="icon-btn"
          aria-label="下个月"
          onClick={() => move(1)}
        >
          ›
        </button>
      </div>
      <div className="calendar-grid">
        {["一", "二", "三", "四", "五", "六", "日"].map((d) => (
          <span className="weekday" key={d}>
            {d}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button
              key={date}
              aria-label={`${date}${days.has(date) ? " 有训练" : ""}`}
              className={`${selected === date ? "selected" : ""} ${date === dayKey() ? "today" : ""}`}
              onClick={() => onSelect(selected === date ? "" : date)}
            >
              {i + 1}
              {days.has(date) && <i />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function Trend({
  points,
  unit,
  onPoint,
  dateLabel = shortDate,
}: {
  points: { id: string; date: string; value: number }[];
  unit: string;
  onPoint?: (id: string) => void;
  dateLabel?: (date: string) => string;
}) {
  if (!points.length)
    return <p className="chart-empty">完成训练后，这里会留下你的进步曲线。</p>;
  const values = points.map((p) => p.value);
  const min = Math.min(...values),
    max = Math.max(...values);
  const range = max - min || Math.max(max * 0.1, 1);
  const coords = points.map((p, i) => ({
    ...p,
    x: points.length === 1 ? 160 : 30 + (i / (points.length - 1)) * 270,
    y: 120 - ((p.value - min) / range) * 85,
  }));
  return (
    <div className="trend">
      <svg
        viewBox="0 0 330 155"
        role="img"
        aria-label={`${unit}趋势，共${points.length}条记录；详细数值见下方记录列表`}
      >
        <path
          d="M30 35h270M30 78h270M30 120h270"
          stroke="#e4ece6"
          strokeDasharray="3 4"
        />
        <polyline
          fill="none"
          stroke="#29735b"
          strokeWidth="2.5"
          points={coords.map((p) => `${p.x},${p.y}`).join(" ")}
        />
        {coords.map((p, i) => (
          <circle
            key={`${p.id}-${i}`}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="#29735b"
            onClick={() => onPoint?.(p.id)}
            style={{ cursor: onPoint ? "pointer" : "default" }}
          />
        ))}
        <text x="30" y="145">
          {dateLabel(points[0].date)}
        </text>
        <text x="300" y="145" textAnchor="end">
          {dateLabel(points.at(-1)!.date)}
        </text>
      </svg>
      <span className="chart-range">
        {fmt(min)}–{fmt(max)} {unit}
      </span>
    </div>
  );
}

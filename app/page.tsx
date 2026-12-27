"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Period = {
  total: number;
  average: number;
  previousTotal: number;
  changePercent: number | null;
};

type DashboardData = {
  generatedAt: string;
  selected: string;
  days: number;
  exercises: Array<{ name: string; total: number }>;
  summary: {
    period: Period;
    comparisonAvailable: boolean;
    activeDays: number;
    sessions: number;
    streak: number;
    personalBest: number;
  };
  daily: Array<{ date: string; total: number; sessions: number }>;
  recent: Array<{
    id: number;
    type: string;
    count: number;
    location: string | null;
    duration: number | null;
    createdAt: string;
  }>;
  locations: Array<{ name: string; total: number }>;
};

const periods = [
  { value: "today", label: "Сегодня" },
  { value: "yesterday", label: "Вчера" },
  { value: "week", label: "За 7 дней" },
  { value: "month", label: "За 30 дней" },
  { value: "90days", label: "За 90 дней" },
  { value: "year", label: "За год" },
  { value: "all", label: "За всё время" },
  { value: "custom", label: "Произвольный диапазон дат" },
] as const;
type PeriodValue = (typeof periods)[number]["value"];
const number = new Intl.NumberFormat("ru-RU");

function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className="delta neutral">новый темп</span>;
  const positive = value >= 0;
  return (
    <span className={`delta ${positive ? "positive" : "negative"}`}>
      {positive ? "↗" : "↘"} {Math.abs(value)}%
    </span>
  );
}

function shortDate(date: string, days: number) {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: days > 30 ? "short" : undefined,
    timeZone: "Europe/Moscow",
  }).format(new Date(`${date}T12:00:00Z`));
}

function DashboardSkeleton() {
  return (
    <main className="shell">
      <div className="loading-line" />
      <section className="loading-grid">
        <div className="loading-block large" />
        <div className="loading-block" />
        <div className="loading-block" />
        <div className="loading-block wide" />
      </section>
    </main>
  );
}

export default function Home() {
  const [exercise, setExercise] = useState("");
  const [period, setPeriod] = useState<PeriodValue>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);

  /* Restore persisted browser state after hydration. */
  useEffect(() => {
    const restore = () => {
    try {
      const saved = JSON.parse(localStorage.getItem("sport-filters") || "{}");
      if (typeof saved.exercise === "string") setExercise(saved.exercise);
      if (periods.some((item) => item.value === saved.period) && (saved.period !== "custom" || (saved.from && saved.to && saved.from <= saved.to))) setPeriod(saved.period);
      if (typeof saved.from === "string") setFrom(saved.from);
      if (typeof saved.to === "string") setTo(saved.to);
    } catch { /* Ignore unavailable or invalid storage. */ }
    setReady(true);
    };
    restore();
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem("sport-filters", JSON.stringify({ exercise, period, from, to })); } catch { /* Storage is optional. */ }
  }, [ready, exercise, period, from, to]);

  const load = useCallback(async (signal?: AbortSignal) => {
    const id = ++requestId.current;
    try {
      const response = await fetch(
        `/api/stats?exercise=${encodeURIComponent(exercise)}&period=${period}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        { cache: "no-store", signal },
      );
      if (!response.ok) throw new Error("Не удалось получить статистику");
      const result = (await response.json()) as DashboardData;
      if (!signal?.aborted && id === requestId.current) setData(result);
    } catch {
      if (!signal?.aborted && id === requestId.current) setError("Не удалось связаться с базой данных");
    } finally {
      if (!signal?.aborted && id === requestId.current) setLoading(false);
    }
  }, [period, exercise, from, to]);

  useEffect(() => {
    if (!ready || (period === "custom" && (!from || !to || from > to))) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(controller.signal);
    return () => controller.abort();
  }, [load, ready, period, from, to]);

  const maxDay = useMemo(
    () => Math.max(1, ...(data?.daily.map((item) => item.total) ?? [1])),
    [data],
  );

  if (loading && !data) return <DashboardSkeleton />;

  if (!data) {
    return (
      <main className="shell error-state">
        <p className="eyebrow">МОЙ РИТМ</p>
        <h1>Данные пока<br />не на связи.</h1>
        <p>{error}</p>
        <button className="primary-button" onClick={() => { setLoading(true); setError(""); void load(); }}>Попробовать снова</button>
      </main>
    );
  }

  const periodTotal = data.daily.reduce((sum, item) => sum + item.total, 0);
  const periodSessions = data.daily.reduce((sum, item) => sum + item.sessions, 0);
  const activeDays = data.daily.filter((item) => item.sessions > 0).length;
  const locationTotal = data.locations.reduce((sum, item) => sum + item.total, 0);
  const lastUpdated = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit", minute: "2-digit", day: "numeric", month: "short",
    timeZone: "Europe/Moscow",
  }).format(new Date(data.generatedAt));

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Мой ритм — начало страницы">
          <span className="brand-mark">MR</span>
          <span>МОЙ РИТМ</span>
        </a>
        <div className="live-status">
          <span className="live-dot" />
          Данные обновлены {lastUpdated}
        </div>
      </header>

      <section className="intro" id="top">
        <div>
          <p className="eyebrow">ЛИЧНАЯ СТАТИСТИКА · МОСКВА</p>
          <h1>Тренировки<br /><span>/ в цифрах.</span></h1>
        </div>
        <p className="intro-copy">
          Не мотивация, а факты. Каждый подход из Jenkins превращается
          в понятную картину прогресса.
        </p>
      </section>

      <div className="dashboard-filters" aria-label="Фильтры статистики">
        <label>Дисциплина
          <select value={data.selected} onChange={(event) => { setLoading(true); setError(""); setExercise(event.target.value); }}>
            {data.exercises.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </label>
        <label>Период
          <select value={period} onChange={(event) => { setLoading(event.target.value !== "custom" || (!!from && !!to && from <= to)); setError(""); setPeriod(event.target.value as PeriodValue); }}>
            {periods.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        {period === "custom" && <>
          <label>С <input type="date" value={from} max={to || undefined} onChange={(event) => { setLoading(!!event.target.value && !!to && event.target.value <= to); setFrom(event.target.value); }} /></label>
          <label>По <input type="date" value={to} min={from || undefined} onChange={(event) => { setLoading(!!from && !!event.target.value && from <= event.target.value); setTo(event.target.value); }} /></label>
          {(!from || !to || from > to) && <span>Выберите корректный диапазон дат</span>}
        </>}
        {loading && <span role="status">Обновляем статистику…</span>}
        {error && <span role="alert">{error}. Показаны предыдущие данные. <button onClick={() => { setLoading(true); setError(""); void load(); }}>Повторить</button></span>}
      </div>

      <section className="analytics-tables" aria-label="Аналитика тренировок">
        <article className="analytics-card">
          <div className="table-heading"><div><p className="eyebrow">01 / СРАВНЕНИЕ</p><h2>Срез по периодам</h2></div><span>ОБЪЁМ</span></div>
          <div className="table-scroll"><table><thead><tr><th>Период</th><th>Сейчас</th><th>Ранее</th><th>Изменение</th></tr></thead><tbody>
            <tr><th scope="row">Выбранный период</th><td>{number.format(data.summary.period.total)}</td><td>{data.summary.comparisonAvailable ? number.format(data.summary.period.previousTotal) : "—"}</td><td>{data.summary.comparisonAvailable ? <Delta value={data.summary.period.changePercent} /> : "Нет предыдущего периода"}</td></tr>
          </tbody></table></div>
          <p className="table-note">Сравнение с предыдущими равными периодами</p>
        </article>
        <article className="analytics-card">
          <div className="table-heading"><div><p className="eyebrow">02 / ВЫБРАННЫЙ ПЕРИОД</p><h2>Активность за период</h2></div><span>ОБЗОР</span></div>
          <div className="table-scroll"><table><thead><tr><th>Объём</th><th>Активных дней</th><th>Записей</th><th>На запись</th></tr></thead><tbody><tr><td>{number.format(periodTotal)}</td><td>{activeDays} / {data.days}</td><td>{periodSessions}</td><td>{periodSessions ? number.format(Math.round(periodTotal / periodSessions * 10) / 10) : "—"}</td></tr></tbody></table></div>
          <p className="table-note">Календарные дни выбранного периода</p>
        </article>
      </section>
      <section className="quick-stats" aria-label="Ключевые показатели">
        <div><span>ЗА ПЕРИОД</span><strong>{number.format(data.summary.period.total)}</strong>{data.summary.comparisonAvailable && <Delta value={data.summary.period.changePercent} />}</div>
        <div><span>ЗАПИСЕЙ</span><strong>{data.summary.sessions}</strong></div>
        <div><span>СРЕДНЕЕ / ДЕНЬ</span><strong>{number.format(data.summary.period.average)}</strong></div>
        <div><span>СЕРИЯ ДО КОНЦА ПЕРИОДА</span><strong>{data.summary.streak}<small> дн.</small></strong></div>
        <div><span>ЛУЧШИЙ ПОДХОД</span><strong>{number.format(data.summary.personalBest)}</strong></div>
      </section>

      <section className="analysis-layout">
      <section className="chart-card">
        <div className="section-head">
          <div>
            <p className="eyebrow">ДИНАМИКА</p>
            <h2>{data.selected} по дням</h2>
          </div>
        </div>
        <div className={`bar-chart days-${data.days} ${data.days > 90 ? "long-period" : ""}`} aria-label="График количества повторений по дням">
          {data.daily.map((item, index) => (
            <div className="bar-column" key={item.date}>
              <div className="bar-value">{item.total || ""}</div>
              <div
                className="bar"
                style={{ height: `${Math.max(item.total ? 8 : 2, (item.total / maxDay) * 100)}%` }}
                title={`${item.date}: ${item.total}`}
              />
              {(data.days <= 7 || index % Math.ceil(data.days / 6) === 0) && (
                <span>{shortDate(item.date, data.days)}</span>
              )}
            </div>
          ))}
        </div>
        <div className="chart-footer">
          <span>Суммарно за период</span>
          <strong>{number.format(data.summary.period.total)}</strong>
        </div>
      </section>

      <section className="detail-grid">
        <article className="analytics-card">
          <div className="table-heading"><div><p className="eyebrow">03 / ПО ДНЯМ</p><h2>Последние дни периода</h2></div><span>ДЕТАЛИ</span></div>
          <div className="table-scroll"><table><thead><tr><th>Дата</th><th>Объём</th><th>Записей</th><th>На запись</th></tr></thead><tbody>{data.daily.slice(-7).reverse().map((item) => <tr key={item.date}><th scope="row">{new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "Europe/Moscow" }).format(new Date(`${item.date}T12:00:00Z`))}</th><td>{number.format(item.total)}</td><td>{item.sessions}</td><td>{item.sessions ? number.format(Math.round(item.total / item.sessions * 10) / 10) : "—"}</td></tr>)}</tbody></table></div>
        </article>
        <article className="analytics-card">
          <div className="table-heading"><div><p className="eyebrow">04 / ГЕОГРАФИЯ</p><h2>Распределение по местам</h2></div><span>ТОП {data.locations.length}</span></div>
          {data.locations.length ? <div className="table-scroll"><table><thead><tr><th>Место</th><th>Объём</th><th>Доля среди топа</th></tr></thead><tbody>{data.locations.map((item, index) => <tr key={item.name}><th scope="row"><span className="table-rank">{String(index + 1).padStart(2, "0")}</span>{item.name}</th><td>{number.format(item.total)}</td><td>{locationTotal ? Math.round(item.total / locationTotal * 100) : 0}%</td></tr>)}</tbody></table></div> : <p className="table-note">Пока нет данных</p>}
          <p className="table-note">Доля среди показанных мест за выбранный период</p>
        </article>
      </section>
      </section>
      <section className="lower-grid">
        <article className="activity-card">
          <div className="section-head">
            <div>
              <p className="eyebrow">ПОСЛЕДНИЕ ЗАПИСИ</p>
              <h2>Лента тренировок</h2>
            </div>
            <span className="record-count">{data.recent.length}</span>
          </div>
          <div className="records">
            {!data.recent.length && <p className="table-note">За выбранный период записей нет</p>}
            {data.recent.map((record) => (
              <div className="record" key={record.id}>
                <div className="record-date">
                  <strong>{new Intl.DateTimeFormat("ru-RU", { day: "2-digit", timeZone: "Europe/Moscow" }).format(new Date(record.createdAt))}</strong>
                  <span>{new Intl.DateTimeFormat("ru-RU", { month: "short", timeZone: "Europe/Moscow" }).format(new Date(record.createdAt)).replace(".", "")}</span>
                </div>
                <div className="record-main">
                  <strong>{record.type}</strong>
                  <span>{record.location || "Место не указано"}</span>
                </div>
                <div className="record-result">
                  <strong>{number.format(record.count)}</strong>
                  <span>{record.duration ? `${record.duration} мин` : "повторений"}</span>
                </div>
              </div>
            ))}
          </div>
        </article>


      </section>

      <footer>
        <span>МОЙ РИТМ · {new Date().getFullYear()}</span>
        <span>Источник данных: Jenkins → PostgreSQL</span>
      </footer>
    </main>
  );
}

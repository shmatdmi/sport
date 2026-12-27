import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const globalForPool = globalThis as unknown as { sportPool?: Pool };
const pool =
  globalForPool.sportPool ??
  new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: 5,
    idleTimeoutMillis: 30_000,
  });

if (process.env.NODE_ENV !== "production") globalForPool.sportPool = pool;

const asNumber = (value: unknown) => Number(value || 0);
const percent = (a: number, b: number) => b === 0 ? (a === 0 ? 0 : null) : Math.round((a - b) / b * 100);
const key = (d: Date) => d.toISOString().slice(0, 10);
const shift = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return key(d); };
const valid = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && key(new Date(`${s}T00:00:00Z`)) === s;
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams, period = params.get("period") || "month";
  const lengths: Record<string, number> = { today: 1, yesterday: 1, week: 7, month: 30, "90days": 90, year: 365 };
  if (!(period in lengths) && period !== "all" && period !== "custom") return NextResponse.json({ error: "Invalid period" }, { status: 400 });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  let end = period === "yesterday" ? shift(today, -1) : today, start = shift(end, -(lengths[period] || 1) + 1);
  if (period === "custom") { const from = params.get("from"), to = params.get("to"); if (!valid(from) || !valid(to) || from > to) return NextResponse.json({ error: "Invalid date range" }, { status: 400 }); start = from; end = to; }
  try {
    const list = await pool.query(`SELECT DISTINCT type_sport AS name FROM public.stat_sport WHERE type_sport IS NOT NULL AND type_sport <> '' ORDER BY name`);
    const exercises = list.rows.map((r) => ({ name: String(r.name), total: 0 }));
    const requested = params.get("exercise"), selected = exercises.some((x) => x.name === requested) ? requested! : (exercises[0]?.name || "");
    if (period === "all") { const first = await pool.query(`SELECT TO_CHAR(MIN((create_date AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Moscow')::date), 'YYYY-MM-DD') AS day, TO_CHAR(MAX((create_date AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Moscow')::date), 'YYYY-MM-DD') AS last_day FROM public.stat_sport WHERE type_sport = $1`, [selected]); start = first.rows[0]?.day || today; if (first.rows[0]?.last_day > end) end = first.rows[0].last_day; }
    const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
    const range = `create_date >= (($2::date::timestamp AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'UTC') AND create_date < (($3::date::timestamp AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'UTC')`;
    const args = [selected, start, shift(end, 1)];
    const [summary, dailyResult, recent, locations, previous] = await Promise.all([
      pool.query(`SELECT COALESCE(SUM(count_sport), 0)::float8 AS total, COUNT(*)::int AS sessions, COUNT(DISTINCT (create_date AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Moscow')::date)::int AS active_days, COALESCE(MAX(count_sport), 0)::float8 AS best FROM public.stat_sport WHERE type_sport = $1 AND ${range}`, args),
      pool.query(`SELECT TO_CHAR((create_date AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Moscow')::date, 'YYYY-MM-DD') AS date, SUM(count_sport)::float8 AS total, COUNT(*)::int AS sessions FROM public.stat_sport WHERE type_sport = $1 AND ${range} GROUP BY 1 ORDER BY 1`, args),
      pool.query(`SELECT id, type_sport AS type, count_sport AS count, location_sport AS location, time_sport AS duration, create_date AT TIME ZONE 'UTC' AS "createdAt" FROM public.stat_sport WHERE type_sport = $1 AND ${range} ORDER BY create_date DESC LIMIT 6`, args),
      pool.query(`SELECT COALESCE(NULLIF(TRIM(location_sport), ''), 'Не указано') AS name, SUM(count_sport)::float8 AS total FROM public.stat_sport WHERE type_sport = $1 AND ${range} GROUP BY 1 ORDER BY total DESC LIMIT 5`, args),
      period === "all" ? Promise.resolve({ rows: [{ total: 0 }] }) : pool.query(`SELECT COALESCE(SUM(count_sport), 0)::float8 AS total FROM public.stat_sport WHERE type_sport = $1 AND ${range}`, [selected, shift(start, -days), start]),
    ]);
    const row = summary.rows[0], total = asNumber(row.total), previousTotal = asNumber(previous.rows[0].total);
    const map = new Map(dailyResult.rows.map((r) => [r.date, r]));
    const daily = Array.from({ length: days }, (_, i) => { const date = shift(start, i), r = map.get(date); return { date, total: asNumber(r?.total), sessions: asNumber(r?.sessions) }; });
    let streak = 0; for (let i = daily.length - 1; i >= 0 && daily[i].sessions > 0; i--) streak++;
    return NextResponse.json({ generatedAt: new Date().toISOString(), selected, days, exercises, summary: { period: { total, average: Math.round(total / days), previousTotal, changePercent: period === "all" ? null : percent(total, previousTotal) }, comparisonAvailable: period !== "all", activeDays: asNumber(row.active_days), sessions: asNumber(row.sessions), streak, personalBest: asNumber(row.best) }, daily, recent: recent.rows, locations: locations.rows.map((r) => ({ name: r.name, total: asNumber(r.total) })) });
  } catch (error) { console.error("Sport statistics query failed", error); return NextResponse.json({ error: "Database is unavailable" }, { status: 503 }); }
}

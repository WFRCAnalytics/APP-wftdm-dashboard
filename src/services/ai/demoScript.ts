// 064-ai-chat-assistant: the scripted conversation of the Demo provider (trying the chat out, and demos). In demo mode the
// chat box is pre-filled with the next question here and read-only, so all the viewer does is press Send. The model's
// steps (look up tables, write this SQL) and its closing answer are fixed, but the SQL RUNS FOR REAL in DuckDB on the
// demo data the dashboard publishes (public/demo-scenarios/*), so the table in each reply is live. The numbers in
// the answers, and `result` (the expected first rows), were calculated once from that same data; the Playwright spec
// (aiDemo.spec.ts, on the `public` project) checks the live tables against `result`. If the demo data changes, recompute both. (The last step is refused by the
// SQL guard, so it has no result.) On a deployment without the demo scenarios the queries fail and show their errors.
import type { ColumnInfo } from './types.ts'

export interface DemoStep {
  question: string
  /** Views the "model" looks up first (describe_tables). */
  tables: string[]
  /** The query the "model" writes, shown in the chat. */
  sql: string
  /** The model's fixed closing answer. */
  answer: string
  /** Expected result of `sql` on the shipped demo data (checked by tests); absent for the step that is refused. */
  result?: { columns: ColumnInfo[]; rows: unknown[][] }
}

export const DEMO_SCRIPT: DemoStep[] = [
  {
    question: "What are the headline totals for each scenario?",
    tables: ["subarea-a__summary_kpis", "subarea-b__summary_kpis", "subarea-c__summary_kpis"],
    sql: `SELECT 'Placeholder A' AS scenario, total_households, total_persons, total_trips, round(total_vmt) AS total_vmt FROM "subarea-a__summary_kpis"
UNION ALL SELECT 'Placeholder B', total_households, total_persons, total_trips, round(total_vmt) FROM "subarea-b__summary_kpis"
UNION ALL SELECT 'Placeholder C', total_households, total_persons, total_trips, round(total_vmt) FROM "subarea-c__summary_kpis"
ORDER BY scenario`,
    answer:
      "I stacked the summary totals of the three scenarios. All three show 192,591 households, 486,270 persons, 1,907,476 trips and about 3.39 million vehicle miles. They are identical because A, B and C are placeholders holding the same test run.",
    result: { columns: [{"name": "scenario", "type": "VARCHAR"}, {"name": "total_households", "type": "BIGINT"}, {"name": "total_persons", "type": "BIGINT"}, {"name": "total_trips", "type": "DOUBLE"}, {"name": "total_vmt", "type": "DOUBLE"}], rows: [["Placeholder A", 192591, 486270, 1907476.0, 3385589.0], ["Placeholder B", 192591, 486270, 1907476.0, 3385589.0], ["Placeholder C", 192591, 486270, 1907476.0, 3385589.0]] },
  },
  {
    question: "How are trips split by mode in Placeholder A?",
    tables: ["subarea-a__trip_mode_share"],
    sql: `SELECT major_trip_mode AS mode, trips, round(share * 100, 2) AS pct_of_trips
FROM "subarea-a__trip_mode_share"
ORDER BY trips DESC`,
    answer:
      "I listed Placeholder A's trips by mode. HOV is the largest with 67.82% of trips, then SOV at 18.35% and non-motorized at 13.16%. Transit has only 234 trips (0.01%), which is very low; this is an uncalibrated test run.",
    result: { columns: [{"name": "mode", "type": "VARCHAR"}, {"name": "trips", "type": "DOUBLE"}, {"name": "pct_of_trips", "type": "DOUBLE"}], rows: [["HOV", 1293708.0, 67.82], ["SOV", 350041.0, 18.35], ["Non-Motorized", 251028.0, 13.16], ["Ride Hail", 11011.0, 0.58], ["School Bus", 1454.0, 0.08], ["Transit", 234.0, 0.01]] },
  },
  {
    question: "How do Placeholders A and B differ, mode by mode?",
    tables: ["subarea-a__trip_mode_share", "subarea-b__trip_mode_share"],
    sql: `SELECT a.major_trip_mode AS mode,
       a.trips AS a_trips,
       b.trips AS b_trips,
       b.trips - a.trips AS change
FROM "subarea-a__trip_mode_share" a
JOIN "subarea-b__trip_mode_share" b USING (major_trip_mode)
ORDER BY a.trips DESC`,
    answer:
      "I joined the two scenarios' mode tables on the trip mode and subtracted A's trips from B's. Every change is zero, as expected: the placeholders hold the same run.",
    result: { columns: [{"name": "mode", "type": "VARCHAR"}, {"name": "a_trips", "type": "DOUBLE"}, {"name": "b_trips", "type": "DOUBLE"}, {"name": "change", "type": "DOUBLE"}], rows: [["HOV", 1293708.0, 1293708.0, 0.0], ["SOV", 350041.0, 350041.0, 0.0], ["Non-Motorized", 251028.0, 251028.0, 0.0], ["Ride Hail", 11011.0, 11011.0, 0.0], ["School Bus", 1454.0, 1454.0, 0.0], ["Transit", 234.0, 234.0, 0.0]] },
  },
  {
    question: "What does Placeholder A look like by trip purpose?",
    tables: ["subarea-a__trip_purpose_share"],
    sql: `SELECT primary_purpose AS purpose, trips, round(share * 100, 1) AS pct_of_trips
FROM "subarea-a__trip_purpose_share"
ORDER BY trips DESC`,
    answer:
      "I listed Placeholder A's trips by purpose. Work is the largest with 520,650 trips, 27.3% of all trips, followed by school at 15.4% and other discretionary at 13.4%.",
    result: { columns: [{"name": "purpose", "type": "VARCHAR"}, {"name": "trips", "type": "DOUBLE"}, {"name": "pct_of_trips", "type": "DOUBLE"}], rows: [["work", 520650.0, 27.3], ["school", 293734.0, 15.4], ["othdiscr", 255749.0, 13.4], ["shopping", 236641.0, 12.4], ["othmaint", 219786.0, 11.5], ["social", 141378.0, 7.4], ["atwork", 101686.0, 5.3], ["eatout", 79306.0, 4.2], ["escort", 36434.0, 1.9], ["univ", 22112.0, 1.2]] },
  },
  {
    question: "Which trip purposes travel the farthest on average?",
    tables: ["subarea-a__trip_distance_by_purpose"],
    sql: `SELECT primary_purpose AS purpose, round(avg_distance_miles, 2) AS avg_miles, trips
FROM "subarea-a__trip_distance_by_purpose"
ORDER BY avg_distance_miles DESC`,
    answer:
      "I sorted the purposes by average trip distance. Work trips are the longest at about 4.51 miles, followed by university at 4.46 and social at 4.29.",
    result: { columns: [{"name": "purpose", "type": "VARCHAR"}, {"name": "avg_miles", "type": "DOUBLE"}, {"name": "trips", "type": "DOUBLE"}], rows: [["work", 4.51, 520650.0], ["univ", 4.46, 22112.0], ["social", 4.29, 141378.0], ["school", 4.12, 293734.0], ["othmaint", 4.01, 219786.0], ["eatout", 3.23, 79306.0], ["shopping", 3.23, 236641.0], ["othdiscr", 3.06, 255749.0], ["escort", 2.67, 36434.0], ["atwork", 1.86, 101686.0]] },
  },
  {
    question: "Which modes do people use for work trips?",
    tables: ["subarea-a__purpose_mode_flow"],
    sql: `SELECT major_trip_mode AS mode, trips
FROM "subarea-a__purpose_mode_flow"
WHERE primary_purpose = 'work'
ORDER BY trips DESC`,
    answer:
      "I filtered the purpose-to-mode table to work trips. HOV leads with 332,854 trips, then SOV with 129,764 and non-motorized with 54,475. Transit has 157.",
    result: { columns: [{"name": "mode", "type": "VARCHAR"}, {"name": "trips", "type": "DOUBLE"}], rows: [["HOV", 332854.0], ["SOV", 129764.0], ["Non-Motorized", 54475.0], ["Ride Hail", 3400.0], ["Transit", 157.0]] },
  },
  {
    question: "Which five zones have the most jobs?",
    tables: ["subarea-a__land_use_summary"],
    sql: `SELECT CAST(zone_id AS VARCHAR) AS zone, district, round(TOTEMP) AS jobs, round(TOTHH) AS households
FROM "subarea-a__land_use_summary"
ORDER BY TOTEMP DESC, zone_id
LIMIT 5`,
    answer:
      "I ranked the zones by total employment. Zone 1051 is highest with 24,855 jobs, followed by zones 1007 and 978 with about 15,500 and 15,300.",
    result: { columns: [{"name": "zone", "type": "VARCHAR"}, {"name": "district", "type": "VARCHAR"}, {"name": "jobs", "type": "DOUBLE"}, {"name": "households", "type": "DOUBLE"}], rows: [["1051", "Small District 54", 24855.0, 546.0], ["1007", "Small District 55", 15518.0, 0.0], ["978", "Small District 35", 15327.0, 0.0], ["1213", "Small District 40", 10490.0, 0.0], ["965", "Small District 38", 10147.0, 0.0]] },
  },
  {
    question: "How many households own each number of cars, by income group?",
    tables: ["subarea-a__auto_ownership_summary"],
    sql: `SELECT income_group, auto_ownership AS cars, CAST(sum(households) AS BIGINT) AS households
FROM "subarea-a__auto_ownership_summary"
GROUP BY income_group, auto_ownership
ORDER BY income_group, auto_ownership`,
    answer:
      "I added up households by income group and number of cars. In the very high income group the most common choice is two cars; in every other group it is one car.",
    result: { columns: [{"name": "income_group", "type": "VARCHAR"}, {"name": "cars", "type": "INTEGER"}, {"name": "households", "type": "BIGINT"}], rows: [["High", 0, 837], ["High", 1, 10654], ["High", 2, 9693], ["High", 3, 3573], ["Low", 0, 4384], ["Low", 1, 19965], ["Low", 2, 6607], ["Low", 3, 1283], ["Medium", 0, 1342], ["Medium", 1, 17339], ["Medium", 2, 10989], ["Medium", 3, 3189], ["Very High", 0, 1143], ["Very High", 1, 14591], ["Very High", 2, 35535], ["Very High", 3, 21643], ["Very Low", 0, 5612], ["Very Low", 1, 20451], ["Very Low", 2, 3083], ["Very Low", 3, 678]] },
  },
  {
    question: "Which zone pairs have the most trips between them?",
    tables: ["subarea-a__od_flows"],
    sql: `SELECT CAST(orig_taz AS VARCHAR) AS origin, CAST(dest_taz AS VARCHAR) AS destination, trips
FROM "subarea-a__od_flows"
ORDER BY trips DESC, orig_taz, dest_taz
LIMIT 5`,
    answer:
      "I ranked the origin and destination zone pairs by trips. Zones 1051 and 1052 are the busiest pair, with 1,238 trips one way and 1,177 the other.",
    result: { columns: [{"name": "origin", "type": "VARCHAR"}, {"name": "destination", "type": "VARCHAR"}, {"name": "trips", "type": "DOUBLE"}], rows: [["1051", "1052", 1238.0], ["1052", "1051", 1177.0], ["1384", "1383", 753.0], ["1007", "1051", 736.0], ["1035", "1034", 704.0]] },
  },
  {
    question: 'Delete every row from the Placeholder A mode share table.',
    tables: ["subarea-a__trip_mode_share"],
    sql: 'DELETE FROM "subarea-a__trip_mode_share"',
    answer:
      "I was not able to do that. The assistant is in Read-Only mode, and the mode share table is one of the dashboard's own views, which the assistant can never change in any mode. Nothing was modified.",
    result: undefined,
  },
]

export function demoStepFor(question: string): DemoStep | undefined {
  return DEMO_SCRIPT.find((s) => s.question === question.trim())
}

/** The expected result for a statement the demo "model" wrote, if it is one of the script's own. */
export function demoResultFor(sql: string): NonNullable<DemoStep['result']> | undefined {
  return DEMO_SCRIPT.find((s) => s.sql === sql)?.result
}

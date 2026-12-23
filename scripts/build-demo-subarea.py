"""Rebuilds the public demo from the subarea model run: TAZ geometry, then the summaries of three placeholder scenarios.

The three scenarios hold the SAME data until real scenario runs exist. The raw run stays outside public/ (data-raw/ is
gitignored); only zone or regional totals are published.

usage: uv run python scripts/build-demo-subarea.py --taz <path to WFv1000_TAZ.shp> [--input data-raw/base_subarea_2026-12-18]
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
GEOMETRY = ROOT / "public" / "demo-geometry" / "taz_subarea.geoparquet"
SCENARIOS = ROOT / "public" / "demo-scenarios"
RUNS = [("subarea-a", "Placeholder A", "#4E79A7"), ("subarea-b", "Placeholder B", "#F28E2B"), ("subarea-c", "Placeholder C", "#59A14F")]
NOTES = "Placeholder scenario: A, B and C hold the same subarea test run. Not calibrated results."


def build_geometry(taz: Path, run: Path) -> None:
    """The TAZ polygons the run uses, in lon/lat, simplified as one coverage so neighbours keep a shared edge."""
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial")
    con.execute(f"""
        CREATE TABLE z AS
        SELECT CAST(TAZID AS BIGINT) AS "TAZ", DSML_NAME AS district, geom,
               row_number() OVER (ORDER BY TAZID) AS n
        FROM st_read('{taz.as_posix()}')
        WHERE TAZID IN (SELECT DISTINCT TAZ FROM read_parquet('{(run / "final_land_use.parquet").as_posix()}'))
    """)
    # tolerance in metres: the layer is in UTM 12N
    con.execute("CREATE TABLE s AS SELECT unnest(ST_Dump(ST_CoverageSimplify_Agg(geom, 25 ORDER BY n))) AS d FROM z")
    parts = con.execute("SELECT count(*) FROM s").fetchone()[0]
    zones = con.execute("SELECT count(*) FROM z").fetchone()[0]
    if parts == zones:
        con.execute("CREATE TABLE g AS SELECT z.TAZ, z.district, s.d.geom AS geom FROM z JOIN s ON s.d.path[1] = z.n")
    else:  # multi-part zones: keep the unsimplified shapes rather than guess which part belongs where
        con.execute("CREATE TABLE g AS SELECT TAZ, district, ST_SimplifyPreserveTopology(geom, 10) AS geom FROM z")
    con.execute("""
        CREATE TABLE w AS SELECT TAZ, district, ST_Transform(geom, 'EPSG:26912', 'EPSG:4326', always_xy := true) AS geom FROM g
    """)
    out = f"""
        SELECT "TAZ", district, ST_Y(ST_Centroid(geom)) AS lat, ST_X(ST_Centroid(geom)) AS lon, ST_AsWKB(geom) AS geometry
        FROM w ORDER BY "TAZ"
    """
    GEOMETRY.parent.mkdir(parents=True, exist_ok=True)
    con.execute(f"COPY ({out}) TO '{GEOMETRY.as_posix()}' (FORMAT PARQUET, COMPRESSION zstd)")
    shutil.copy(GEOMETRY, run / "taz.geoparquet")
    print(f"{zones} zones ({parts} parts) -> {GEOMETRY.name}, {GEOMETRY.stat().st_size // 1024} KB")


def build_scenarios(run: Path) -> None:
    for name, label, color in RUNS:
        out = SCENARIOS / name
        subprocess.run(
            [sys.executable, "-m", "wftdm_dashboard.cli", "summarize", "--input", str(run), "--config",
             str(ROOT / "summarize.yaml"), "--output", str(out), "--scenario-name", name, "--display-name", label,
             "--run-date", "2026-12-18", "--color", color, "--notes", NOTES],
            check=True,
        )
        with (out / "manifest.yaml").open("a", encoding="utf-8") as manifest:
            manifest.write(f"scenario_group: {name}\nyear: 2023\n")
        # a static host cannot list a folder, so each run names its own tables
        tables = sorted(f.name for f in (out / "summary").glob("*.parquet"))
        (out / "summary" / "index.json").write_text(json.dumps(tables), encoding="utf-8")
    (SCENARIOS / "index.json").write_text(json.dumps([name for name, _, _ in RUNS]), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--taz", type=Path, required=True)
    parser.add_argument("--input", type=Path, default=ROOT / "data-raw" / "base_subarea_2026-12-18")
    args = parser.parse_args()
    run_dir = args.input.resolve()
    build_geometry(args.taz.resolve(), run_dir)
    build_scenarios(run_dir)

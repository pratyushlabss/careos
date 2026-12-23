"""MyCareOS pipeline dashboard. Read-only: it reads the gold tables only and never shows a name.

Run:  DASHBOARD_DATABASE_URL=postgresql://dashboard_reader:...@host:5432/postgres streamlit run dashboard/app.py
Use a database role that can only SELECT from the gold schema (see docs/DEPLOY.md).
"""

from __future__ import annotations

import os

import pandas as pd
import streamlit as st
from sqlalchemy import create_engine, text

GOLD_TABLES = {"latest_status", "marker_trends", "out_of_range_rates", "extraction_accuracy"}

st.set_page_config(page_title="MyCareOS pipeline", layout="wide")


@st.cache_resource
def engine():
    url = os.environ.get("DASHBOARD_DATABASE_URL") or os.environ.get("DATABASE_URL", "")
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    # Read-only session: even a wrongly granted role cannot change data from here.
    return create_engine(url, pool_pre_ping=True,
                         connect_args={"options": "-c default_transaction_read_only=on"})


@st.cache_data(ttl=600)
def gold(table: str) -> pd.DataFrame:
    if table not in GOLD_TABLES:
        raise ValueError("only gold tables can be read")
    with engine().connect() as conn:
        return pd.read_sql(text(f"select * from gold.{table}"), conn)


st.title("MyCareOS pipeline")
st.caption("Aggregates from the nightly dbt run. Read-only, gold tables only, no names. "
           "People appear only as anonymous keys.")

try:
    latest, trends, rates, acc = (gold(t) for t in
                                  ("latest_status", "marker_trends", "out_of_range_rates", "extraction_accuracy"))
except Exception as exc:  # no database configured or the pipeline has not run yet
    st.error("Could not read the gold tables. Set DASHBOARD_DATABASE_URL and run the pipeline first. "
             f"({type(exc).__name__})")
    st.stop()

c1, c2, c3, c4 = st.columns(4)
c1.metric("People", latest["person_key"].nunique())
c2.metric("Tests tracked", latest["marker_code"].nunique())
oor = (latest["status"] == "out_of_range").mean() if len(latest) else 0
c3.metric("Latest results out of range", f"{oor:.0%}")
total_rows = acc["extracted_rows"].sum() if len(acc) else 0
c4.metric("Extraction accuracy", f"{acc['unchanged_rows'].sum() / total_rows:.0%}" if total_rows else "No data")

st.subheader("Latest status by test")
if len(latest):
    status = (latest.pivot_table(index="marker_name", columns="status", values="person_key", aggfunc="count")
              .reindex(columns=["in_range", "borderline", "out_of_range"]).fillna(0).astype(int))
    status.columns = ["In range", "Borderline", "Out of range"]
    st.bar_chart(status, color=["#1a7f4b", "#9a5b00", "#b3261e"], horizontal=True, height=520)
    st.dataframe(status, width="stretch")

left, right = st.columns(2)
with left:
    st.subheader("Out-of-range rate by test (all months)")
    if len(rates):
        r = rates.groupby("marker_name").apply(
            lambda g: (g["out_of_range_rate"] * g["n_results"]).sum() / g["n_results"].sum(), include_groups=False)
        st.bar_chart(r.rename("Out-of-range rate").sort_values(), color="#5b3a8c", horizontal=True)
with right:
    st.subheader("Trend directions")
    if len(trends):
        d = trends["direction"].value_counts().reindex(["rising", "stable", "falling", "insufficient"]).fillna(0)
        st.bar_chart(d.rename("People and tests"), color="#5b3a8c")

st.subheader("Extraction accuracy by reader")
st.caption("Share of automatically read rows that people confirmed without changing.")
if len(acc):
    st.dataframe(acc.sort_values(["month", "reader"]), width="stretch", hide_index=True)
else:
    st.info("No automatically read reports have been confirmed yet.")

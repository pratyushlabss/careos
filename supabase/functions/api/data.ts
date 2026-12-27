import json from "./data.json" with { type: "json" };
import type { Row } from "./py.ts";

/** Health rules, texts, limits and the test catalogue, written by scripts/export_edge_data.py from the Python code. */
export const D = json as unknown as Row;
export const MARKERS = D.MARKERS as Record<string, Row>;
export const L = D.LIMITS as Record<string, number>;

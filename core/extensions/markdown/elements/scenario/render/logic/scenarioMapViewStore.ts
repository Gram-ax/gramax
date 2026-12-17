import { create } from "zustand";
import { persist } from "zustand/middleware";

/** At the normal article width this is the old fixed 22rem column. */
export const DEFAULT_MAP_SHARE = 0.45;
export const MIN_MAP_SHARE = 0.25;
// The steps keep room for an answer and its target at the normal article width.
export const MAX_MAP_SHARE = 0.6;
export const DEFAULT_MAP_ZOOM = 0.85;

/**
 * One reader's map scale, the same in every scenario. Nothing renders from it: the server knows no reader, so a map
 * reads it once it is on screen and writes it when a zoom ends.
 */
export const scenarioMapZoom = create<{ zoom: number }>()(
	persist(() => ({ zoom: DEFAULT_MAP_ZOOM }), { name: "ScenarioMapView" }),
);

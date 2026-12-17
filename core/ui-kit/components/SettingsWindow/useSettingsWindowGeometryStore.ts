import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SettingsWindowGeometry, SettingsWindowSize } from "./settingsWindowGeometry";

interface SettingsWindowGeometryState {
	geometries: Partial<Record<SettingsWindowSize, SettingsWindowGeometry>>;
	setGeometry: (windowSize: SettingsWindowSize, geometry: SettingsWindowGeometry) => void;
	forgetGeometry: (windowSize: SettingsWindowSize) => void;
}

/** Windows of one size share where they were left, and a large one does not pull a regular one after it. */
export const useSettingsWindowGeometryStore = create<SettingsWindowGeometryState>()(
	persist(
		(set) => ({
			geometries: {},
			setGeometry: (windowSize, geometry) =>
				set(({ geometries }) => ({ geometries: { ...geometries, [windowSize]: geometry } })),
			forgetGeometry: (windowSize) =>
				set(({ geometries: { [windowSize]: _forgotten, ...geometries } }) => ({ geometries })),
		}),
		{
			name: "SettingsWindowGeometry",
			// Version 1 changed the default sizes; a size left in the old one would keep the window small.
			version: 1,
			migrate: () => ({ geometries: {} }),
			partialize: ({ geometries }) => ({ geometries }),
		},
	),
);

import { getFeatureList } from "@ext/toggleFeatures/features";
import { useEffect } from "react";

const snapshotFeatures = () => Object.fromEntries(getFeatureList().map((f) => [f.name, f.isEnabled]));

// Toggles take effect after a reload, so it runs once the owner unmounts (the settings close).
export const useReloadOnFeatureChange = () => {
	useEffect(() => {
		const initial = snapshotFeatures();
		return () => {
			const changed = getFeatureList().some((f) => initial[f.name] !== f.isEnabled);
			if (changed) location.reload();
		};
	}, []);
};

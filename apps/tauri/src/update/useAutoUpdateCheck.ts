// import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import {
	getCheckSchedule,
	markUpdateCheck,
	shouldCheckOnLaunch,
	UpdateCheckFrequency,
} from "@ext/settings/logic/updateCheckPolicy";
import { useEffect } from "react";
import { updateCheck, updateScheduleSet } from "../window/commands";

// The frequency setting is hidden from the Updates section: every app checks on launch and then every 12 hours.
// const getFrequency = () => getCachedSetting("updates.check-frequency");
const getFrequency = () => UpdateCheckFrequency.TwiceDaily;

const checkOnLaunch = () => {
	if (!shouldCheckOnLaunch(getFrequency())) return;
	markUpdateCheck();
	// The updater emits `update:error` for the failures the user should see.
	updateCheck(false, { manual: false }).catch(() => {});
};

const useLaunchUpdateCheck = () => {
	useEffect(() => {
		if (window.navigator.onLine) {
			checkOnLaunch();
			return;
		}

		window.addEventListener("online", checkOnLaunch, { once: true });
		return () => window.removeEventListener("online", checkOnLaunch);
	}, []);
};

// The timer itself runs in the Rust core: WebKit suspends the timers of a minimized window.
const useUpdateCheckSchedule = () => {
	useEffect(() => {
		let frequency = getFrequency();
		void updateScheduleSet(getCheckSchedule(frequency));

		return cachedSettingsStore.subscribe(() => {
			const next = getFrequency();
			if (next === frequency) return;
			frequency = next;
			void updateScheduleSet(getCheckSchedule(frequency));
		});
	}, []);
};

const useAutoUpdateCheck = () => {
	useLaunchUpdateCheck();
	useUpdateCheckSchedule();
};

export default useAutoUpdateCheck;

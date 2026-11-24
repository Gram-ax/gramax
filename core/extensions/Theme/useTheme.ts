import { useSetting } from "@ext/settings/logic/hooks";
import Theme, { resolveDefaultTheme, SYSTEM_THEME, subscribeToOsTheme } from "@ext/Theme/Theme";
import { validateTheme } from "@ext/Theme/utils";
import { useSyncExternalStore } from "react";

const useOsTheme = (): Theme => useSyncExternalStore(subscribeToOsTheme, resolveDefaultTheme, () => Theme.light);

export const useTheme = (): Theme => {
	const [setting] = useSetting("general.theme");
	const os = useOsTheme();
	return setting === SYSTEM_THEME ? os : validateTheme(setting);
};

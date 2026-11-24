import { isTauriMobile } from "@app/resolveModule/env";
import { setOnLanguageChangeCallback } from "@core-ui/ContextServices/Language";
import UiLanguage, { resolveLanguage } from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import TauriCookie from "./cookie/TauriCookie";
import { attachConsole } from "./logging";
import { initZoom } from "./window/zoom";

const initSettings = async () => {
	const data = await invoke("get_settings");
	if (!data) return;
	TauriCookie.setEncoded(new Map(Object.entries(data as Record<string, string>)));
};

const subscribeEvents = async () => {
	const setLanguage = (lang: UiLanguage) => cachedSettingsStore.getState().set("general.language", lang);
	await attachConsole();
	TauriCookie.onCookieUpdated(
		async (encoded) => await invoke("set_settings", { data: encoded ? Object.fromEntries(encoded) : {} }),
	);
	const current = getCurrentWebviewWindow();
	const env = await invoke("read_env");
	// biome-ignore lint/suspicious/noExplicitAny: idc
	window.process = { env } as any;

	await Promise.all([
		initZoom(current),
		current.listen("on_language_changed", (ev) => setLanguage(UiLanguage[ev.payload as string])),
		current.listen("reload", () => location.reload()),
		current.listen("refresh", () => void refreshPage()),
		current.listen("settings-data-updated", (ev) => {
			const data = ev.payload;
			TauriCookie.setEncoded(new Map(data ? Object.entries(data as Record<string, string>) : []));
		}),
		initSettings(),
	]);

	if (!isTauriMobile()) {
		setOnLanguageChangeCallback((language) => void invoke("set_language", { language }));
		// Boot-time call sets the Rust-side locale for native dialogs; on macOS/Linux it also rebuilds the app menu.
		await invoke("set_language", { language: resolveLanguage(getCachedSetting("general.language")) });
	}
};

export default subscribeEvents;

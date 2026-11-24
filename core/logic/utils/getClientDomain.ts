import { getExecutingEnvironment } from "@app/resolveModule/env";

export const getClientDomain = (webEditorUrl?: string): string => {
	if (webEditorUrl) return webEditorUrl.replace(/\/+$/, "");

	let domain = "";
	if (typeof window !== "undefined") domain = window.location.origin;
	if (getExecutingEnvironment() === "tauri") domain = "https://app.gram.ax";
	return domain;
};

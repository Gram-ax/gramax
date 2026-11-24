import { WINDOWS_TITLEBAR_HEIGHT } from "@core-ui/hooks/useNativeTitlebarOffset";
import t from "@ext/localization/locale/translate";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useStore } from "zustand";
import { invoke } from "../window/commands";
import "./windowsTitleBar.css";

// Segoe Fluent Icons (Windows 11) and Segoe MDL2 Assets (Windows 10) share these code points.
const GLYPH = {
	minimize: "\uE921",
	maximize: "\uE922",
	restore: "\uE923",
	close: "\uE8BB",
};

const useIsMaximized = () => {
	const [isMaximized, setIsMaximized] = useState(false);

	useEffect(() => {
		const current = getCurrentWindow();
		let frame = 0;

		const update = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => void current.isMaximized().then(setIsMaximized));
		};

		update();
		window.addEventListener("resize", update);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("resize", update);
		};
	}, []);

	return isMaximized;
};

const WindowsTitleBar = () => {
	const isMaximized = useIsMaximized();
	useStore(cachedSettingsStore, (s) => s.values.general.language);

	const maximizeLabel = isMaximized ? t("window.restore") : t("window.maximize");

	return (
		// Like the system caption buttons, they never take focus away from the page.
		<div
			className="windows-titlebar-controls"
			onMouseDown={(e) => e.preventDefault()}
			style={{ height: WINDOWS_TITLEBAR_HEIGHT }}
		>
			<button
				aria-label={t("window.minimize")}
				className="windows-titlebar-button"
				onClick={() => void invoke("minimize_window")}
				tabIndex={-1}
				title={t("window.minimize")}
				type="button"
			>
				{GLYPH.minimize}
			</button>
			<button
				aria-label={maximizeLabel}
				className="windows-titlebar-button"
				onClick={() => void getCurrentWindow().toggleMaximize()}
				tabIndex={-1}
				title={maximizeLabel}
				type="button"
			>
				{isMaximized ? GLYPH.restore : GLYPH.maximize}
			</button>
			<button
				aria-label={t("window.close")}
				className="windows-titlebar-button close"
				onClick={() => window.close()}
				tabIndex={-1}
				title={t("window.close")}
				type="button"
			>
				{GLYPH.close}
			</button>
		</div>
	);
};

// Mounted apart from the app root, before it boots: an undecorated window without its buttons cannot be closed.
// The drag area is the macOS one (apps/tauri/src/index.tsx).
export const mountWindowsTitleBar = () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	createRoot(host).render(<WindowsTitleBar />);
};

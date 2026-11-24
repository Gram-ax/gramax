// biome-ignore lint/style/noRestrictedImports: CSS-only import for theme variables
import "ics-ui-kit/theme.css";
import "../../../core/ui-kit/index.css";
import "../../../core/styles/main.css";
import { isTauriMobile } from "@app/resolveModule/env";
import { WINDOWS_TITLEBAR_HEIGHT } from "@core-ui/hooks/useNativeTitlebarOffset";
import { isNativeTitlebarRequested } from "@core-ui/hooks/useWindowControlsSide";
// biome-ignore lint/style/noRestrictedImports: idc
import styled from "@emotion/styled";
import { createRoot } from "react-dom/client";
import App from "../../web/src/App";
import * as debug from "../../web/src/debug";
import subscribeEvents from "./events";
import ForwardBackward from "./ForwardBackward";
import { watchHistoryAvailability } from "./HistoryAvailabilityStore";
import SwipeNavigation from "./swipeNavigation/SwipeNavigation";
import { mountWindowsTitleBar } from "./titlebar/WindowsTitleBar";
import UpdateChecker from "./update/UpdateChecker";

const DragableArea = styled.div`
	user-select: none;
	position: absolute;
	top: 0;
	left: 0;
	width: 100vw;
	height: 1.45rem;
	background-color: transparent;
	z-index: var(--z-index-top-menu-dragable-area);

	@media print {
		display: none;
	}
`;

// biome-ignore lint/suspicious/noExplicitAny: idc
window.debug = { ...(debug as any) };

const isWindows = navigator.userAgent.includes("Windows");
const hasWindowsTitleBar = isWindows && !isNativeTitlebarRequested();
if (hasWindowsTitleBar) mountWindowsTitleBar();

window.addEventListener("load", async () => {
	await subscribeEvents();

	const isMacOS = navigator.userAgent.includes("Mac");
	const isMacOSDesktop = isMacOS && !isTauriMobile();
	if (isMacOSDesktop) watchHistoryAvailability();

	const container = document.getElementById("root");
	const root = createRoot(container);

	root.render(
		<>
			<ForwardBackward />
			<App />
			<UpdateChecker />
			{(isMacOS || hasWindowsTitleBar) && (
				<DragableArea
					data-tauri-drag-region
					style={isWindows ? { height: WINDOWS_TITLEBAR_HEIGHT } : undefined}
				/>
			)}
			{isMacOSDesktop && <SwipeNavigation />}
		</>,
	);
});

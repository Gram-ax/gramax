// biome-ignore lint/style/noRestrictedImports: CSS-only import for theme variables
import "ics-ui-kit/theme.css";
import "../../../core/ui-kit/index.css";
import "../../../core/styles/main.css";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createRoot } from "react-dom/client";
import { GesCloudNotFoundPage } from "./components/GesCloudNotFoundPage";

const container = document.getElementById("root");
if (container)
	createRoot(container).render(
		<TooltipProvider>
			<GesCloudNotFoundPage />
		</TooltipProvider>,
	);

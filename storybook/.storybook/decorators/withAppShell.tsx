import type PageDataContext from "@core/Context/PageDataContext";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import type UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import type { Decorator } from "@storybook/react-vite";
import { Toaster } from "@ui-kit/Toast";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { useLayoutEffect } from "react";

// `ErrorDialog` reads the version from the page context; only the fields it touches are mocked.
const pageContext = {
	isLogged: true,
	conf: { version: "6.3.1", isRelease: true },
} as PageDataContext;

// Mirrors `scripts/web/bodyDatasetInjector.js`, which Storybook's own iframe never loads.
const applyTheme = (theme: string) => {
	document.documentElement.className = theme;
	document.body.dataset.theme = theme;
};

const withAppShell: Decorator = (Story, context) => {
	const { lang, theme } = context.globals as { theme: string; lang: UiLanguage };

	useLayoutEffect(() => {
		applyTheme(theme);
	}, [theme]);

	// `t()` reads the language from the settings store, not from a React context.
	cachedSettingsStore.getState().set("general.language", lang);

	// `Toaster` goes before the story: sonner subscribes in an effect, and a story that toasts
	// from its own mount effect would otherwise emit before anyone listens.
	return (
		<PageDataContextService.Provider value={pageContext}>
			<TooltipProvider>
				<Toaster />
				<Story />
			</TooltipProvider>
		</PageDataContextService.Provider>
	);
};

export default withAppShell;

// Same sheets, same order as the app's `apps/*/src/index.tsx` and html plugin load them.
// biome-ignore lint/style/noRestrictedImports: CSS-only import for theme variables
import "ics-ui-kit/theme.css";
import "../../core/styles/base.css";
import "../../core/styles/vars.css";
import "../../core/styles/themes.css";
import "../../core/ui-kit/index.css";
import "../../core/styles/main.css";
// Last: lifts the viewport scroll lock that `base.css` sets.
import "./preview.css";

import type { Preview } from "@storybook/react-vite";
import { scopeActEnvironmentToAct } from "./actEnvironment";
import withAppShell from "./decorators/withAppShell";
import { preventDocsFocusScroll } from "./docsFocus";

preventDocsFocusScroll();
scopeActEnvironmentToAct();

const preview: Preview = {
	parameters: {
		layout: "centered",
		controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
	},

	globalTypes: {
		theme: {
			description: "Тема оформления",
			toolbar: {
				title: "Тема",
				icon: "circlehollow",
				items: [
					{ value: "light", title: "Светлая" },
					{ value: "dark", title: "Тёмная" },
				],
				dynamicTitle: true,
			},
		},
		lang: {
			description: "Язык интерфейса",
			toolbar: {
				title: "Язык",
				icon: "globe",
				items: [
					{ value: "ru", title: "Русский" },
					{ value: "en", title: "English" },
				],
				dynamicTitle: true,
			},
		},
	},

	initialGlobals: { theme: "light", lang: "ru" },

	decorators: [withAppShell],
};

export default preview;

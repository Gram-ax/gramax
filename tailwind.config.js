// tailwind.config.js
// biome-ignore lint/style/noRestrictedImports: expected
import icsPreset from "ics-ui-kit/tailwind.preset";
import { dirname, resolve } from "path";
import plugin from "tailwindcss/plugin";
import { fileURLToPath } from "url";
import { tailwindScreens } from "./core/ui-logic/constants/breakpoints";

const root = dirname(fileURLToPath(import.meta.url));

// The kit declares `touch` as a raw screen, and Tailwind 3.4 drops every `max-*` variant while any screen is raw.
// `touch:` comes back below as a plain variant with the same media query.
const { touch: _touchScreen, ...kitScreens } = icsPreset.theme.extend.screens;
const preset = {
	...icsPreset,
	theme: { ...icsPreset.theme, extend: { ...icsPreset.theme.extend, screens: kitScreens } },
};

/** @type {import('tailwindcss').Config} */
export default {
	presets: [preset],
	content: [
		resolve(root, "core/**/*.{ts,tsx}"),
		resolve(root, "app/**/*.{ts,tsx}"),
		resolve(root, "apps/**/*.{ts,tsx}"),
		resolve(root, "storybook/**/*.{ts,tsx}"),
		resolve(root, "node_modules/ics-ui-kit/dist/**/*.js"),
	],
	theme: {
		screens: tailwindScreens,
		extend: {
			colors: {
				// Already a finished colour rather than the `hsl(var(--x))` the kit tokens use, so
				// it is spelled without the wrapper. It exists as a CSS variable because the
				// article stylesheet has always painted links with it; this makes the same colour
				// reachable from a utility class outside `.article`.
				link: "var(--color-link)",
				status: {
					purple: {
						DEFAULT: "hsl(var(--status-purple))",
						"primary-bg": "hsl(var(--status-purple-primary-bg))",
					},
				},
			},
			boxShadow: {
				"glass-xl": "var(--shadow-glass-xl)",
			},
			animation: {
				"sync-progress": "sync-progress 1s linear infinite",
				"wifi-pulse": "wifi-pulse 1.5s cubic-bezier(.65,.815,.735,.395) infinite",
			},
			keyframes: {
				"sync-progress": {
					to: { strokeDashoffset: "-10" },
				},
				"wifi-pulse": {
					"0%": { opacity: "0.5" },
					"33%": { opacity: "0.5" },
					"66%": { opacity: "1" },
					"100%": { opacity: "0.5" },
				},
			},
		},
	},
	plugins: [
		plugin(({ addVariant }) => addVariant("touch", "@media (pointer: coarse)")),
		plugin(({ addUtilities }) => {
			addUtilities({
				".backdrop-glass-clear": { backdropFilter: "var(--glass-clear)" },
				".backdrop-glass-thin": { backdropFilter: "var(--glass-thin)" },
				".backdrop-glass-regular": { backdropFilter: "var(--glass-regular)" },
				".backdrop-glass-thick": { backdropFilter: "var(--glass-thick)" },
			});
		}),
	],
};

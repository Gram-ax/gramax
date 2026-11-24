import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { StorybookConfig } from "@storybook/react-vite";

// Vite settings live in `storybook/vite.config.ts`, which the builder loads on its own.
const config: StorybookConfig = {
	stories: ["../../core/**/*.stories.@(ts|tsx)"],
	addons: ["@storybook/addon-docs", "@storybook/addon-links", "@storybook/addon-mcp"],
	core: { disableTelemetry: true },
	framework: { name: "@storybook/react-vite", options: {} },
	// Static builds are served from a `/storybook/` subpath; dev serves from root.
	viteFinal: async (config) => ({
		...config,
		base: process.env.NODE_ENV === "development" ? "" : "/storybook/",
		// The dev builder overwrites `server` after loading the Vite config, so the rule lives here. A worktree's
		// `node_modules` is a symlink, and Vite checks real paths: without this, deps (fonts included) get 403.
		server: {
			...config.server,
			fs: {
				...config.server?.fs,
				allow: [resolve(config.root, ".."), realpathSync(resolve(config.root, "..", "node_modules"))],
			},
		},
		define: {
			...config.define,
			// The root config defaults to `next` (docportal), where session recording is unavailable.
			"process.env.VITE_ENVIRONMENT": JSON.stringify("web"),
		},
	}),
};

export default config;

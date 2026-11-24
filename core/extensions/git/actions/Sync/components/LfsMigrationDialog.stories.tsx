import type { WorkspaceLfsMigrationStats } from "@app/commands/versionControl/lfs/getWorkspaceLfsMigrationStats";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import LfsMigrationDialog from "@ext/git/actions/Sync/components/LfsMigrationDialog";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef } from "react";

/** Added for #927: expanding the technical details must grow the dialog smoothly, not jump. */
const meta = {
	title: "core/extensions/git/actions/Sync/LfsMigrationDialog",
	component: LfsMigrationDialog,
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof LfsMigrationDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

type Stats = WorkspaceLfsMigrationStats | "pending" | "failed";

const answer = (stats: Stats) => {
	if (stats === "pending") return new Promise<Response>(() => {});
	// `FetchService` parses the error body as JSON; an empty body would take the parse-failure path.
	if (stats === "failed") {
		return Promise.resolve(
			new Response(JSON.stringify({ message: "workspace is not available" }), {
				status: 500,
				headers: { "content-type": "application/json" },
			}),
		);
	}
	return Promise.resolve(new Response(JSON.stringify(stats), { headers: { "content-type": "application/json" } }));
};

/**
 * Storybook has no server, so the stats request is stubbed. Patched during render, not in an
 * effect: child effects run before the decorator's, and the dialog would fetch first.
 */
const withStats = (stats: Stats): Decorator => {
	return (Story) => {
		const original = useRef(window.fetch).current;
		window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			return url.includes("getWorkspaceLfsMigrationStats") ? answer(stats) : original(input, init);
		}) as typeof window.fetch;

		useEffect(() => {
			return () => {
				window.fetch = original;
			};
		}, [original]);

		return <Story />;
	};
};

const apiUrlCreator = new ApiUrlCreator("", "gramax-docs");

const added = ["*.psd", "*.blend", "*.ai"];
const removed = ["*.pdf"];

const fileDiff = {
	before: ["*.pdf filter=lfs diff=lfs merge=lfs -text", "*.zip filter=lfs diff=lfs merge=lfs -text", ""].join("\n"),
	after: [
		"*.zip filter=lfs diff=lfs merge=lfs -text",
		"*.psd filter=lfs diff=lfs merge=lfs -text",
		"*.blend filter=lfs diff=lfs merge=lfs -text",
		"*.ai filter=lfs diff=lfs merge=lfs -text",
		"",
	].join("\n"),
};

const base = {
	apiUrlCreator,
	added,
	removed,
	fileDiff,
	onSettled: () => {},
};

export const Default: Story = {
	decorators: [withStats({ fileCount: 128, totalSize: 734_003_200 })],
	args: base,
};

export const StatsLoading: Story = {
	decorators: [withStats("pending")],
	args: base,
};

/** The stats are optional, so a failed request drops the line instead of spinning forever. */
export const StatsUnavailable: Story = {
	decorators: [withStats("failed")],
	args: base,
};

/** No `.gitattributes` in the catalog yet, so there is no diff and no technical details block. */
export const WithoutDiff: Story = {
	decorators: [withStats({ fileCount: 4, totalSize: 12_582_912 })],
	args: { ...base, fileDiff: undefined },
};

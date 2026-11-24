/** @jest-environment node */
import saveSections from "@app/commands/workspace/saveSections";
import type Context from "@core/Context/Context";
import { UNCATEGORIZED_ID } from "@ext/workspace/layout/homeLayoutTypes";
import type { WorkspaceConfig, WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";

const brokenLinks = {
	type: "widget" as const,
	id: "links",
	widget: "html" as const,
	w: 1,
	h: 2,
	props: { html: '<iframe src="http://unsafe"></iframe>' },
};

const setup = (initial: WorkspaceConfig) => {
	let config = initial;
	const update = jest.fn((next: WorkspaceConfig) => {
		config = next;
	});
	const save = jest.fn();
	Reflect.set(saveSections, "_app", {
		wm: {
			getWorkspaceAssets: () => ({ widgets: { ids: async () => [] } }),
			current: () => ({ path: () => "/ws" }),
			getWorkspaceConfig: () => ({ config: { inner: () => config, update, save } }),
		},
	});
	return { save, saved: () => config };
};

describe("workspace/saveSections", () => {
	test("accepts a widget that was already broken before the save", async () => {
		const items: WorkspaceLayoutItem[] = [brokenLinks];
		const { saved } = setup({ name: "W", layout: { items } });

		await saveSections.do({
			ctx: {} as Context,
			scope: "global",
			sections: [{ id: UNCATEGORIZED_ID, items: [brokenLinks] }],
		});

		expect(saved().layout?.items).toEqual(items);
	});

	test("rejects the same widget once the session changed it", async () => {
		const { save } = setup({ name: "W", layout: { items: [brokenLinks] } });
		const changed = { ...brokenLinks, props: { html: '<iframe src="http://changed"></iframe>' } };

		await expect(
			saveSections.do({
				ctx: {} as Context,
				scope: "global",
				sections: [{ id: UNCATEGORIZED_ID, items: [changed] }],
			}),
		).rejects.toThrow("Invalid home widget");
		expect(save).not.toHaveBeenCalled();
	});
});

import type Context from "@core/Context/Context";
import { createApplicationCacheKey } from "./createApplicationCacheKey";

const context = (overrides: Record<string, unknown> = {}): Context =>
	({
		contentLanguage: "ru",
		ui: "ru",
		domain: "docs.example.com",
		viewId: { docs: "public" },
		user: {
			toJSON: () => ({
				type: "enterprise",
				isLogged: true,
				catalogPermission: { type: "strict", permissions: { docs: { permissions: "read" } } },
			}),
		},
		...overrides,
	}) as unknown as Context;

describe("createApplicationCacheKey", () => {
	it("uses canonical object key order for equivalent request data", () => {
		const first = createApplicationCacheKey(context(), {
			select: ["status"],
			filter: { status: "draft", owner: "alice" },
		});
		const second = createApplicationCacheKey(context(), {
			filter: { owner: "alice", status: "draft" },
			select: ["status"],
		});

		expect(first).toBe(second);
	});

	it.each([
		["content language", { contentLanguage: "en" }],
		["catalog view", { viewId: { docs: "internal" } }],
	])("separates entries with a different %s", (_, override) => {
		const request = { select: ["status"] };

		expect(createApplicationCacheKey(context(), request)).not.toBe(
			createApplicationCacheKey(context(override), request),
		);
	});

	it.each([
		["UI language", { ui: "en" }],
		["domain", { domain: "other.example.com" }],
		["user", { user: { toJSON: () => ({ type: "base", isLogged: false }) } }],
	])("reuses entries when only %s changes", (_, override) => {
		const request = { select: ["status"] };

		expect(createApplicationCacheKey(context(), request)).toBe(
			createApplicationCacheKey(context(override), request),
		);
	});
});

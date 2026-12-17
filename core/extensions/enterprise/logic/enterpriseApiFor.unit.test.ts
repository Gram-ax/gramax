/** @jest-environment node */
import history from "@app/commands/enterprise/notifications/history";
import summary from "@app/commands/enterprise/notifications/summary";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import { GesError } from "@ext/enterprise/errors/GesError";
import { enterpriseApiFor } from "./enterpriseApiFor";

const reader = () => new EnterpriseUser(true, undefined, undefined, undefined, undefined, undefined, "reader-token");
const app = (gesUrl: string | undefined, sources: unknown[] = []) =>
	({
		wm: { current: () => ({ config: async () => ({ enterprise: { gesUrl } }), path: () => "/workspace" }) },
		rp: { getSourceDatas: () => sources },
	}) as unknown as Application;

describe("notification commands using EnterpriseApi", () => {
	afterEach(() => jest.restoreAllMocks());

	test.each(["all", "unread", "action", "reminders", "invalid", undefined])(
		"history tab %s keeps its existing fallback",
		(tab) => {
			const params = history.params({} as Context, { tab }, undefined);
			expect(params.tab).toBe(tab && tab !== "invalid" ? tab : "all");
		},
	);

	test("portal readers use their session token without an editor source", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json({ unread: 2 }));
		const ctx = { user: reader() } as unknown as Context;
		Reflect.set(summary, "_app", app("https://ges.test"));
		await expect(summary.do({ ctx })).resolves.toEqual({ unread: 2 });
		expect(fetchMock).toHaveBeenCalledWith("https://ges.test/enterprise/notifications/v2/summary", {
			headers: { Authorization: "Bearer reader-token" },
			signal: expect.any(AbortSignal),
		});
	});

	test("the configured enterprise source retains priority over the session", async () => {
		const connection = await enterpriseApiFor(
			app("https://ges.test", [{ domain: "ges.test", token: "source-token" }]),
			{ user: reader() } as unknown as Context,
		);
		expect(connection?.token).toBe("source-token");
	});

	test.each([undefined, "https://ges.test"])(
		"without configuration or token (%s) commands reject before calling GES",
		async (gesUrl) => {
			const fetchMock = jest.spyOn(global, "fetch");
			const ctx = {} as Context;
			const application = app(gesUrl);
			Reflect.set(summary, "_app", application);
			Reflect.set(history, "_app", application);
			await expect(enterpriseApiFor(application, ctx)).resolves.toBeNull();
			await expect(summary.do({ ctx })).rejects.toThrow("Enterprise server is not configured");
			await expect(history.do({ ctx, tab: "all", filters: {} })).rejects.toThrow(
				"Enterprise server is not configured",
			);
			expect(fetchMock).not.toHaveBeenCalled();
		},
	);

	test("summary polling remains silent while history preserves its error", async () => {
		jest.spyOn(global, "fetch").mockImplementation(async () => new Response(null, { status: 503 }));
		const ctx = { user: reader() } as unknown as Context;
		const application = app("https://ges.test");
		Reflect.set(summary, "_app", application);
		Reflect.set(history, "_app", application);
		await expect(summary.do({ ctx })).resolves.toBeNull();
		await expect(history.do({ ctx, tab: "all", filters: {} })).rejects.toEqual(new GesError("unavailable"));
	});
});

/** @jest-environment node */
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { GesError } from "@ext/enterprise/errors/GesError";
import type { HistoryTab } from "@ext/enterprise/notifications/center/types";

jest.mock("@components/Atoms/RichText/parseRichText", () => ({ stripMarkup: (value: string) => value }));

jest.mock("@ext/enterprise/errors/getEnterpriseErrors", () => ({ EnterpriseErrorCode: {} }));

const baseUrl = "https://ges.example/base";
const api = new EnterpriseApi(baseUrl);

describe("EnterpriseApi notification HTTP contract", () => {
	afterEach(() => jest.restoreAllMocks());

	test.each([
		[503, "database-not-configured", true],
		[503, "another-reason", false],
		[500, "database-not-configured", false],
	])(
		"recognizes only an explicitly unconfigured database (%s, %s)",
		async (status: number, reason: string, disabled: boolean) => {
			jest.spyOn(global, "fetch").mockResolvedValue(Response.json({ reason }, { status }));
			const error = new GesError("not-found");
			const result = api.subscriptionSettingsLoadFailure(error);
			if (disabled) await expect(result).resolves.toEqual({ reason });
			else await expect(result).rejects.toBe(error);
		},
	);

	test.each([
		["summary", () => api.getNotificationsSummary("token")],
		["filters", () => api.getNotificationFilterOptions("token")],
	] as const)("GET %s preserves authorization, timeout and JSON response", async (endpoint, send) => {
		const payload = { value: "GES response" };
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json(payload));
		const timeout = jest.spyOn(AbortSignal, "timeout");
		await expect(send()).resolves.toEqual(payload);
		expect(timeout).toHaveBeenCalledWith(10_000);
		expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/enterprise/notifications/v2/${endpoint}`, {
			headers: { Authorization: "Bearer token" },
			signal: expect.any(AbortSignal),
		});
	});

	test.each<HistoryTab>(["all", "unread", "action", "reminders", "arrivals", "deliveries"])(
		"history preserves %s, cursor, filters and page size",
		async (tab) => {
			const payload = { items: [], nextCursor: "next" };
			const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json(payload));
			const filters = {
				from: "2026-11-01T00:00:00Z",
				to: "2026-11-17T23:59:59Z",
				actors: ["a@bank.ru", "b@bank.ru"],
				catalogs: ["bank/cards", "bank/deposits"],
			};
			await expect(api.getNotificationsHistory("reader-token", tab, "cursor+1", filters)).resolves.toEqual(
				payload,
			);
			const [url, options] = fetchMock.mock.calls[0];
			expect(new URL(String(url)).pathname).toBe("/base/enterprise/notifications/v2/history");
			expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
				tab,
				limit: "30",
				cursor: "cursor+1",
				from: filters.from,
				to: filters.to,
				actors: "a@bank.ru,b@bank.ru",
				catalogs: "bank/cards,bank/deposits",
			});
			expect(options).toEqual({
				headers: { Authorization: "Bearer reader-token" },
				signal: expect.any(AbortSignal),
			});
		},
	);

	test("history distinguishes an empty selection from absent filters", async () => {
		const fetchMock = jest
			.spyOn(global, "fetch")
			.mockImplementation(async () => Response.json({ items: [], nextCursor: null }));
		await api.getNotificationsHistory("token", "all");
		await api.getNotificationsHistory("token", "all", undefined, { actors: [], catalogs: [] });
		expect(new URL(String(fetchMock.mock.calls[0][0])).search).toBe("?tab=all&limit=30");
		expect(new URL(String(fetchMock.mock.calls[1][0])).search).toBe("?tab=all&limit=30&actors=&catalogs=");
	});

	test.each([
		["mark-read", { ids: [1, 2], read: true }, () => api.markNotificationsRead("token", [1, 2], true)],
		["mark-read", { ids: [1], read: false }, () => api.markNotificationsRead("token", [1], false)],
		["mark-all-read", {}, () => api.markAllNotificationsRead("token")],
		[
			"read-by-object",
			{ resourceId: "bank/cards", path: "folder/tariffs.md" },
			() => api.readNotificationsByObject("token", "bank/cards", "folder/tariffs.md"),
		],
	] as const)("POST %s accepts an empty success response", async (endpoint, body, send) => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
		const timeout = jest.spyOn(AbortSignal, "timeout");
		await expect(send()).resolves.toBeUndefined();
		expect(timeout).toHaveBeenCalledWith(10_000);
		expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}/enterprise/notifications/v2/${endpoint}`, {
			method: "POST",
			headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
			body: JSON.stringify(body),
			signal: expect.any(AbortSignal),
		});
	});

	test.each([
		[401, "unauthorized"],
		[403, "unauthorized"],
		[404, "not-found"],
		[429, "invalid"],
		[503, "unavailable"],
	] as const)("GET and POST preserve GesError for HTTP %s", async (status, code) => {
		jest.spyOn(global, "fetch").mockImplementation(async () => new Response(null, { status }));
		await expect(api.getNotificationsSummary("token")).rejects.toEqual(new GesError(code));
		await expect(api.markAllNotificationsRead("token")).rejects.toEqual(new GesError(code));
	});

	test("network failures remain GesError offline", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network down"));
		await expect(api.getNotificationsSummary("token")).rejects.toEqual(new GesError("offline"));
		await expect(api.markAllNotificationsRead("token")).rejects.toEqual(new GesError("offline"));
	});

	test("GET and POST stop on the same ten-second timeout", async () => {
		jest.useFakeTimers();
		try {
			jest.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
				const controller = new AbortController();
				setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms);
				return controller.signal;
			});
			jest.spyOn(global, "fetch").mockImplementation(
				(_url, options) =>
					new Promise((_resolve, reject) => {
						options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
							once: true,
						});
					}),
			);
			const results = Promise.allSettled([
				api.getNotificationsSummary("token"),
				api.markAllNotificationsRead("token"),
			]);
			await jest.advanceTimersByTimeAsync(10_000);
			expect(await results).toEqual([
				{ status: "rejected", reason: new GesError("offline") },
				{ status: "rejected", reason: new GesError("offline") },
			]);
		} finally {
			jest.useRealTimers();
		}
	});
	describe("subscription requests", () => {
		const target = {
			resourceId: "bank/cards",
			path: "cards/life + extra.md",
			nodeKind: "article" as const,
			title: "Life + card",
		};
		const subscribers = [{ kind: "user" as const, value: "reader@bank.ru", name: "Reader" }];
		const selection = { enabled: true, includeChildren: false, includeComments: true, subscribers };
		test.each(["state", "search"])(
			"GET %s encodes the complete target and preserves its response",
			async (operation) => {
				const payload = operation === "state" ? { enabled: true } : subscribers;
				const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async () => Response.json(payload));
				const result =
					operation === "state"
						? await api.getSubscriptionState("token", target)
						: await api.getSubscriberCandidates("token", target, "Reader +");
				expect(result).toEqual(payload);
				const [url, init] = fetchMock.mock.calls[0];
				expect(new URL(String(url)).pathname).toBe(
					`/base/enterprise/notifications/v2/subscriptions/${operation}`,
				);
				expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
					...target,
					...(operation === "search" && { q: "Reader +" }),
				});
				expect(init.headers).toEqual({ Authorization: "Bearer token" });
			},
		);
		test.each([
			["preview", { ...target, subscribers }, () => api.previewSubscribers("token", target, subscribers)],
			["save", { ...target, ...selection }, () => api.saveSubscription("token", target, selection)],
		] as const)("POST %s preserves the selection and parsed result", async (operation, body, send) => {
			const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json({ enabled: true }));
			await expect(send()).resolves.toEqual({ enabled: true });
			expect(fetchMock).toHaveBeenCalledWith(
				`${baseUrl}/enterprise/notifications/v2/subscriptions/${operation}`,
				{
					method: "POST",
					headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
					body: JSON.stringify(body),
					signal: expect.any(AbortSignal),
				},
			);
		});
	});
	test("broadcast group search preserves query, resource and authenticated token", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json([]));
		await api.getBroadcastGroups("token", "bank/cards", "Mixed + group");
		const [url, init] = fetchMock.mock.calls[0];
		expect(new URL(String(url)).pathname).toBe("/base/enterprise/notifications/v2/groups");
		expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
			resourceId: "bank/cards",
			q: "Mixed + group",
		});
		expect(init.headers).toEqual({ Authorization: "Bearer token" });
	});
	test.each(["preview", "send"])("broadcast %s uses the shared authenticated API", async (operation) => {
		const draft = {
			mainBranch: "release/docs",
			resourceId: "bank/cards",
			groups: ["operators"],
			articles: [{ path: "tariffs.md", title: "Tariffs", version: "blob" }],
			title: "Changes",
			operationId: "872f25c7-677f-4562-acc3-06353635cce0",
		};
		const payload = { id: 1, recipients: 2 };
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json(payload));
		await expect(
			operation === "send" ? api.sendBroadcast("token", draft) : api.previewBroadcast("token", draft),
		).resolves.toEqual(payload);
		expect(fetchMock).toHaveBeenCalledWith(
			`${baseUrl}/enterprise/notifications/v2/broadcasts${operation === "preview" ? "/preview" : ""}`,
			{
				method: "POST",
				headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
				body: JSON.stringify(draft),
				signal: expect.any(AbortSignal),
			},
		);
	});
	test.each([
		[412, { confirmationRequired: true, recipients: 503 }],
		[409, { publicationChanged: true, publicationSnapshot: "b".repeat(64), recipients: 503 }],
	] as const)("a %i response reaches the sender for another confirmation", async (status, payload) => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(Response.json(payload, { status }));
		await expect(
			api.sendBroadcast("token", {
				mainBranch: "release/docs",
				resourceId: "bank/cards",
				groups: ["support"],
				articles: [{ path: "tariffs.md", title: "Tariffs", version: "blob" }],
				title: "Changes",
				operationId: "872f25c7-677f-4562-acc3-06353635cce0",
				confirmedRecipients: 502,
			}),
		).resolves.toEqual(payload);
		expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ confirmedRecipients: 502 });
	});
});

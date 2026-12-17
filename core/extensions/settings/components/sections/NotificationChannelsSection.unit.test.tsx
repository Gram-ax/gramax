import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import NotificationChannelsSection from "./NotificationChannelsSection";

jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: jest.fn() }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const api = { personalNotificationChannels: () => "/channels" };
	return { useApiUrlCreator: () => api };
});

beforeAll(() => {
	Element.prototype.scrollIntoView = jest.fn();
	Element.prototype.hasPointerCapture = jest.fn(() => false);
});

beforeEach(() => {
	jest.mocked(FetchService.fetch).mockReset();
});

jest.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: ({ count }: { count: number }) => ({
		getTotalSize: () => count * 60,
		getVirtualItems: () =>
			Array.from({ length: count }, (_, index) => ({
				index,
				key: index,
				start: index * 60,
				end: (index + 1) * 60,
			})),
		measureElement: jest.fn(),
	}),
}));

function renderSettings(
	mailConfigured: boolean,
	titles = ["Поиск"],
	canEdit: boolean | boolean[] = true,
	channel: "app" | "mail" | "app-and-mail" = "app",
	channelOverride: "app" | "mail" | "app-and-mail" | null = channel,
) {
	(FetchService.fetch as jest.Mock).mockResolvedValue({
		ok: true,
		json: async () => ({
			mailConfigured,
			channel,
			defaultChannel: "app-and-mail",
			channelOverride,
			subscriptions: titles.map((title, i) => ({
				id: String(i + 1),
				title,
				nodeKind: "article",
				source: "self",
				canEdit: Array.isArray(canEdit) ? canEdit[i] : canEdit,
				resourceId: "docs",
				path: title,
			})),
		}),
	});
	render(
		<TooltipProvider>
			<NotificationChannelsSection />
		</TooltipProvider>,
	);
}

const warning = t("notifications.subscriptions.channel-unavailable");
const warningLabel = t("notifications.subscriptions.channel-unavailable-label");
const rowChoice = (title: string) => within(screen.getByText(title).closest("tr")).queryByRole("checkbox");
const deleteSelected = (count: number) =>
	screen.getByRole("button", { name: `${t("notifications.subscriptions.unsubscribe")} ${count}` });

it("shows the global channel selector above the empty state and hides search when there are no subscriptions", async () => {
	renderSettings(true, [], true, "app-and-mail");
	await screen.findByRole("heading", { name: t("notifications.subscriptions.personal-empty") });
	expect(screen.getByText(t("notifications.subscriptions.personal-empty-description"))).toBeTruthy();
	expect(screen.getByText(t("notifications.subscriptions.channel-description"))).toBeTruthy();
	const combobox = screen.getByRole("combobox", { name: t("notifications.subscriptions.channel") });
	expect(combobox.textContent).toContain(t("notifications.subscriptions.channel-app-and-mail"));
	expect(screen.queryByRole("textbox")).toBeNull();
});

it("shows the resolved default channel without a workspace-default option and allows changing it", async () => {
	renderSettings(true, [], true, "app-and-mail", null);
	const combobox = await screen.findByRole("combobox", { name: t("notifications.subscriptions.channel") });
	expect(combobox.textContent).toBe(t("notifications.subscriptions.channel-app-and-mail"));
	expect(screen.getByText(t("notifications.subscriptions.channel-description"))).toBeTruthy();

	const fetch = jest.mocked(FetchService.fetch);
	fetch.mockResolvedValue({ ok: true, json: async () => true } as Awaited<ReturnType<typeof FetchService.fetch>>);
	fireEvent.click(combobox);
	expect(screen.getAllByRole("option")).toHaveLength(3);
	fireEvent.click(await screen.findByRole("option", { name: t("notifications.subscriptions.channel-app") }));
	await waitFor(() => expect(combobox.textContent).toBe(t("notifications.subscriptions.channel-app")));
	expect(fetch).toHaveBeenLastCalledWith(
		"/channels",
		JSON.stringify({ channel: "app" }),
		MimeTypes.json,
		Method.POST,
		false,
	);
});

it("keeps search available when the query has no matches", async () => {
	renderSettings(true, ["A"]);
	const search = await screen.findByRole("textbox", { name: t("notifications.subscriptions.personal-search") });
	fireEvent.change(search, { target: { value: "missing" } });
	await screen.findByRole("heading", { name: t("notifications.subscriptions.no-matches") });
	fireEvent.change(search, { target: { value: "" } });
	await screen.findByText("A");
});

it("allows a reader to change their global channel while hiding row unsubscribe controls", async () => {
	renderSettings(true, ["A"], false, "app");
	await screen.findByText("A");
	const comboboxes = screen.getAllByRole("combobox");
	expect(comboboxes).toHaveLength(1);
	expect(comboboxes[0].getAttribute("aria-label")).toBe(t("notifications.subscriptions.channel"));
	expect(within(screen.getByRole("table")).queryByRole("combobox")).toBeNull();
	expect(screen.queryByRole("checkbox")).toBeNull();
	expect(screen.queryByRole("button", { name: new RegExp(t("notifications.subscriptions.unsubscribe")) })).toBeNull();
});

it("saves the global channel without a subscription id", async () => {
	renderSettings(true, ["A", "B"], true, "app");
	const combobox = await screen.findByRole("combobox", { name: t("notifications.subscriptions.channel") });
	expect(screen.getAllByRole("combobox")).toHaveLength(1);
	const fetch = jest.mocked(FetchService.fetch);
	fetch.mockResolvedValueOnce({ ok: true, json: async () => true } as Awaited<ReturnType<typeof FetchService.fetch>>);
	fireEvent.click(combobox);
	fireEvent.click(await screen.findByRole("option", { name: t("notifications.subscriptions.channel-mail") }));
	await waitFor(() =>
		expect(fetch).toHaveBeenLastCalledWith(
			"/channels",
			JSON.stringify({ channel: "mail" }),
			MimeTypes.json,
			Method.POST,
			false,
		),
	);
	await waitFor(() => expect(combobox.textContent).toContain(t("notifications.subscriptions.channel-mail")));
});

it("selects only editable rows, unsubscribes multiple rows in a single batch request, and restores them via undo", async () => {
	renderSettings(true, ["A", "B", "C"], [true, true, false]);
	await screen.findByText("A");
	expect(screen.getByRole("cell", { name: "A" }).querySelector("svg")).toBeNull();
	const header = screen.getByRole("checkbox", { name: "Select all" });
	expect(within(screen.getByRole("table")).queryByRole("button")).toBeNull();
	expect(rowChoice("C")).toBeNull();
	fireEvent.click(rowChoice("A"));
	expect(header.getAttribute("aria-checked")).toBe("mixed");
	fireEvent.click(header);
	expect(rowChoice("B").getAttribute("aria-checked")).toBe("true");

	const fetch = jest.mocked(FetchService.fetch);
	const success = { ok: true, json: async () => true } as Awaited<ReturnType<typeof FetchService.fetch>>;
	// First attempt fails -> rows stay selected and visible with error alert
	fetch.mockRejectedValueOnce(new Error("Offline"));
	fireEvent.click(deleteSelected(2));
	expect((await screen.findByRole("alert")).textContent).toContain(t("notifications.subscriptions.personal-error"));
	expect(fetch).toHaveBeenLastCalledWith(
		"/channels",
		JSON.stringify({ ids: ["1", "2"], subscribed: false }),
		MimeTypes.json,
		Method.POST,
		false,
	);
	expect(rowChoice("A").getAttribute("aria-checked")).toBe("true");
	expect(rowChoice("B").getAttribute("aria-checked")).toBe("true");

	// Retry succeeds in a single batch call -> both removed, undo restores both in one batch call
	fetch.mockResolvedValueOnce(success);
	fireEvent.click(deleteSelected(2));
	const undo = await screen.findByRole("button", { name: t("notifications.subscriptions.undo-removal") });
	expect(screen.queryByText("A")).toBeNull();
	expect(screen.queryByText("B")).toBeNull();
	expect(screen.getByText("C")).toBeTruthy();

	fetch.mockResolvedValueOnce(success);
	fireEvent.click(undo);
	await screen.findByText("A");
	expect(screen.getByText("B")).toBeTruthy();
	expect(fetch).toHaveBeenCalledWith(
		"/channels",
		JSON.stringify({
			restore: [
				{ resourceId: "docs", path: "A", title: "A", nodeKind: "article" },
				{ resourceId: "docs", path: "B", title: "B", nodeKind: "article" },
			],
		}),
		MimeTypes.json,
		Method.POST,
		false,
	);
});

it("explains why the channel selector is disabled when SMTP is not configured", async () => {
	renderSettings(false, ["A"], true, "mail");
	const combobox = await screen.findByRole("combobox", { name: t("notifications.subscriptions.channel") });
	expect((combobox as HTMLButtonElement).disabled).toBe(true);
	expect(combobox.textContent).toContain(t("notifications.subscriptions.channel-app"));
	const info = screen.getByRole("button", { name: warningLabel });
	expect(screen.queryByText(warning)).toBeNull();
	fireEvent.keyDown(document.body, { key: "Tab" });
	act(() => info.focus());
	expect((await screen.findByRole("tooltip")).textContent).toBe(warning);
});

it("shows the global channel selector without a warning when email is available", async () => {
	renderSettings(true, ["A"], true, "app");
	const combobox = await screen.findByRole("combobox", { name: t("notifications.subscriptions.channel") });
	expect((combobox as HTMLButtonElement).disabled).toBe(false);
	expect(screen.queryByRole("button", { name: warningLabel })).toBeNull();
});

it("undo restores only its own row while a second unsubscribe is pending", async () => {
	renderSettings(true, ["A", "B"]);
	const fetch = jest.mocked(FetchService.fetch);
	const success = { ok: true, json: async () => true } as Awaited<ReturnType<typeof FetchService.fetch>>;
	await screen.findByText("A");
	fetch.mockResolvedValueOnce(success);
	fireEvent.click(rowChoice("A"));
	fireEvent.click(deleteSelected(1));
	const undo = await screen.findByRole("button", { name: t("notifications.subscriptions.undo-removal") });
	let finish: () => void;
	fetch
		.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = () => resolve(success);
				}),
		)
		.mockResolvedValueOnce(success);
	fireEvent.click(rowChoice("B"));
	fireEvent.click(deleteSelected(1));
	fireEvent.click(undo);
	await screen.findByText("A");
	await act(async () => finish());
	await waitFor(() => expect(screen.queryByText("B")).toBeNull());
	expect(screen.getByText("A")).toBeTruthy();
});

it("handles a failed load inside settings and restores the list on retry", async () => {
	const fetch = jest.mocked(FetchService.fetch);
	fetch.mockResolvedValueOnce({ ok: false } as Awaited<ReturnType<typeof FetchService.fetch>>);
	renderSettings(true, ["A"]);
	await screen.findByRole("heading", { name: t("notifications.subscriptions.personal-load-error") });
	expect(fetch).toHaveBeenCalledWith("/channels", undefined, MimeTypes.text, Method.POST, false);
	expect(screen.queryByRole("textbox")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: t("settings-empty.retry") }));
	await screen.findByText("A");
	expect(screen.queryByText(t("notifications.subscriptions.personal-load-error"))).toBeNull();
});

it("keeps the subscription visible when removing it fails", async () => {
	renderSettings(true, ["A"]);
	await screen.findByText("A");
	const fetch = jest.mocked(FetchService.fetch);
	fetch.mockRejectedValueOnce(new Error("Offline"));
	fireEvent.click(rowChoice("A"));
	fireEvent.click(deleteSelected(1));
	expect((await screen.findByRole("alert")).textContent).toContain(t("notifications.subscriptions.personal-error"));
	expect(fetch).toHaveBeenLastCalledWith(
		"/channels",
		JSON.stringify({ id: "1", subscribed: false }),
		MimeTypes.json,
		Method.POST,
		false,
	);
	expect(screen.getByText("A")).toBeTruthy();
	expect(screen.queryByRole("button", { name: t("notifications.subscriptions.undo-removal") })).toBeNull();
});

it("explains when an administrator must connect the database", async () => {
	jest.mocked(FetchService.fetch).mockResolvedValueOnce({
		ok: true,
		json: async () => ({ reason: "database-not-configured" }),
	} as Awaited<ReturnType<typeof FetchService.fetch>>);
	renderSettings(false);
	await screen.findByRole("heading", { name: t("notifications.subscriptions.database-title") });
	expect(screen.getByText(t("notifications.subscriptions.database-description"))).toBeTruthy();
	expect(screen.queryByRole("button", { name: t("settings-empty.retry") })).toBeNull();
});

it("shows catalog and section breadcrumbs and filters subscriptions by catalog", async () => {
	(FetchService.fetch as jest.Mock).mockResolvedValue({
		ok: true,
		json: async () => ({
			mailConfigured: true,
			channel: "app",
			subscriptions: [
				{
					id: "1",
					title: "Безопасность и доступы",
					nodeKind: "article",
					source: "self",
					canEdit: true,
					resourceId: "demo/handbook",
					catalogTitle: "Справочник команды",
					ancestors: ["Руководства"],
					path: "guides/security.md",
				},
				{
					id: "2",
					title: "Архитектура и RFC",
					nodeKind: "catalog",
					source: "self",
					canEdit: true,
					resourceId: "demo/architecture",
					catalogTitle: "Архитектура и RFC",
					path: "",
				},
				{
					id: "3",
					title: "ADR: Миграции",
					nodeKind: "article",
					source: "self",
					canEdit: true,
					resourceId: "demo/architecture",
					catalogTitle: "Архитектура и RFC",
					ancestors: ["ADR"],
					path: "adr/migrations.md",
				},
			],
		}),
	});
	render(
		<TooltipProvider>
			<NotificationChannelsSection />
		</TooltipProvider>,
	);

	await screen.findByText("Безопасность и доступы");
	expect(screen.getByText("Справочник команды › Руководства")).toBeTruthy();
	expect(screen.getByText("Архитектура и RFC › ADR")).toBeTruthy();
	expect(screen.getByText(t("notifications.subscriptions.entire-catalog"))).toBeTruthy();
	expect(screen.queryByText(t("notifications.subscriptions.kind-article"))).toBeNull();
	expect(screen.queryByText(t("notifications.subscriptions.kind-catalog"))).toBeNull();

	const filter = screen.getByRole("combobox", { name: t("notifications.subscriptions.catalog-filter") });
	fireEvent.click(filter);
	fireEvent.click(await screen.findByRole("option", { name: "Архитектура и RFC" }));

	expect(screen.queryByText("Безопасность и доступы")).toBeNull();
	expect(screen.getByText("ADR: Миграции")).toBeTruthy();
	// Catalog name is omitted from breadcrumb when filtered to that single catalog
	expect(screen.queryByText("Архитектура и RFC › ADR")).toBeNull();
	expect(screen.getByText("ADR")).toBeTruthy();
});

it("separates personal and group subscriptions into tabs, omits source in personal tab, and shows group name with hint in group tab", async () => {
	(FetchService.fetch as jest.Mock).mockResolvedValue({
		ok: true,
		json: async () => ({
			mailConfigured: true,
			channel: "app",
			subscriptions: [
				{
					id: "1",
					title: "ADR: Миграции",
					nodeKind: "article",
					source: "assigned",
					assignedBy: "Catalog Owner",
					canEdit: true,
					resourceId: "demo/architecture",
					catalogTitle: "Архитектура и RFC",
					ancestors: ["ADR"],
					path: "adr/migrations.md",
				},
				{
					id: "2",
					title: "Безопасность и доступы",
					nodeKind: "article",
					source: "assigned",
					group: "Информационная безопасность",
					canEdit: false,
					resourceId: "demo/handbook",
					catalogTitle: "Справочник команды",
					ancestors: ["Руководства"],
					path: "guides/security.md",
				},
			],
		}),
	});
	render(
		<TooltipProvider>
			<NotificationChannelsSection />
		</TooltipProvider>,
	);

	// Personal tab is active by default when personal subscriptions exist
	await screen.findByText("ADR: Миграции");
	expect(screen.queryByText("Безопасность и доступы")).toBeNull();
	expect(screen.queryByText(/Catalog Owner/)).toBeNull();
	expect(rowChoice("ADR: Миграции")).not.toBeNull();

	// Switch to group subscriptions via the scope select
	const scopeSelect = screen.getByRole("combobox", { name: t("notifications.subscriptions.scope-filter") });
	fireEvent.click(scopeSelect);
	fireEvent.click(await screen.findByRole("option", { name: t("notifications.subscriptions.group-tab") }));

	await screen.findByText("Безопасность и доступы");
	expect(screen.queryByText("ADR: Миграции")).toBeNull();
	expect(screen.getByText("Информационная безопасность")).toBeTruthy();
	expect(screen.queryByRole("checkbox")).toBeNull();
});

it("opens the group tab automatically when the user only has group subscriptions", async () => {
	(FetchService.fetch as jest.Mock).mockResolvedValue({
		ok: true,
		json: async () => ({
			mailConfigured: true,
			channel: "app",
			subscriptions: [
				{
					id: "10",
					title: "Руководства",
					nodeKind: "section",
					source: "assigned",
					group: "Вся команда",
					canEdit: false,
					resourceId: "demo/handbook",
					catalogTitle: "Справочник команды",
					path: "guides/_index.md",
				},
			],
		}),
	});
	render(
		<TooltipProvider>
			<NotificationChannelsSection />
		</TooltipProvider>,
	);

	await screen.findByText("Руководства");
	expect(screen.getByText("Вся команда")).toBeTruthy();
	expect(screen.queryByRole("checkbox")).toBeNull();
});

it("hides the catalog filter when all subscriptions belong to a single catalog", async () => {
	renderSettings(true, ["A", "B"]);
	await screen.findByText("A");
	expect(screen.queryByRole("combobox", { name: t("notifications.subscriptions.catalog-filter") })).toBeNull();
});

it("delays showing the loading skeleton and keeps it visible for the minimum duration without plain loading text", async () => {
	jest.useFakeTimers();
	try {
		let resolveFetch: (value: unknown) => void;
		jest.mocked(FetchService.fetch).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveFetch = resolve;
				}) as ReturnType<typeof FetchService.fetch>,
		);

		const { container } = render(
			<TooltipProvider>
				<NotificationChannelsSection />
			</TooltipProvider>,
		);

		// Never renders plain "Loading..." text
		expect(screen.queryByText(t("notifications.loading"))).toBeNull();
		// Before 100ms delay: skeleton is not shown yet
		act(() => {
			jest.advanceTimersByTime(50);
		});
		expect(container.querySelector("[data-skeleton='notification-channels']")).toBeNull();

		// After 100ms delay: skeleton becomes visible
		act(() => {
			jest.advanceTimersByTime(60);
		});
		expect(container.querySelector("[data-skeleton='notification-channels']")).not.toBeNull();

		// Resolve fetch immediately after skeleton appeared -> skeleton stays visible for remaining min duration (150ms)
		await act(async () => {
			resolveFetch({
				ok: true,
				json: async () => ({
					mailConfigured: true,
					channel: "app",
					subscriptions: [
						{
							id: "1",
							title: "Loaded article",
							nodeKind: "article",
							source: "self",
							canEdit: true,
							resourceId: "docs",
							path: "a.md",
						},
					],
				}),
			});
		});
		expect(container.querySelector("[data-skeleton='notification-channels']")).not.toBeNull();
		expect(screen.queryByText("Loaded article")).toBeNull();

		// After minimum display duration elapses, real content replaces the skeleton
		act(() => {
			jest.advanceTimersByTime(160);
		});
		expect(container.querySelector("[data-skeleton='notification-channels']")).toBeNull();
		expect(screen.getByText("Loaded article")).toBeTruthy();
	} finally {
		jest.useRealTimers();
	}
});

it("shows a loading spinner on the unsubscribe button while unsubscribing is in progress", async () => {
	renderSettings(true, ["A", "B"]);
	await screen.findByText("A");
	fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
	let resolveBatch: (value: unknown) => void;
	jest.mocked(FetchService.fetch).mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				resolveBatch = resolve;
			}) as ReturnType<typeof FetchService.fetch>,
	);

	const button = deleteSelected(2);
	fireEvent.click(button);

	await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
	expect((button as HTMLButtonElement).disabled).toBe(true);

	const ok = { ok: true, json: async () => true };
	await act(async () => {
		resolveBatch(ok);
	});
	await waitFor(() => expect(screen.queryByText("A")).toBeNull());
	expect(screen.queryByText("B")).toBeNull();
});

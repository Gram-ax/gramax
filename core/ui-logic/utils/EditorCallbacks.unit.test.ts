import type { Router } from "@core/Api/Router";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type { BaseEditorContext } from "@core-ui/stores/EditorStore";
import NavigationEvents, { type ItemRenamePatch } from "@ext/navigation/NavigationEvents";
import { createUpdateTitleFunction } from "./EditorCallbacks";

// biome-ignore lint/style/useNamingConvention: Jest module mock shape
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));

const fetchMock = FetchService.fetch as jest.Mock;

const articleProps = (): ClientArticleProps =>
	({
		ref: { path: "cat/a.md", storageId: "s" },
		pathname: "/cat/a",
		title: "Old title",
		fileName: "a",
		logicPath: "cat/a",
	}) as ClientArticleProps;

const apiUrlCreator = {
	updateItemProps: () => "update-url",
	getArticleBrotherFileNames: () => "brothers-url",
} as unknown as ApiUrlCreator;

const router = { pushPath: jest.fn() } as unknown as Router;

describe("createUpdateTitleFunction", () => {
	beforeEach(() => {
		fetchMock.mockReset();
		(router.pushPath as jest.Mock).mockReset();
	});

	test.each([null, undefined, ""])(
		"an empty title over a stub with title %p writes nothing (it would put an empty file on disk)",
		async (stubTitle) => {
			const updateTitle = createUpdateTitleFunction();
			const props = {
				...articleProps(),
				title: stubTitle,
				external: "Первая таблица",
			} as unknown as ClientArticleProps;
			const context: BaseEditorContext = { apiUrlCreator, articleProps: props, view: "1" };

			const patch = await updateTitle(context, router, "");

			expect(patch).toBeUndefined();
			expect(fetchMock).not.toHaveBeenCalled();
		},
	);

	test("an ordinary title edit (no rename) still tells the sidebar the title changed", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ shownTitle: "New title" }) });
		const updateTitle = createUpdateTitleFunction();
		const context: BaseEditorContext = { apiUrlCreator, articleProps: articleProps(), view: "1" };

		const events: unknown[] = [];
		const token = NavigationEvents.on("item-rename", (event) => {
			events.push(event);
		});

		const patch = await updateTitle(context, router, "New title");

		NavigationEvents.off(token);

		expect(patch).toEqual({
			ref: { path: "cat/a.md", storageId: "s" },
			pathname: "/cat/a",
			fileName: "a",
			logicPath: "cat/a",
			title: "New title",
		});
		expect(events).toHaveLength(1);
		expect(router.pushPath).not.toHaveBeenCalled();
	});

	test("an emptied title tells the sidebar what it shows instead: the name the server falls back to", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ shownTitle: "a" }) });
		const updateTitle = createUpdateTitleFunction();
		const context: BaseEditorContext = { apiUrlCreator, articleProps: articleProps(), view: "1" };

		const shown: (string | undefined)[] = [];
		const token = NavigationEvents.on("item-rename", (event) => {
			shown.push(event.shownTitle);
		});

		const patch = await updateTitle(context, router, "");

		NavigationEvents.off(token);

		expect(patch?.title).toBe("");
		expect(shown).toEqual(["a"]);
	});

	test("a failed request emits nothing", async () => {
		fetchMock.mockResolvedValue({ ok: false });
		const updateTitle = createUpdateTitleFunction();
		const context: BaseEditorContext = { apiUrlCreator, articleProps: articleProps(), view: "1" };

		const events: unknown[] = [];
		const token = NavigationEvents.on("item-rename", (event) => {
			events.push(event);
		});

		const patch = await updateTitle(context, router, "New title");

		NavigationEvents.off(token);

		expect(patch).toBeUndefined();
		expect(events).toHaveLength(0);
	});
});

const renameArticleProps = () =>
	({
		ref: { path: "docs/article.md", storageId: "storage" },
		pathname: "catalog/docs/article",
		fileName: "article.md",
		logicPath: "catalog/docs/article",
		title: "Старый заголовок",
	}) as ClientArticleProps;

const renameContext = (props: ClientArticleProps): BaseEditorContext =>
	({
		articleProps: props,
		apiUrlCreator: {
			updateItemProps: () => "/api/item/updateProps",
			getArticleBrotherFileNames: () => "/api/item/brothers",
		},
		view: null,
	}) as unknown as BaseEditorContext;

const collectRenames = () => {
	const events: { from: { path: string }; patch: ItemRenamePatch; moved: boolean }[] = [];
	const token = NavigationEvents.on("item-rename", ({ from, patch, moved }) => {
		events.push({ from, patch, moved });
	});
	return { events, stop: () => NavigationEvents.off(token) };
};

describe("createUpdateTitleFunction: moved flag", () => {
	beforeEach(() => fetchMock.mockReset());

	test("объявляет новый заголовок, когда правка H1 не переименовывает файл", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
		const props = renameArticleProps();
		const router = { pushPath: jest.fn() } as unknown as Router;
		const { events, stop } = collectRenames();

		const patch = await createUpdateTitleFunction()(renameContext(props), router, "Новый заголовок");
		stop();

		expect(events).toHaveLength(1);
		expect(patch).toEqual(events[0].patch);
		expect(events[0].from.path).toBe("docs/article.md");
		expect(events[0].moved).toBe(false);
		expect(events[0].patch).toEqual({
			ref: props.ref,
			pathname: "catalog/docs/article",
			fileName: "article.md",
			logicPath: "catalog/docs/article",
			title: "Новый заголовок",
		});
		// The file stayed in place: there is no new address to go to.
		expect(router.pushPath).not.toHaveBeenCalled();
	});

	test("молчит, когда сервер не принял правку", async () => {
		fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
		const router = { pushPath: jest.fn() } as unknown as Router;
		const { events, stop } = collectRenames();

		const patch = await createUpdateTitleFunction()(renameContext(renameArticleProps()), router, "Новый заголовок");
		stop();

		expect(patch).toBeUndefined();
		expect(events).toHaveLength(0);
	});

	test("переименование файла по-прежнему переносит страницу на новый адрес", async () => {
		fetchMock.mockResolvedValueOnce({ ok: true, json: async () => [] }).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				pathname: "catalog/docs/new-name",
				ref: { path: "docs/new-name.md", storageId: "storage" },
				fileName: "new-name.md",
				logicPath: "catalog/docs/new-name",
			}),
		});
		const router = { pushPath: jest.fn() } as unknown as Router;
		const { events, stop } = collectRenames();

		await createUpdateTitleFunction()(
			renameContext(renameArticleProps()),
			router,
			"Новый заголовок",
			"new-name.md",
		);
		stop();

		expect(events).toHaveLength(1);
		expect(events[0].patch.ref.path).toBe("docs/new-name.md");
		expect(events[0].moved).toBe(true);
		// keepSticky (!4595): the rename must not drop the sticky query parameters
		expect(router.pushPath).toHaveBeenCalledWith("catalog/docs/new-name", undefined, {
			replace: true,
			keepSticky: true,
		});
	});
});

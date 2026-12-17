import { useReaderCommentsCountStore } from "@ext/enterprise/feedback/logic/readerCommentsCount";
import { useReaderCommentsLink } from "@ext/enterprise/feedback/logic/useReaderCommentsLink";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReaderCommentsLinkProvider } from "./ReaderCommentsLinkProvider";

type Pending = { path: string; answer: (value: unknown) => void };
const mockPending: Pending[] = [];
let mockPath = "docs/a";
let mockWorkspace: unknown;
let mockCatalog: unknown;
let mockPlatform: unknown;
let mockPanelOpen = false;
const mockToggle = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async (url: { query: { articlePath: string } }) =>
		await new Promise((resolve) => {
			mockPending.push({
				path: url.query.articlePath,
				answer: (value) => resolve({ ok: true, status: 200, json: async () => value }),
			});
		}),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = () => {
		const articlePath = mockPath;
		const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
		return { getArticleComments: () => Url.fromBasePath("/comments", "", { articlePath }) };
	};
	return { useApiUrlCreator: creator, useGetApiUrlCreator: () => creator };
});
jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return { logicPath: mockPath };
		},
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => mockWorkspace },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: { data: unknown }) => unknown) => select({ data: mockCatalog }),
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@ui-kit/FloatingPanel", () => ({
	usePanelToggle: () => ({ isOpen: mockPanelOpen, toggle: mockToggle }),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

const Row = ({ id }: { id: string }) => {
	const link = useReaderCommentsLink();
	return (
		<button data-alert={String(Boolean(link?.countAlert))} data-testid={id} onClick={link?.onClick} type="button">
			{link ? `${link.title} · ${link.count}` : "none"}
		</button>
	);
};

const Panels = () => (
	<ReaderCommentsLinkProvider>
		<Row id="expanded" />
		<Row id="collapsed" />
	</ReaderCommentsLinkProvider>
);

const settle = () => act(async () => await new Promise((resolve) => setTimeout(resolve, 0)));
const answerFor = (path: string, value: unknown) =>
	act(async () => mockPending.filter((request) => request.path === path).forEach((request) => request.answer(value)));
const asked = (path: string) => mockPending.filter((request) => request.path === path).length;
const row = (id = "expanded") => screen.getByTestId(id);

beforeEach(() => {
	useReaderCommentsCountStore.setState({ counted: null });
	mockPending.length = 0;
	mockPath = "docs/a";
	mockWorkspace = { enterprise: { gesUrl: "https://ges", modules: { feedback: true } } };
	mockCatalog = {};
	mockPlatform = { isDocportal: false };
	mockPanelOpen = false;
	mockToggle.mockReset();
});

const comment = (id: string, deleted = false) => ({ id, deleted, createdAt: `2026-10-27T1${id}:00:00Z` });
const reply = (id: string) => ({ id, createdAt: `2026-10-27T1${id}:00:00Z` });
/** `count` discussions, the first with three replies: a discussion counts once, however many replies it has. */
const discussion = (count: number) => ({
	kind: "ready",
	threads: Array.from({ length: count }, (_, index) => ({
		comment: comment(String(index + 1)),
		replies: index ? [] : [reply("7"), reply("8"), reply("9")],
	})),
});

describe("ReaderCommentsLinkProvider", () => {
	test("gives every panel the row with the number of discussions, and the row opens the discussion", async () => {
		render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(5));

		for (const id of ["expanded", "collapsed"]) expect(row(id).textContent).toBe("Reader comments · 5");
		fireEvent.click(row("collapsed"));
		expect(mockToggle).toHaveBeenCalledTimes(1);
	});

	test("counts again once the discussion is closed, where comments may have been added or removed", async () => {
		const { rerender } = render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(5));

		mockPanelOpen = true;
		rerender(<Panels />);
		await settle();
		mockPanelOpen = false;
		rerender(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(2));

		expect(row().textContent).toBe("Reader comments · 2");
	});

	test("does not ask while the discussion is open: the panel asks for itself", async () => {
		const { rerender } = render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(5));

		mockPanelOpen = true;
		rerender(<Panels />);
		await settle();

		expect(asked("docs/a")).toBe(1);
		expect(row().textContent).toBe("Reader comments · 5");
	});

	test.each([[{ kind: "off" }], [{ kind: "guest" }]])("shows nothing when GES says %j", async (answer) => {
		render(<Panels />);
		await settle();
		await answerFor("docs/a", answer);

		expect(row().textContent).toBe("none");
	});

	test("shows the row without comments too: the panel says there are none", async () => {
		render(<Panels />);
		await settle();
		await answerFor("docs/a", { kind: "ready", threads: [] });

		expect(row().textContent).toBe("Reader comments · 0");
	});

	test("counts the discussions still to process, not their messages", async () => {
		render(<Panels />);
		await settle();
		await answerFor("docs/a", {
			kind: "ready",
			threads: [
				{ comment: comment("1"), replies: [reply("2"), reply("3")], processed: false },
				{ comment: comment("4"), replies: [reply("5")], processed: true },
			],
		});

		expect(row().textContent).toBe("Reader comments · 1");
	});

	test("counts in red the discussions to process, and all of them in grey once every one is processed", async () => {
		render(<Panels />);
		await settle();
		await answerFor("docs/a", {
			kind: "ready",
			threads: [
				{ comment: comment("1"), replies: [], processed: false },
				{ comment: comment("4"), replies: [], processed: true },
			],
		});
		expect(row().textContent).toBe("Reader comments · 1");
		expect(row().getAttribute("data-alert")).toBe("true");

		useReaderCommentsCountStore.setState({ counted: null });
		cleanup();
		render(<Panels />);
		await settle();
		await answerFor("docs/a", {
			kind: "ready",
			threads: [
				{ comment: comment("1"), replies: [], processed: true },
				{ comment: comment("4"), replies: [], processed: true },
			],
		});
		expect(row().textContent).toBe("Reader comments · 2");
		expect(row().getAttribute("data-alert")).toBe("false");
	});

	test("shows nothing before GES has answered", async () => {
		render(<Panels />);
		await settle();

		expect(row().textContent).toBe("none");
	});

	test.each([
		["the portal, where the discussion is under the article", () => (mockPlatform = { isDocportal: true })],
		["no GES", () => (mockWorkspace = { enterprise: { modules: { feedback: true } } })],
		["the module off", () => (mockWorkspace = { enterprise: { gesUrl: "https://ges", modules: {} } })],
		["a version page", () => (mockCatalog = { resolvedVersion: { name: "v1" } })],
		["the catalog turning the comments off", () => (mockCatalog = { portal: { comments: false } })],
	])("asks nobody and shows nothing on %s", async (_, arrange) => {
		arrange();

		render(<Panels />);
		await settle();

		expect(mockPending).toHaveLength(0);
		expect(row().textContent).toBe("none");
	});

	test("asks GES once for an article, however many panels show the row", async () => {
		render(<Panels />);
		await settle();

		expect(asked("docs/a")).toBe(1);
	});

	test("asks again for the next article and shows its number, not the one that answered last", async () => {
		const { rerender } = render(<Panels />);
		await settle();
		rerender(<Panels />);
		await settle();
		expect(asked("docs/a")).toBe(1);

		mockPath = "docs/b";
		rerender(<Panels />);
		await settle();
		expect(asked("docs/b")).toBe(1);

		await answerFor("docs/b", discussion(2));
		await answerFor("docs/a", discussion(7));

		expect(row().textContent).toBe("Reader comments · 2");
	});

	test("keeps the row on the next article while the discussion is open, so the panel can still be closed by it", async () => {
		const { rerender } = render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(5));
		mockPanelOpen = true;
		rerender(<Panels />);
		await settle();

		mockPath = "docs/b";
		rerender(<Panels />);
		await settle();
		await answerFor("docs/b", discussion(3));

		expect(asked("docs/b")).toBe(1);
		expect(row().textContent).toBe("Reader comments · 3");
	});

	test("shows nothing of the previous article while the next one has not answered", async () => {
		const { rerender } = render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(7));
		expect(row().textContent).toBe("Reader comments · 7");

		mockPath = "docs/b";
		rerender(<Panels />);
		await settle();

		expect(row().textContent).toBe("none");
	});

	test("shows the count the open discussion reads, so a comment deleted there leaves the row at once", async () => {
		const { rerender } = render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(5));
		mockPanelOpen = true;
		rerender(<Panels />);
		await settle();

		act(() => useReaderCommentsCountStore.getState().setCount("docs/a", 4, 4));

		expect(row().textContent).toBe("Reader comments · 4");
	});

	test("counts again when the reader comes back to the tab, where the portal may have added comments", async () => {
		render(<Panels />);
		await settle();
		await answerFor("docs/a", discussion(2));

		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});
		await settle();
		await answerFor("docs/a", discussion(3));

		expect(asked("docs/a")).toBe(2);
		expect(row().textContent).toBe("Reader comments · 3");
	});
});

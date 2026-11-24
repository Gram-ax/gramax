/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import { ArticleMarkdownRenderer } from "@components/Article/ArticleMarkdownRenderer";
import { parseBody } from "@core/Api/middleware/utils";
import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type { MarkdownArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";

jest.mock("@ext/git/core/Diff/logic/live/useLiveDiffBinding", () => ({
	useLiveDiffBinding: () => ({ session: null, on: false }),
}));

jest.mock("@ext/git/core/Diff/components/ArticleDiffViewWrapper", () => {
	const { createElement } = jest.requireActual<typeof import("react")>("react");
	return {
		__esModule: true,
		default: () => createElement("div", { "data-testid": "markdown-diff-editor" }),
	};
});

const mockFetch = jest.fn();
const mockSetArticleContent = jest.fn((path: string) => path);
/** What the user types reaches the renderer through the editor's onChange; the mock keeps the latest one. */
const mockEditor: { onChange?: (value: string) => void } = {};
const typeInEditor = (value: string) => mockEditor.onChange?.(value);
const CATALOG_NAME = "catalog";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { catalogName: "catalog", setArticleContent: (path: string) => mockSetArticleContent(path) };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ query: {}, pushQuery: jest.fn() }),
}));

jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) => selector({ data: { template: null } }),
}));

jest.mock("@components/Atoms/FileInput/FileInput", () => {
	const { createElement, useEffect, useMemo, useRef, useState } = jest.requireActual<typeof import("react")>("react");

	return {
		__esModule: true,
		default: ({
			value,
			onChange,
			onMount,
		}: {
			value: string;
			onChange?: (value: string) => void;
			onMount?: (editor: {
				getValue: () => string;
				setValue: (value: string) => void;
				updateOptions: () => void;
			}) => void;
		}) => {
			const valueRef = useRef(value);
			const onChangeRef = useRef(onChange);
			const onMountRef = useRef(onMount);
			onChangeRef.current = onChange;
			mockEditor.onChange = onChange;
			const [editorValue, setEditorValue] = useState(value);
			const editor = useMemo(
				() => ({
					getValue: () => valueRef.current,
					setValue: (nextValue: string) => {
						valueRef.current = nextValue;
						setEditorValue(nextValue);
						onChangeRef.current?.(nextValue);
					},
					updateOptions: () => undefined,
					saveViewState: () => null,
					getModel: () => ({ getValue: () => valueRef.current }),
				}),
				[],
			);

			useEffect(() => onMountRef.current?.(editor), [editor, onMountRef]);

			return createElement("div", { "data-testid": "markdown-editor" }, editorValue);
		},
	};
});

/** The posted text as a command reads it: the API parses every request body that is valid JSON. */
const writtenText = (call: unknown[]) => [call[0], parseBody(call[1])];

const createArticle = (path: string, content: string) =>
	({
		mode: "markdown",
		content,
		articleProps: { ref: { path } },
	}) as MarkdownArticlePageData;

describe("ArticleMarkdownRenderer", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockFetch.mockClear();
		mockSetArticleContent.mockClear();
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
	});

	test("switches the mounted editor to another article without saving the programmatic update", () => {
		const view = render(
			createElement(ArticleMarkdownRenderer, {
				data: createArticle("first.md", "first content"),
				isReadOnly: false,
			}),
		);
		expect(screen.getByTestId("markdown-editor").textContent).toBe("first content");

		view.rerender(
			createElement(ArticleMarkdownRenderer, {
				data: createArticle("second.md", "second content"),
				isReadOnly: false,
			}),
		);
		act(() => jest.advanceTimersByTime(500));

		expect(screen.getByTestId("markdown-editor").textContent).toBe("second content");
		expect(mockFetch).not.toHaveBeenCalled();
	});

	test("renders a non-live diff inside the markdown article", () => {
		render(
			createElement(ArticleMarkdownRenderer, {
				data: {
					...createArticle("conflict.md", "<<<<<<< mine\n=======\n>>>>>>> incoming"),
					diff: {
						sideBarData: {
							pathname: "/conflict",
							isResource: false,
							data: {
								title: "Conflict",
								isChanged: true,
								resources: [],
								isChecked: true,
								status: FileStatus.conflict,
								filePath: { path: "conflict.md" },
							},
						},
						scope: null,
						oldScope: "HEAD",
					},
				},
				isReadOnly: false,
			}),
		);

		expect(screen.getByTestId("markdown-diff-editor")).toBeTruthy();
	});

	test("leaving the article writes the text the debounce has not written yet", async () => {
		mockFetch.mockResolvedValue({ ok: true });
		const view = render(
			createElement(ArticleMarkdownRenderer, {
				data: createArticle("first.md", "first content"),
				isReadOnly: false,
			}),
		);

		act(() => typeInEditor("first content, edited just before leaving"));
		const calledBeforeLeaving = mockFetch.mock.calls.length;

		view.unmount();
		await act(async () => {
			await Promise.resolve();
		});

		expect(calledBeforeLeaving).toBe(0);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(writtenText(mockFetch.mock.calls[0])).toEqual(["first.md", "first content, edited just before leaving"]);
	});

	test("a read of the article waits until the markdown write lands", async () => {
		let land!: (response: { ok: boolean }) => void;
		mockFetch.mockReturnValue(new Promise((resolve) => (land = resolve)));
		render(
			createElement(ArticleMarkdownRenderer, {
				data: createArticle("first.md", "first content"),
				isReadOnly: false,
			}),
		);

		act(() => typeInEditor("first content, edited"));
		let settled = false;
		void awaitPendingArticleWrite(CATALOG_NAME, "first.md").then(() => {
			settled = true;
		});

		act(() => jest.advanceTimersByTime(500));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		const settledWhileWriting = settled;

		await act(async () => {
			land({ ok: true });
		});

		expect(settledWhileWriting).toBe(false);
		expect(settled).toBe(true);
	});

	test("the whole-file view writes only when saved, and a read of the article waits for that write", async () => {
		let land!: (response: { ok: boolean }) => void;
		mockFetch.mockReturnValue(new Promise((resolve) => (land = resolve)));
		render(
			createElement(ArticleMarkdownRenderer, {
				data: { ...createArticle("first.md", "---\ntitle: [\n---\n"), isWholeFile: true },
				isReadOnly: false,
			}),
		);

		act(() => typeInEditor("---\ntitle: Fixed\n---\n"));
		act(() => jest.advanceTimersByTime(500));
		const calledBeforeSaving = mockFetch.mock.calls.length;

		act(() => fireEvent.click(screen.getByRole("button", { name: "Save the file" })));
		let settled = false;
		void awaitPendingArticleWrite(CATALOG_NAME, "first.md").then(() => {
			settled = true;
		});
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		const settledWhileWriting = settled;

		await act(async () => {
			land({ ok: true });
		});

		expect(calledBeforeSaving).toBe(0);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(writtenText(mockFetch.mock.calls[0])).toEqual(["first.md", "---\ntitle: Fixed\n---\n"]);
		expect(settledWhileWriting).toBe(false);
		expect(settled).toBe(true);
	});

	test.each(["123", "true", "null", '"quoted"', "[1, 2]"])(
		"article text that is also valid JSON (%s) reaches the command unchanged",
		async (text) => {
			mockFetch.mockResolvedValue({ ok: true });
			render(
				createElement(ArticleMarkdownRenderer, {
					data: createArticle("first.md", "first content"),
					isReadOnly: false,
				}),
			);

			act(() => typeInEditor(text));
			act(() => jest.advanceTimersByTime(500));
			await act(async () => {
				await Promise.resolve();
			});

			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(writtenText(mockFetch.mock.calls[0])).toEqual(["first.md", text]);
		},
	);
});

/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import { ArticleMarkdownRenderer } from "@components/Article/ArticleMarkdownRenderer";
import { parseBody } from "@core/Api/middleware/utils";
import { ArticleSaveMode } from "@core/FileStructue/Article/ArticleSaveMode";
import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type { MarkdownArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { act, render, screen } from "@testing-library/react";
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
const mockClearDecorations = jest.fn();
const mockRevealErrorLine = jest.fn();
const mockSetPosition = jest.fn();
const mockPushQuery = jest.fn();
const mockToast = jest.fn();
const mockCreateDecorations = jest.fn((_decorations: unknown) => ({ clear: mockClearDecorations }));
const mockSetArticleContent = jest.fn((path: string, _mode?: ArticleSaveMode) => path);
/** What the user types reaches the renderer through the editor's onChange; the mock keeps the latest one. */
const mockEditor: { onChange?: (value: string) => void } = {};
const typeInEditor = (value: string) => mockEditor.onChange?.(value);
const CATALOG_NAME = "catalog";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		catalogName: "catalog",
		setArticleContent: (path: string, mode?: ArticleSaveMode) => mockSetArticleContent(path, mode),
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ query: {}, pushQuery: mockPushQuery }),
}));

jest.mock("@ui-kit/Toast", () => ({ toast: (...args: unknown[]) => mockToast(...args) }));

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
					getModel: () => ({
						getValue: () => valueRef.current,
						getLineCount: () => valueRef.current.split("\n").length,
						getLineMaxColumn: (line: number) => valueRef.current.split("\n")[line - 1].length + 1,
					}),
					createDecorationsCollection: (decorations: unknown) => mockCreateDecorations(decorations),
					setPosition: (position: unknown) => mockSetPosition(position),
					revealLineInCenter: (line: number) => mockRevealErrorLine(line),
					getTopForLineNumber: () => 0,
					getScrollTop: () => 0,
					focus: () => undefined,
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
		mockCreateDecorations.mockClear();
		mockClearDecorations.mockClear();
		mockRevealErrorLine.mockClear();
		mockSetPosition.mockClear();
		mockPushQuery.mockClear();
		mockToast.mockClear();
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

	test("whole-file edits autosave and stay whole-file edits after the page refreshes", async () => {
		let land!: (response: { ok: boolean }) => void;
		mockFetch.mockReturnValueOnce(new Promise((resolve) => (land = resolve))).mockResolvedValue({ ok: true });
		const view = render(
			createElement(ArticleMarkdownRenderer, {
				data: { ...createArticle("first.md", "---\ntitle: [\n---\n"), isWholeFile: true },
				isReadOnly: false,
			}),
		);

		expect(screen.queryByRole("button", { name: "Save the file" })).toBeNull();
		act(() => typeInEditor("---\ntitle: Fixed\n---\n"));
		expect(mockFetch).not.toHaveBeenCalled();

		let settled = false;
		void awaitPendingArticleWrite(CATALOG_NAME, "first.md").then(() => {
			settled = true;
		});
		await act(async () => jest.advanceTimersByTime(500));
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(settled).toBe(false);

		view.rerender(
			createElement(ArticleMarkdownRenderer, {
				data: createArticle("first.md", ""),
				isReadOnly: false,
			}),
		);
		act(() => typeInEditor("---\ntitle: Fixed\norder: 3\n---\nNew body"));

		await act(async () => {
			land({ ok: true });
		});
		expect(mockPushQuery).not.toHaveBeenCalled();
		expect(mockToast).not.toHaveBeenCalled();
		expect(writtenText(mockFetch.mock.calls[0])).toEqual(["first.md", "---\ntitle: Fixed\n---\n"]);

		await act(async () => jest.advanceTimersByTime(500));
		expect(mockSetArticleContent.mock.calls).toEqual([
			["first.md", ArticleSaveMode.StrictFile],
			["first.md", ArticleSaveMode.StrictFile],
		]);
		expect(writtenText(mockFetch.mock.calls[1])).toEqual([
			"first.md",
			"---\ntitle: Fixed\norder: 3\n---\nNew body",
		]);
		expect(mockPushQuery).toHaveBeenCalledTimes(1);
		expect(mockPushQuery).toHaveBeenCalledWith({ mode: undefined, line: undefined });
		expect(mockToast).toHaveBeenCalledTimes(1);
		expect(settled).toBe(true);
	});

	test("highlights the current frontmatter error and clears it as the user edits", async () => {
		mockFetch
			.mockResolvedValueOnce({
				ok: false,
				error: {
					props: {
						errorCode: "frontmatter-unreadable",
						reason: "Invalid",
						position: { line: 3, trustworthy: true },
					},
				},
			})
			.mockResolvedValue({ ok: true });
		render(
			createElement(ArticleMarkdownRenderer, {
				data: {
					...createArticle("first.md", "---\ntitle: bad: title\norder: 2\n---\n"),
					isWholeFile: true,
					frontmatterErrorLine: 2,
				},
				isReadOnly: false,
			}),
		);
		expect(mockCreateDecorations).toHaveBeenLastCalledWith([
			expect.objectContaining({ range: expect.objectContaining({ startLineNumber: 2 }) }),
		]);
		expect(mockSetPosition).toHaveBeenCalledWith({ lineNumber: 2, column: "title: bad: title".length + 1 });

		act(() => typeInEditor("---\ntitle: Fixed\norder: bad: order\n---\n"));
		expect(mockClearDecorations).toHaveBeenCalledTimes(1);
		await act(async () => jest.advanceTimersByTime(500));
		expect(mockCreateDecorations).toHaveBeenLastCalledWith([
			expect.objectContaining({ range: expect.objectContaining({ startLineNumber: 3 }) }),
		]);
		expect(mockRevealErrorLine.mock.calls).toEqual([[2]]);
		expect(mockPushQuery).not.toHaveBeenCalled();

		act(() => typeInEditor("---\ntitle: Fixed\norder: 2\n---\n"));
		await act(async () => jest.advanceTimersByTime(500));
		expect(mockClearDecorations).toHaveBeenCalledTimes(2);
		expect(mockPushQuery).toHaveBeenCalledTimes(1);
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

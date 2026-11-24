/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
import { act, render } from "@testing-library/react";

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({
		path: "/cat/a",
		query: { mode: "markdown" },
		pushQuery: jest.fn(),
		setPreventNextPushRefresh: jest.fn(),
	}),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { setArticleContent: jest.fn(() => "set-content"), getArticleDiffUrl: jest.fn() };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultView: jest.fn() },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "cat" } }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) => selector({ data: { template: undefined } }),
}));
jest.mock("@core-ui/stores/DiffStore/DiffStore.provider", () => {
	const state = { diff: undefined as unknown, setDiff: jest.fn() };
	const useDiffStore = (selector: (s: typeof state) => unknown) => selector(state);
	return { useDiffStore, __state: state };
});
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ext/errorHandlers/logic/DefaultError", () => ({
	__esModule: true,
	default: class DefaultError extends Error {},
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { addListener: jest.fn(), removeListener: jest.fn() },
}));
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => ({
	__esModule: true,
	default: { events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@components/Atoms/FileInput/FileInput", () => ({
	__esModule: true,
	default: jest.fn(() => null),
}));
jest.mock("@components/Atoms/FileInput/DiffFileInput/DiffFileInput", () => ({
	__esModule: true,
	default: jest.fn(() => null),
}));

import { ArticleMarkdownRenderer, markdownModelPath } from "@components/Article/ArticleMarkdownRenderer";
import DiffFileInput from "@components/Atoms/FileInput/DiffFileInput/DiffFileInput";
import FileInput from "@components/Atoms/FileInput/FileInput";
import * as diffStore from "@core-ui/stores/DiffStore/DiffStore.provider";
import { resetLiveDiffForTests, useLiveDiffStore } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { createElement } from "react";

const fileInput = FileInput as unknown as jest.Mock;
const diffFileInput = DiffFileInput as unknown as jest.Mock;
const diffState = (diffStore as unknown as { __state: { diff: unknown; setDiff: jest.Mock } }).__state;

const data = { content: "# Рабочая копия", articleProps: { ref: { path: "cat/a.md" } } };
const session = (extra: Record<string, unknown> = {}) => ({
	id: 1,
	key: "cat|cat/a.md||HEAD",
	catalogName: "cat",
	articlePath: "cat/a.md",
	oldScope: "HEAD",
	view: "markdown",
	path: "/cat/a",
	status: "on",
	data: {
		sideBarData: {
			pathname: "/cat/a",
			isResource: false,
			data: { status: FileStatus.modified, filePath: { path: "a.md" } },
		},
		scope: null,
		oldScope: "HEAD",
	},
	baseline: { editTree: null, content: "# Старая версия" },
	...extra,
});

const lastProps = (mock: jest.Mock) => mock.mock.calls[mock.mock.calls.length - 1][0];

beforeEach(() => {
	resetLiveDiffForTests();
	window.history.pushState({}, "", "/cat/a");
	diffState.diff = undefined;
	diffState.setDiff.mockClear();
	fileInput.mockClear();
	diffFileInput.mockClear();
});

describe("ArticleMarkdownRenderer with a live session", () => {
	it("shows the plain editor on the stable model, and the embedded comparison on the same model once the session is on", () => {
		render(createElement(ArticleMarkdownRenderer, { data: data as never, isReadOnly: false }));
		expect(fileInput).toHaveBeenCalled();
		expect(lastProps(fileInput)).toEqual(
			expect.objectContaining({
				path: markdownModelPath("cat/a.md"),
				keepCurrentModel: true,
				value: "# Рабочая копия",
			}),
		);
		expect(diffFileInput).not.toHaveBeenCalled();

		act(() => useLiveDiffStore.setState({ session: session() as never }));
		expect(diffFileInput).toHaveBeenCalled();
		expect(lastProps(diffFileInput)).toEqual(
			expect.objectContaining({
				original: "# Старая версия",
				modifiedModelPath: markdownModelPath("cat/a.md"),
				options: expect.objectContaining({ readOnly: false }),
			}),
		);
		expect(diffState.setDiff).toHaveBeenLastCalledWith(session().data);

		fileInput.mockClear();
		act(() => useLiveDiffStore.setState({ session: null }));
		expect(fileInput).toHaveBeenCalled();
		expect(diffState.setDiff).toHaveBeenLastCalledWith(undefined);
	});

	it("shows a revision on its own read-only model and never touches the working one", () => {
		render(createElement(ArticleMarkdownRenderer, { data: data as never, isReadOnly: false }));
		act(() =>
			useLiveDiffStore.setState({
				session: session({ scope: "commit-x", revision: { content: "# Ревизия", editTree: null } }) as never,
			}),
		);
		const props = lastProps(diffFileInput);
		expect(props.modified).toBe("# Ревизия");
		expect(props.modifiedModelPath).not.toBe(markdownModelPath("cat/a.md"));
		expect(props.options.readOnly).toBe(true);
		expect(props.onChange).toBeUndefined();
	});

	it("shows the first commit as a plain read-only editor without a comparison", () => {
		render(createElement(ArticleMarkdownRenderer, { data: data as never, isReadOnly: false }));
		fileInput.mockClear();
		act(() =>
			useLiveDiffStore.setState({
				session: session({
					scope: "commit-x",
					baseline: null,
					revision: { content: "# Ревизия", editTree: null },
				}) as never,
			}),
		);
		expect(diffFileInput).not.toHaveBeenCalled();
		expect(lastProps(fileInput)).toEqual(
			expect.objectContaining({ value: "# Ревизия", options: expect.objectContaining({ readOnly: true }) }),
		);
		expect(lastProps(fileInput).path).not.toBe(markdownModelPath("cat/a.md"));
	});
});

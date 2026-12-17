import type { UpdateItemPropsResult } from "@app/commands/item/updateProps";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { getRenameInFlight } from "@core-ui/utils/renameInFlight";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { renderHook, waitFor } from "@testing-library/react";
import { usePropsEditorSubmit } from "./usePropsEditorSubmit";

const mockFetch = jest.fn();
const mockPushPath = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useGetApiUrlCreator: () => () => ({ updateItemProps: () => "/api/item/updateProps" }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (select: (state: unknown) => unknown) => select({ data: { logicPath: "notes/old" } }),
}));
jest.mock("@core-ui/stores/EditorStore", () => ({ getEditorStore: () => ({}) }));
jest.mock("@ext/quiz/hooks/useApplyQuizSettings", () => ({ useApplyQuizSettings: () => jest.fn() }));

test("tracks a properties-dialog rename until the new address is applied", async () => {
	const from = { path: "notes/old.md", storageId: "workspace" };
	const to = { ...from, path: "notes/new.md" };
	const item = { ref: from, fileName: "old", title: "Old", logicPath: "notes/old" } as ClientArticleProps;
	const updated: UpdateItemPropsResult = {
		ref: to,
		pathname: "/notes/new",
		fileName: "new",
		logicPath: "notes/new",
		shownTitle: "New",
	};
	const navigation = Promise.withResolvers<void>();
	const onSaved = jest.fn();
	mockFetch.mockResolvedValue({ ok: true, json: async () => updated });
	mockPushPath.mockReturnValue(navigation.promise);
	const { result } = renderHook(() =>
		usePropsEditorSubmit({
			item,
			itemLink: { ref: from, title: item.title } as ItemLink,
			isCategory: false,
			isCurrentItem: true,
			onSaved,
		}),
	);

	const saving = result.current({ title: "New", fileName: "new", description: "", expanded: true });
	const rename = getRenameInFlight(from);
	await waitFor(() => expect(mockPushPath).toHaveBeenCalledWith(updated.pathname, undefined, { keepSticky: true }));
	expect(onSaved).not.toHaveBeenCalled();
	expect(getRenameInFlight(from)).toBe(rename);
	navigation.resolve();

	await saving;
	await expect(rename).resolves.toEqual({ from: from.path, to: to.path });
	expect(onSaved).toHaveBeenCalledTimes(1);
	expect(getRenameInFlight(from)).toBeUndefined();
});

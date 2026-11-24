import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import type { PublishGroupPickerConfig, PublishNewCatalogUrls } from "@ext/enterpriseCommon/hooks/usePublishNewCatalog";
import type GitLabSourceData from "@ext/git/core/model/GitLabSourceData.schema";
import { fireEvent, render, screen } from "@testing-library/react";
import { GesConnectStorage } from "./GesConnectStorage";

const mockPublish = jest.fn();
const mockUsePublish = jest.fn((_urls: PublishNewCatalogUrls, _picker: PublishGroupPickerConfig) => ({
	publish: mockPublish,
	isPublishing: false,
}));
jest.mock("@ext/enterpriseCommon/hooks/usePublishNewCatalog", () => ({
	usePublishNewCatalog: (...args: Parameters<typeof mockUsePublish>) => mockUsePublish(...args),
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: jest.fn() }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({ useApiUrlCreator: jest.fn() }));
jest.mock("@ext/git/actions/Source/logic/useValidateSource", () => ({ useValidateSource: jest.fn() }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	value: { conf: { enterprise: { gesUrl: "https://ges.test" } } },
}));

const source = { domain: "ges.test", sourceType: "GitLab" } as GitLabSourceData;
const tree = (sources: GitLabSourceData[]) => (
	<SourceDataService.Provider value={sources}>
		<GesConnectStorage
			trigger={({ isLoading, ...props }) => (
				<button {...props} aria-busy={isLoading} type="button">
					Publish
				</button>
			)}
		/>
	</SourceDataService.Provider>
);

describe("GesConnectStorage", () => {
	afterEach(() => jest.clearAllMocks());

	it("waits for accounts and passes the loaded source to the publication form", () => {
		const view = render(tree([]));
		const button = screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		fireEvent.click(button);
		expect(mockPublish).not.toHaveBeenCalled();

		view.rerender(tree([source]));
		expect(mockUsePublish.mock.calls.at(-1)[1].source).toBe(source);
		expect(button.disabled).toBe(false);
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(1);
	});

	it("updates the source when the account changes and disables publication when it disappears", () => {
		const view = render(tree([source]));
		const replacement = { ...source, token: "new-token" };
		view.rerender(tree([replacement]));
		expect(mockUsePublish.mock.calls.at(-1)[1].source).toBe(replacement);
		view.rerender(tree([]));
		expect((screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(true);
	});

	it("blocks clicks and shows loading while publication is in progress", () => {
		mockUsePublish.mockReturnValueOnce({ publish: mockPublish, isPublishing: true });
		const view = render(tree([source]));
		const button = screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		expect(button.getAttribute("aria-busy")).toBe("true");
		fireEvent.click(button);
		expect(mockPublish).not.toHaveBeenCalled();
		view.rerender(tree([source]));
		expect(button.disabled).toBe(false);
		expect(button.getAttribute("aria-busy")).toBe("false");
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(1);
	});
});

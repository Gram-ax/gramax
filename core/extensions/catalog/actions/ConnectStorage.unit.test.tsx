import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { fireEvent, render, screen } from "@testing-library/react";
import ConnectStorage from "./ConnectStorage";

const mockPublish = jest.fn();
let mockPublishing = false;
let mockHasRemoteStorage = false;
jest.mock("@ext/enterpriseCommon/hooks/usePublishNewCatalog", () => ({
	usePublishNewCatalog: () => ({ publish: mockPublish, isPublishing: mockPublishing }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	value: { conf: { enterpriseCloud: { url: "https://cloud.test", enabled: true }, enterprise: { gesUrl: "" } } },
}));
jest.mock("@ext/storage/logic/utils/useHasRemoteStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => mockHasRemoteStorage,
}));
jest.mock("@ext/enterprise/components/Catalog/GesConnectStorage", () => ({ GesConnectStorage: () => null }));
jest.mock("../../storage/components/InitSource", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: ({ trigger }) => <div data-testid="init-source">{trigger}</div>,
}));
jest.mock("../../storage/components/InitStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: ({ trigger }) => <div data-testid="init-storage">{trigger}</div>,
}));

const tree = () => (
	<ConnectStorage
		trigger={({ isLoading, ...props }) => (
			<button {...props} aria-busy={isLoading} type="button">
				Connect
			</button>
		)}
	/>
);

describe("ConnectStorage trigger", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockPublishing = false;
		mockHasRemoteStorage = false;
		PageDataContextService.value.conf.enterpriseCloud.enabled = true;
	});

	it("publishes in Cloud, blocks repeated clicks while busy, and re-enables the button", () => {
		const view = render(tree());
		const button = screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement;
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(1);
		mockPublishing = true;
		view.rerender(tree());
		expect(button.disabled).toBe(true);
		expect(button.getAttribute("aria-busy")).toBe("true");
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(1);
		mockPublishing = false;
		view.rerender(tree());
		expect(button.disabled).toBe(false);
		expect(button.getAttribute("aria-busy")).toBe("false");
		fireEvent.click(button);
		expect(mockPublish).toHaveBeenCalledTimes(2);
	});

	it.each([false, true])("keeps the ordinary connection trigger enabled (remote storage: %s)", (remote) => {
		PageDataContextService.value.conf.enterpriseCloud.enabled = false;
		mockHasRemoteStorage = remote;
		render(tree());
		const wrapper = screen.getByTestId(remote ? "init-source" : "init-storage");
		const button = screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement;
		expect(wrapper.contains(button)).toBe(true);
		expect(button.disabled).toBe(false);
		expect(button.getAttribute("aria-busy")).toBe("false");
		fireEvent.click(button);
		expect(mockPublish).not.toHaveBeenCalled();
	});
});

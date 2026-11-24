import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type Url from "@core-ui/ApiServices/Types/Url";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { openFilePreview } from "@ext/markdown/elements/file/edit/logic/openFilePreview";
import Link from "@ext/markdown/elements/link/render/components/Link";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@ext/markdown/elements/file/edit/logic/openFilePreview", () => ({ openFilePreview: jest.fn() }));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const fetchMock = jest.mocked(FetchService.fetch);

/** A file link inside a workspace fragment, shown by an article of another catalog. */
const clickFileInWorkspaceFragment = () => {
	render(
		<ApiUrlCreatorStoreProvider value={new ApiUrlCreator("", "docs", "docs/host.md")}>
			<ResourceService.Provider
				articleCatalog="workspace-tools"
				articleScope="workspace"
				id="ws-note"
				provider="fragment"
			>
				<Link isFile resourcePath="./doc.pdf">
					the file
				</Link>
			</ResourceService.Provider>
		</ApiUrlCreatorStoreProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: "the file" }));
};

const requested = (): URLSearchParams => {
	const url = fetchMock.mock.calls[0][0] as Url;
	return new URL(url.toString(), "http://test").searchParams;
};

describe("A file link in a workspace fragment", () => {
	afterEach(() => jest.clearAllMocks());

	test("asks for the file in the fragment's catalog and scope, naming the article that shows it", async () => {
		const buffer = Buffer.from("pdf bytes");
		fetchMock.mockResolvedValue({ ok: true, buffer: async () => buffer } as Awaited<ReturnType<typeof fetchMock>>);

		clickFileInWorkspaceFragment();

		await waitFor(() => expect(openFilePreview).toHaveBeenCalled());
		expect(Object.fromEntries(requested())).toMatchObject({
			src: "./doc.pdf",
			catalogName: "workspace-tools",
			articlePath: "ws-note",
			providerType: "fragment",
			scope: "workspace",
			hostCatalogName: "docs",
			hostArticlePath: "docs/host.md",
		});
		expect(jest.mocked(openFilePreview).mock.calls[0][0]).toEqual(buffer);
	});

	test("says the file is not found when the server has none", async () => {
		fetchMock.mockResolvedValue({ ok: false } as Awaited<ReturnType<typeof fetchMock>>);

		clickFileInWorkspaceFragment();

		await waitFor(() => expect(toast).toHaveBeenCalledWith("file-not-found", expect.anything()));
		expect(openFilePreview).not.toHaveBeenCalled();
	});
});

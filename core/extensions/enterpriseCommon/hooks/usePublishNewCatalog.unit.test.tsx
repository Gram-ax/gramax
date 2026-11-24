import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import Url from "@core-ui/ApiServices/Types/Url";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { CatalogRepositoryNameResponse } from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
	type PublishGroupPickerConfig,
	type PublishNewCatalogUrls,
	usePublishNewCatalog,
} from "./usePublishNewCatalog";

const mockFetch = jest.fn();
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	fetch: (...args: unknown[]) => mockFetch(...args),
}));

const mockAddModal = jest.fn((..._args: unknown[]) => "modal-id");
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	addModal: (...args: unknown[]) => mockAddModal(...args),
	removeModal: jest.fn(),
}));

jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	notify: (error: unknown) => {
		throw error;
	},
}));

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));

const urls: PublishNewCatalogUrls = {
	repositoryName: (_, oldCatalogName, catalogTitle) =>
		Url.from({ pathname: "repository-name", query: { oldCatalogName, catalogTitle } }),
	prepare: (_, oldCatalogName, title, repositoryName, group) =>
		Url.from({ pathname: "prepare", query: { oldCatalogName, title, repositoryName, group } }),
	init: (_, repositoryName) => Url.from({ pathname: "init", query: { repositoryName } }),
};

const gesGroupPicker: PublishGroupPickerConfig = {
	source: {} as GitSourceData,
	checkRepositoryName: (_, oldCatalogName, group, repositoryName) =>
		Url.from({ pathname: "check-repository-name", query: { oldCatalogName, group, repositoryName } }),
};

const serverAnswers = (repositoryName: CatalogRepositoryNameResponse) => {
	const answers: Record<string, unknown> = {
		"repository-name": repositoryName,
		prepare: { success: true, catalogProps: { repositoryName: "moya-baza" }, data: { name: "moya-baza" } },
		init: { success: true, catalogProps: { link: { pathname: "/moya-baza" } } },
	};
	mockFetch.mockImplementation(async (url: Url) => ({ ok: true, json: async () => answers[url.pathname] }));
};

const requests = (pathname: string) =>
	mockFetch.mock.calls
		.map(([url]) => url as Url)
		.filter((url) => url.pathname === pathname)
		.map((url) => url.query);

const publish = async (title: string, groupPicker?: PublishGroupPickerConfig) => {
	const catalog = { name: "untitled-3", repositoryName: "untitled-3", title } as ClientCatalogProps;
	const { result } = renderHook(() => usePublishNewCatalog(urls, groupPicker), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<CatalogStoreProvider data={catalog}>{children}</CatalogStoreProvider>
		),
	});
	await act(() => result.current.publish());
};

describe("usePublishNewCatalog", () => {
	afterEach(() => {
		mockFetch.mockReset();
		mockAddModal.mockClear();
	});

	it("asks for a group with the code made from the title when the workspace has no default group", async () => {
		serverAnswers({ group: null });

		await publish("Моя База", gesGroupPicker);

		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({
				initialCatalogTitle: "Моя База",
				initialRepositoryName: "moya-baza",
				askGroup: true,
			}),
		);
		expect(requests("prepare")).toEqual([]);
	});

	it("offers the catalog's own name as the code of an untitled catalog in a workspace without a default group", async () => {
		serverAnswers({ group: null });

		await publish("", gesGroupPicker);

		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({ initialCatalogTitle: "", initialRepositoryName: "untitled-3", askGroup: true }),
		);
	});

	it("publishes into the default group under the server's name without a dialog", async () => {
		serverAnswers({ group: "gramax-test", repositoryName: "moya-baza", isRepositoryNameAlreadyExists: false });

		await publish("Моя База", gesGroupPicker);

		expect(mockAddModal).not.toHaveBeenCalled();
		expect(requests("prepare")).toEqual([
			{ oldCatalogName: "untitled-3", title: "Моя База", repositoryName: "moya-baza", group: undefined },
		]);
	});

	it("offers the catalog's own name when the cloud already has the title's name", async () => {
		serverAnswers({ repositoryName: "moya-baza", isRepositoryNameAlreadyExists: true });

		await publish("Моя База");

		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({
				initialCatalogTitle: "Моя База",
				initialRepositoryName: "untitled-3",
				askGroup: false,
			}),
		);
		expect(requests("prepare")).toEqual([]);
	});

	it.each(["📚", "数据库"])("opens the name form when %s produces an empty repository name", async (title) => {
		serverAnswers({ group: "docs/team", repositoryName: "", isRepositoryNameAlreadyExists: false });
		await publish(title, gesGroupPicker);
		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({
				initialCatalogTitle: title,
				initialRepositoryName: "untitled-3",
				askGroup: false,
			}),
		);
		expect(requests("prepare")).toEqual([]);
	});
});

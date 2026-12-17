import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import Url from "@core-ui/ApiServices/Types/Url";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import {
	CatalogStoreProvider,
	useCatalogPropsStoreApi,
} from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type {
	CatalogRepositoryNameResponse,
	PrepareNewCatalogResult,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { type PublishNewCatalogUrls, usePublishNewCatalog } from "./usePublishNewCatalog";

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

const mockPushPath = jest.fn();
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));

const urls: PublishNewCatalogUrls = {
	repositoryName: (_, oldCatalogName, catalogTitle) =>
		Url.from({ pathname: "repository-name", query: { oldCatalogName, catalogTitle } }),
	checkRepositoryName: (_, oldCatalogName, repositoryName, group) =>
		Url.from({ pathname: "check-repository-name", query: { oldCatalogName, repositoryName, group } }),
	prepare: (_, oldCatalogName, title, repositoryName, group) =>
		Url.from({ pathname: "prepare", query: { oldCatalogName, title, repositoryName, group } }),
	init: (_, repositoryName) => Url.from({ pathname: "init", query: { repositoryName } }),
};

const gesGroupSource = {} as GitSourceData;

const serverAnswers = (
	repositoryName: CatalogRepositoryNameResponse,
	prepareFailure?: Extract<PrepareNewCatalogResult, { success: false }>,
	titleAvailable = true,
	initNameTaken = false,
) => {
	mockFetch.mockImplementation(async (url: Url, body?: string) => ({
		ok: true,
		json: async () => {
			switch (url.pathname) {
				case "prepare": {
					const { repositoryName, group, title } = url.query;
					return (
						prepareFailure ?? {
							success: true,
							data: { name: repositoryName, group: group ?? "docs/team", title },
						}
					);
				}
				case "init": {
					if (initNameTaken) return { success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" };
					const { name, title } = JSON.parse(body);
					return {
						success: true,
						catalogProps: { name, repositoryName: name, title, link: { pathname: `/${name}` } },
					};
				}
				case "repository-name":
				case "check-repository-name":
					return repositoryName;
				default:
					if (url.pathname.endsWith("/catalog/checkTitleAvailability")) return { available: titleAvailable };
			}
		},
	}));
};

const requests = (pathname: string) =>
	mockFetch.mock.calls
		.map(([url]) => url as Url)
		.filter((url) => url.pathname === pathname)
		.map((url) => url.query);

const renderPublication = (
	title: string,
	groupSource?: GitSourceData,
	{ name = "untitled-3" }: Partial<ClientCatalogProps> = {},
) => {
	const catalog = { name, repositoryName: name, title } as ClientCatalogProps;
	const { result } = renderHook(
		() => ({ ...usePublishNewCatalog(urls, groupSource), catalogStore: useCatalogPropsStoreApi() }),
		{
			wrapper: ({ children }: { children: ReactNode }) => (
				<ApiUrlCreatorStoreProvider value={new ApiUrlCreator("")}>
					<CatalogStoreProvider data={catalog}>{children}</CatalogStoreProvider>
				</ApiUrlCreatorStoreProvider>
			),
		},
	);
	return { publish: () => act(() => result.current.publish()), catalogStore: result.current.catalogStore };
};

const publish = (...args: Parameters<typeof renderPublication>) => renderPublication(...args).publish();

describe("usePublishNewCatalog", () => {
	afterEach(() => {
		mockFetch.mockReset();
		mockAddModal.mockClear();
		mockPushPath.mockClear();
	});

	it("shows the initial title conflict when the publication needs a group", async () => {
		serverAnswers({ group: null }, undefined, false);

		await publish("Guide", gesGroupSource);

		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({ initialCatalogTitleAvailable: false, askGroup: true }),
		);
	});

	it("asks for a group with the code made from the title when the workspace has no default group", async () => {
		serverAnswers({ group: null });

		await publish("Моя База", gesGroupSource);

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

		await publish("", gesGroupSource);

		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({ initialCatalogTitle: "", initialRepositoryName: "untitled-3", askGroup: true }),
		);
	});

	it.each(["untitled", "untitled-3"])("publishes %s under the server's name without a dialog", async (name) => {
		serverAnswers({ group: "gramax-test", repositoryName: "moya-baza", isRepositoryNameAlreadyExists: false });

		await publish("Моя База", gesGroupSource, { name });

		expect(mockAddModal).not.toHaveBeenCalled();
		expect(requests("check-repository-name")).toEqual([]);
		expect(requests("prepare")).toEqual([
			{ oldCatalogName: name, title: "Моя База", repositoryName: "moya-baza", group: undefined },
		]);
	});

	it("starts with the configured repository name when the workspace has no default group", async () => {
		serverAnswers({ group: null });
		await publish("Моя База", gesGroupSource, { name: "team-docs" });

		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({
				initialRepositoryName: "team-docs",
				hasConfiguredRepositoryName: true,
				askGroup: true,
			}),
		);
		expect(requests("repository-name")).toEqual([]);
		expect(requests("prepare")).toEqual([]);
	});

	it("checks and publishes the configured repository name into the default group", async () => {
		const name = "team-docs";
		serverAnswers({ group: "docs/team", repositoryName: name, isRepositoryNameAlreadyExists: false });
		await publish("Моя База", gesGroupSource, { name });

		expect(mockAddModal).not.toHaveBeenCalled();
		expect(requests("repository-name")).toEqual([]);
		expect(requests("check-repository-name")).toEqual([
			{ oldCatalogName: name, repositoryName: name, group: undefined },
		]);
		expect(requests("prepare")).toEqual([
			{ oldCatalogName: name, title: "Моя База", repositoryName: name, group: undefined },
		]);
	});

	it.each([true, false])(
		"keeps the configured name in the dialog after a name conflict (known early: %s)",
		async (taken) => {
			serverAnswers(
				{ repositoryName: "team-docs", isRepositoryNameAlreadyExists: taken },
				{ success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" },
			);
			await publish("Моя База", undefined, { name: "team-docs" });

			expect(mockAddModal).toHaveBeenCalledWith(
				ModalToOpen.PublishNewCatalogModal,
				expect.objectContaining({
					initialRepositoryName: "team-docs",
					hasConfiguredRepositoryName: true,
					initialRepositoryNameTaken: true,
					askGroup: false,
				}),
			);
			expect(requests("prepare")).toHaveLength(taken ? 0 : 1);
			expect(requests("init")).toEqual([]);
		},
	);

	it("opens the name dialog when the repository is taken during initialization", async () => {
		serverAnswers({ repositoryName: "team-docs", isRepositoryNameAlreadyExists: false }, undefined, true, true);
		await publish("Моя База", undefined, { name: "team-docs" });

		expect(requests("init")).toHaveLength(1);
		expect(mockAddModal).toHaveBeenCalledWith(
			ModalToOpen.PublishNewCatalogModal,
			expect.objectContaining({ initialRepositoryName: "team-docs", initialRepositoryNameTaken: true }),
		);
	});

	it("keeps the original catalog on an init conflict and regenerates the name on the next attempt", async () => {
		const publication = renderPublication("Моя База");
		const update = jest.spyOn(publication.catalogStore.getState(), "update");
		serverAnswers({ repositoryName: "moya-baza", isRepositoryNameAlreadyExists: false }, undefined, true, true);

		await publication.publish();
		expect(requests("init")).toEqual([{ repositoryName: "untitled-3" }]);
		expect(update).not.toHaveBeenCalled();
		expect(mockPushPath).not.toHaveBeenCalled();
		expect(publication.catalogStore.getState().data.name).toBe("untitled-3");

		const modal = mockAddModal.mock.calls[0][1] as { onClose: () => void };
		modal.onClose();
		serverAnswers({ repositoryName: "moya-baza-2", isRepositoryNameAlreadyExists: false });

		await publication.publish();
		expect(requests("repository-name")).toEqual([
			{ oldCatalogName: "untitled-3", catalogTitle: "Моя База" },
			{ oldCatalogName: "untitled-3", catalogTitle: "Моя База" },
		]);
		expect(requests("check-repository-name")).toEqual([]);
		expect(requests("init")).toEqual([{ repositoryName: "untitled-3" }, { repositoryName: "untitled-3" }]);
		expect(update).toHaveBeenCalledTimes(1);
		expect(publication.catalogStore.getState().data.name).toBe("moya-baza-2");
		expect(mockPushPath).toHaveBeenCalledWith("/moya-baza-2");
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

	it.each([
		{ errorCode: "CATALOG_TITLE_ALREADY_EXISTS", initialCatalogTitleAvailable: false },
		{ errorCode: "CATALOG_TITLE_CHECK_FAILED", initialCatalogTitleAvailable: null },
	] as const)(
		"opens the dialog when automatic publication returns $errorCode",
		async ({ errorCode, initialCatalogTitleAvailable }) => {
			serverAnswers(
				{ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false },
				{ success: false, errorCode },
			);

			await publish("Guide", gesGroupSource);

			expect(mockAddModal).toHaveBeenCalledWith(
				ModalToOpen.PublishNewCatalogModal,
				expect.objectContaining({
					initialCatalogTitle: "Guide",
					initialCatalogTitleAvailable,
					initialRepositoryName: "guide",
				}),
			);
			expect(requests("init")).toEqual([]);
		},
	);

	it.each(["📚", "数据库"])("opens the name form when %s produces an empty repository name", async (title) => {
		serverAnswers({ group: "docs/team", repositoryName: "", isRepositoryNameAlreadyExists: false });
		await publish(title, gesGroupSource);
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

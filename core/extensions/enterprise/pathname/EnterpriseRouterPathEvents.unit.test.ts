import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import type { GesCloudManager } from "@ext/enterprise-cloud/GesCloudManager";
import { addScopeToPath } from "@ext/versioning/addScopeToPath";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import EnterpriseRouterPathEvents from "./EnterpriseRouterPathEvents";
import { rememberSignInAttempt, takeSignInAttempt } from "./shortLinkSignInAttempt";

jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	setValue: jest.fn(),
	resetValue: jest.fn(),
}));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

const createHandler = (
	workspaceManager: Partial<WorkspaceManager> = {},
	cloudManager = { isEnabled: () => false } as GesCloudManager,
	enterpriseManager = { getConfig: () => ({}) } as EnterpriseManager,
) =>
	new EnterpriseRouterPathEvents(
		{ maybeCurrent: () => undefined, workspaces: () => [], ...workspaceManager } as WorkspaceManager,
		cloudManager,
		enterpriseManager,
	);

describe("EnterpriseRouterPathEvents", () => {
	const handler = createHandler();
	afterEach(() => {
		handler.unmount();
		jest.restoreAllMocks();
		window.sessionStorage.clear();
		jest.clearAllMocks();
	});

	it("перехватывает неразрешённую короткую ссылку и показывает GES-модалку", () => {
		handler.mount();
		const mutable: { handled?: boolean } = {};

		RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });

		expect(mutable.handled).toBe(true);
		expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.AlertConfirm, expect.any(Object));
	});

	it("не перехватывает полную ссылку внешнего хранилища", () => {
		handler.mount();
		const mutable: { handled?: boolean } = {};

		RouterPathProvider.events.emitSync("unresolved-path", {
			path: "/gitlab.example/dr/repo/main/-/article",
			mutable,
		});

		expect(mutable.handled).toBeUndefined();
		expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
	});

	it("не перехватывает короткую ссылку в managed workspace", () => {
		const wm = {
			maybeCurrent: () => ({
				yaml: () => ({ inner: () => ({ enterprise: { gesUrl: "https://ges.example" } }) }),
			}),
		} as unknown as WorkspaceManager;
		const managedHandler = createHandler(wm);
		managedHandler.mount();
		const mutable: { handled?: boolean } = {};

		RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });
		managedHandler.unmount();

		expect(mutable.handled).toBeUndefined();
		expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
	});

	it("переключает воркспейс на единственный настроенный GES вместо показа модалки", async () => {
		const setWorkspace = jest.fn().mockResolvedValue(undefined);
		const reload = jest.fn();
		Object.defineProperty(window, "location", { value: { reload }, writable: true });
		const wm = {
			maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
			workspaces: () => [
				{ path: "os-workspace" },
				{ path: "ges-workspace", enterprise: { gesUrl: "https://ges.example" } },
			],
			setWorkspace,
		} as unknown as WorkspaceManager;
		const managedHandler = createHandler(wm);
		managedHandler.mount();
		const mutable: { handled?: boolean; skipRedirect?: boolean } = {};

		RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });
		managedHandler.unmount();

		expect(mutable.handled).toBe(true);
		expect(mutable.skipRedirect).toBe(true);
		expect(setWorkspace).toHaveBeenCalledWith("ges-workspace");
		expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
		await Promise.resolve();
		await Promise.resolve();
		expect(reload).toHaveBeenCalled();
	});

	it("показывает модалку, если настроено несколько GES-воркспейсов (неоднозначно, какой выбрать)", () => {
		const setWorkspace = jest.fn();
		const wm = {
			maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
			workspaces: () => [
				{ path: "ges-one", enterprise: { gesUrl: "https://ges-one.example" } },
				{ path: "ges-two", enterpriseCloud: { url: "https://ges-two.example" } },
			],
			setWorkspace,
		} as unknown as WorkspaceManager;
		const managedHandler = createHandler(wm);
		managedHandler.mount();
		const mutable: { handled?: boolean; skipRedirect?: boolean } = {};

		RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });
		managedHandler.unmount();

		expect(mutable.handled).toBe(true);
		expect(mutable.skipRedirect).toBeUndefined();
		expect(setWorkspace).not.toHaveBeenCalled();
		expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.AlertConfirm, expect.any(Object));
	});

	describe("редактор со своим GES", () => {
		const gesUrl = "https://ges.example";
		const em = { getConfig: () => ({ gesUrl }) } as unknown as EnterpriseManager;
		const shortLink = "https://ges.example/dr/repo/main/-/article";

		const emitShortLink = (wm = {} as WorkspaceManager, search = "") => {
			const replace = jest.fn();
			Object.defineProperty(window, "location", {
				value: { href: shortLink + search, search, replace, reload: jest.fn() },
				writable: true,
			});
			const gesHandler = createHandler(wm, undefined, em);
			gesHandler.mount();
			const mutable: { handled?: boolean; skipRedirect?: boolean } = {};
			RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });
			gesHandler.unmount();
			return { mutable, replace };
		};

		it("ведёт незалогиненного пользователя на вход в GES и возвращает на исходную ссылку", () => {
			const wm = {
				maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
				workspaces: () => [{ path: "default" }],
				setWorkspace: jest.fn(),
			} as unknown as WorkspaceManager;

			const { mutable, replace } = emitShortLink(wm);

			expect(mutable.handled).toBe(true);
			expect(mutable.skipRedirect).toBe(true);
			expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
			const redirect = encodeURIComponent(shortLink);
			const from = encodeURIComponent(encodeURIComponent("/dr/repo/main/-/article"));
			expect(replace).toHaveBeenCalledWith(`${gesUrl}/sso/login?redirect=${redirect}&from=${from}`);
			expect(takeSignInAttempt("/dr/repo/main/-/article")).toBe(true);
		});

		it("не уводит на вход повторно, пока завершается возврат из GES с oneTimeCode", () => {
			const wm = {
				maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
				workspaces: () => [{ path: "default" }],
				setWorkspace: jest.fn(),
			} as unknown as WorkspaceManager;

			rememberSignInAttempt("/dr/repo/main/-/article");
			const { mutable, replace } = emitShortLink(wm, "?oneTimeCode=abc");

			expect(mutable.handled).toBe(true);
			expect(mutable.skipRedirect).toBe(true);
			expect(replace).not.toHaveBeenCalled();
			expect(takeSignInAttempt("/dr/repo/main/-/article")).toBe(false);
			expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
		});

		it("отдаёт GES адрес возврата без якоря, иначе oneTimeCode окажется внутри него", () => {
			const wm = {
				maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
				workspaces: () => [{ path: "default" }],
				setWorkspace: jest.fn(),
			} as unknown as WorkspaceManager;
			const replace = jest.fn();
			Object.defineProperty(window, "location", {
				value: {
					href: `${shortLink}?mode=markdown#раздел`,
					search: "?mode=markdown",
					replace,
					reload: jest.fn(),
				},
				writable: true,
			});
			const gesHandler = createHandler(wm, undefined, em);
			gesHandler.mount();
			RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable: {} });
			gesHandler.unmount();

			const login = new URL(replace.mock.calls[0][0]);
			const redirect = login.searchParams.get("redirect");
			expect(redirect).toBe(shortLink);
			expect(redirect).not.toMatch(/[?#]|%25[0-9a-f]{2}/i);
			expect(decodeURIComponent(login.searchParams.get("from"))).toBe(
				`/dr/repo/main/-/article?mode=markdown${new URL(`${shortLink}#раздел`).hash}`,
			);
		});

		it.each(["", "?oneTimeCode="])(
			"falls back to the home page after GES returns without a code (%s)",
			(search) => {
				const first = emitShortLink();
				expect(first.replace).toHaveBeenCalledTimes(1);
				const returned = emitShortLink(undefined, search);
				expect(returned.replace).not.toHaveBeenCalled();
				expect(returned.mutable).toEqual({ handled: true });
				expect(takeSignInAttempt("/dr/repo/main/-/article")).toBe(false);
				expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
			},
		);

		it("starts sign-in when a short link contains an empty code and no attempt is pending", () => {
			const { mutable, replace } = emitShortLink(undefined, "?oneTimeCode=");
			expect(mutable).toEqual({ handled: true, skipRedirect: true });
			expect(replace).toHaveBeenCalledTimes(1);
		});

		it.each(["getItem", "setItem", "removeItem"] as const)(
			"does not redirect automatically when storage.%s fails",
			(method) => {
				jest.spyOn(Storage.prototype, method).mockImplementation(() => {
					throw new Error("Storage is unavailable");
				});
				const { mutable, replace } = emitShortLink();
				expect(mutable).toEqual({ handled: true });
				expect(replace).not.toHaveBeenCalled();
			},
		);

		it.each([
			{ enterprise: { gesUrl: "https://other.example" } },
			{ enterpriseCloud: { url: "https://cloud.example" } },
		])("signs in to the configured GES instead of choosing an unrelated workspace: %j", (config) => {
			const setWorkspace = jest.fn();
			const wm = {
				maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
				workspaces: () => [{ path: "other", ...config }],
				setWorkspace,
			} as unknown as WorkspaceManager;

			const { mutable, replace } = emitShortLink(wm);

			expect(mutable).toEqual({ handled: true, skipRedirect: true });
			expect(setWorkspace).not.toHaveBeenCalled();
			expect(replace).toHaveBeenCalledWith(expect.stringContaining(`${gesUrl}/sso/login?`));
		});

		it("переключает на пространство этого GES, а не на вход, когда оно уже есть", () => {
			const setWorkspace = jest.fn().mockResolvedValue(undefined);
			const wm = {
				maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
				workspaces: () => [
					{ path: "ges", enterprise: { gesUrl } },
					{ path: "other-ges", enterprise: { gesUrl: "https://other.example" } },
				],
				setWorkspace,
			} as unknown as WorkspaceManager;

			const { mutable, replace } = emitShortLink(wm);

			expect(mutable.handled).toBe(true);
			expect(setWorkspace).toHaveBeenCalledWith("ges");
			expect(replace).not.toHaveBeenCalled();
			expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
		});
	});

	describe("GES Cloud workspace init", () => {
		const createLocalWorkspaceManager = () =>
			({
				maybeCurrent: () => ({ yaml: () => ({ inner: () => ({}) }) }),
				workspaces: () => [{ path: "local-workspace" }],
				setWorkspace: jest.fn(),
			}) as unknown as WorkspaceManager;

		const createGesCloudManager = (isEnabled: boolean) => ({ isEnabled: () => isEnabled }) as GesCloudManager;

		it("keeps the path without the modal while the cloud workspace is not initialized yet", () => {
			const cloudHandler = createHandler(createLocalWorkspaceManager(), createGesCloudManager(true));
			cloudHandler.mount();
			const mutable: { handled?: boolean; skipRedirect?: boolean } = {};

			RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });
			cloudHandler.unmount();

			expect(mutable.handled).toBe(true);
			expect(mutable.skipRedirect).toBe(true);
			expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
		});

		it("shows the GES modal when GES Cloud is disabled", () => {
			const cloudHandler = createHandler(createLocalWorkspaceManager(), createGesCloudManager(false));
			cloudHandler.mount();
			const mutable: { handled?: boolean; skipRedirect?: boolean } = {};

			RouterPathProvider.events.emitSync("unresolved-path", { path: "/dr/repo/main/-/article", mutable });
			cloudHandler.unmount();

			expect(mutable.handled).toBe(true);
			expect(mutable.skipRedirect).toBeUndefined();
			expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.AlertConfirm, expect.any(Object));
		});
	});

	it.each(["dr", "team.docs"])("parses short URL for the %s group through events", (group) => {
		handler.mount();
		const path = `${group}/repo/main/-/article`;
		expect(RouterPathProvider.isEditorPathname(path)).toBe(true);
		expect(RouterPathProvider.parsePath(path)).toMatchObject({
			sourceName: null,
			group,
			repo: "repo",
			refname: "main",
			filePath: ["article"],
		});
		expect(RouterPathProvider.getLogicPath(path)).toBe("repo/article");
	});

	it("сохраняет короткий формат при смене ветки и снимает подписки", () => {
		handler.mount();
		handler.mount();
		expect(RouterPathProvider.updatePathnameData("dr/repo/main/-/article", { refname: "develop" }).value).toBe(
			"dr/repo/develop/-/article",
		);
		handler.unmount();
		expect(RouterPathProvider.isEditorPathname("dr/repo/main/-/article")).toBe(true);
		expect(RouterPathProvider.parsePath("dr/repo/main/-/article").sourceName).toBe("dr");
	});

	describe("catalog version on a branch with a slash", () => {
		const gesWorkspaceManager = () =>
			({
				maybeCurrent: () => ({
					yaml: () => ({ inner: () => ({ enterprise: { gesUrl: "https://enterprise-ics-it.gram.ax" } }) }),
				}),
			}) as unknown as WorkspaceManager;

		const switchVersion = (pathname: string, branch: string) => {
			const data = RouterPathProvider.parsePath(pathname);
			return RouterPathProvider.getPathname({ ...data, catalogName: addScopeToPath(data.repo, branch) }).value;
		};

		it("keeps the GES host in the version's link so it reads back", () => {
			const gesHandler = createHandler(gesWorkspaceManager());
			gesHandler.mount();

			const pathname = switchVersion(
				"/ics%2Fint/opticell/master/-/roadmap/optc-2626",
				"feature/OPTC-3150-address-supervisor",
			);
			const parsed = RouterPathProvider.parsePath(pathname);
			gesHandler.unmount();

			expect(pathname).toBe(
				"enterprise-ics-it.gram.ax/ics%2Fint/opticell/master/opticell:feature%2FOPTC-3150-address-supervisor/roadmap/optc-2626",
			);
			expect(parsed).toMatchObject({
				sourceName: "enterprise-ics-it.gram.ax",
				group: "ics/int",
				repo: "opticell",
				refname: "master",
				catalogName: "opticell:feature%2FOPTC-3150-address-supervisor",
				filePath: ["roadmap", "optc-2626"],
			});
		});

		it("opens the catalog itself when the version is left", () => {
			const gesHandler = createHandler(gesWorkspaceManager());
			gesHandler.mount();

			const pathname = switchVersion(
				"enterprise-ics-it.gram.ax/ics%2Fint/opticell/master/opticell:feature%2FOPTC-3150-address-supervisor/roadmap",
				undefined,
			);
			gesHandler.unmount();

			expect(pathname).toBe("enterprise-ics-it.gram.ax/ics%2Fint/opticell/master/-/roadmap");
		});
	});

	it("разбирает полный URL с bare hostname", () => {
		handler.mount();
		expect(RouterPathProvider.parsePath("ges/dr/repo/main/-/article")).toMatchObject({
			sourceName: "ges",
			group: "dr",
			repo: "repo",
			refname: "main",
		});
	});
});

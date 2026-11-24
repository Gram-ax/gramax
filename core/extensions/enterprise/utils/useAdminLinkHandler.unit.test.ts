import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { EnterpriseAuthResult } from "@ext/enterprise/types/EnterpriseAuthResult";
import { Page } from "@ext/enterprise/types/Page";
import { fetchEnterpriseWorkspaceEdit } from "@ext/enterprise/utils/useEditEnterpriseWorkspace";
import { renderHook, waitFor } from "@testing-library/react";
import useAdminLinkHandler from "./useAdminLinkHandler";

const mockRouter = {
	path: "/catalog/article",
	query: {} as Record<string, string>,
	pushPath: jest.fn(),
};
const mockWorkspace = { path: "/ws", enterprise: { gesUrl: "https://ges.rshb.ru" as string | undefined } };
const mockConf = { isReadOnly: false };

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	get value() {
		return { conf: mockConf };
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({ current: () => mockWorkspace }));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	addModal: jest.fn().mockReturnValue("modal-1"),
	removeModal: jest.fn(),
}));
jest.mock("@ext/enterprise/utils/useEditEnterpriseWorkspace", () => ({
	fetchEnterpriseWorkspaceEdit: jest.fn(),
}));

const fetchAccess = jest.mocked(fetchEnterpriseWorkspaceEdit);
const addModal = jest.mocked(ModalToOpenService.addModal);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("useAdminLinkHandler", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockRouter.query = { admin: "quiz", quizTest: "Заявка на пропуск", view: "board" };
		mockWorkspace.enterprise.gesUrl = "https://ges.rshb.ru";
		mockConf.isReadOnly = false;
		fetchAccess.mockResolvedValue(EnterpriseAuthResult.Permitted);
	});

	test("opens the admin on the quiz page filtered by the linked test", async () => {
		renderHook(() => useAdminLinkHandler(true));

		await waitFor(() => expect(addModal).toHaveBeenCalled());
		expect(addModal).toHaveBeenCalledWith(ModalToOpen.GesAdmin, {
			gesUrl: "https://ges.rshb.ru",
			link: { page: Page.QUIZ, params: { tests: ["Заявка на пропуск"] } },
			onClose: expect.any(Function),
		});
	});

	test("replaces the URL without the link params so reload and back do not reopen the admin", () => {
		renderHook(() => useAdminLinkHandler(true));

		expect(mockRouter.pushPath).toHaveBeenCalledWith("/catalog/article", { view: "board" }, { replace: true });
	});

	test.each([
		["is not an admin", () => fetchAccess.mockResolvedValue(EnterpriseAuthResult.Forbidden)],
		["is not in a GES workspace", () => (mockWorkspace.enterprise.gesUrl = undefined)],
		["is on a read-only portal", () => (mockConf.isReadOnly = true)],
		["follows a link to an unknown page", () => (mockRouter.query = { admin: "nope" })],
	])("ignores the link but still cleans it when the user %s", async (_, arrange) => {
		arrange();

		renderHook(() => useAdminLinkHandler(true));
		await flush();

		expect(addModal).not.toHaveBeenCalled();
		expect(mockRouter.pushPath).toHaveBeenCalledWith(expect.any(String), expect.any(Object), { replace: true });
	});

	test("does nothing after the first load", async () => {
		renderHook(() => useAdminLinkHandler(false));
		await flush();

		expect(mockRouter.pushPath).not.toHaveBeenCalled();
		expect(addModal).not.toHaveBeenCalled();
	});

	test("leaves a URL without a link untouched", async () => {
		mockRouter.query = { view: "board" };

		renderHook(() => useAdminLinkHandler(true));
		await flush();

		expect(mockRouter.pushPath).not.toHaveBeenCalled();
		expect(fetchAccess).not.toHaveBeenCalled();
	});
});

import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import TemplateService from "@ext/templates/components/TemplateService";
import { act, renderHook } from "@testing-library/react";
import { useCloseCustomArticleView } from "./useCloseCustomArticleView";

const mockApi = new ApiUrlCreator("", "docs", "docs/a.md");
let mockSelectedSkillId: string | null = null;
let mockSelectedFragmentId: string | null = null;
let mockSelectedTemplateId: string | null = null;

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("@ext/agent/components/skills/AgentSkillService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { selectedID: mockSelectedSkillId };
		},
		closeItem: jest.fn(),
	},
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/Tab/FragmentService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { selectedID: mockSelectedFragmentId };
		},
		closeItem: jest.fn(),
	},
}));
jest.mock("@ext/templates/components/TemplateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { selectedID: mockSelectedTemplateId };
		},
		closeItem: jest.fn(),
	},
}));
jest.mock("@ext/markdown/elements/fragment/edit/components/FragmentUpdateService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { updateContent: jest.fn() },
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

describe("useCloseCustomArticleView", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockSelectedSkillId = null;
		mockSelectedFragmentId = null;
		mockSelectedTemplateId = null;
	});

	test("does nothing when no custom article view is open", () => {
		const { result } = renderHook(() => useCloseCustomArticleView());
		result.current();
		expect(AgentSkillService.closeItem).not.toHaveBeenCalled();
		expect(FragmentService.closeItem).not.toHaveBeenCalled();
		expect(TemplateService.closeItem).not.toHaveBeenCalled();
		expect(FragmentUpdateService.updateContent).not.toHaveBeenCalled();
	});

	test.each(["template", "skill"] as const)("closes every custom view without refresh when %s is open", (open) => {
		if (open === "template") mockSelectedTemplateId = "tpl-1";
		else mockSelectedSkillId = "skill-1";
		const { result } = renderHook(() => useCloseCustomArticleView());
		result.current();
		expect(FragmentUpdateService.updateContent).not.toHaveBeenCalled();
		expect(AgentSkillService.closeItem).toHaveBeenCalledWith({ refresh: false });
		expect(FragmentService.closeItem).toHaveBeenCalledWith({ refresh: false });
		expect(TemplateService.closeItem).toHaveBeenCalledWith({ refresh: false });
	});

	test("updates fragment content before closing an open ArticleFragment", async () => {
		mockSelectedFragmentId = "frag-1";
		const order: string[] = [];
		let resolveUpdate: () => void;
		jest.mocked(FragmentUpdateService.updateContent).mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					order.push("update-start");
					resolveUpdate = () => {
						order.push("update-done");
						resolve();
					};
				}),
		);
		jest.mocked(FragmentService.closeItem).mockImplementationOnce(() => order.push("close-fragment"));

		const { result } = renderHook(() => useCloseCustomArticleView());
		result.current();

		expect(FragmentUpdateService.updateContent).toHaveBeenCalledWith("frag-1", mockApi);
		expect(FragmentService.closeItem).not.toHaveBeenCalled();

		await act(async () => {
			resolveUpdate();
			await Promise.resolve();
		});

		expect(order).toEqual(["update-start", "update-done", "close-fragment"]);
		expect(AgentSkillService.closeItem).toHaveBeenCalledWith({ refresh: false });
		expect(FragmentService.closeItem).toHaveBeenCalledWith({ refresh: false });
		expect(TemplateService.closeItem).toHaveBeenCalledWith({ refresh: false });
	});

	test("still closes custom views and reports unexpected fragment update failure", async () => {
		mockSelectedFragmentId = "frag-1";
		const failure = new Error("update failed");
		jest.mocked(FragmentUpdateService.updateContent).mockRejectedValueOnce(failure);

		const { result } = renderHook(() => useCloseCustomArticleView());
		await act(async () => {
			result.current();
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(
			expect.objectContaining({
				cause: failure,
				props: expect.objectContaining({ errorCode: ErrorCode.CommandFailed }),
			}),
		);
		expect(AgentSkillService.closeItem).toHaveBeenCalledWith({ refresh: false });
		expect(FragmentService.closeItem).toHaveBeenCalledWith({ refresh: false });
		expect(TemplateService.closeItem).toHaveBeenCalledWith({ refresh: false });
	});
});

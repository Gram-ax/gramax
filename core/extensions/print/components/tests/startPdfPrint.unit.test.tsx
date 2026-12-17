import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { startPdfPrint } from "../startPdfPrint";

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { setBottomView: jest.fn() },
}));
jest.mock("@ext/print/utils/pagination/scheduling", () => ({ nextFrame: () => Promise.resolve() }));

it("starts the shared PrintView with the requested target and callbacks", async () => {
	const controller = new AbortController();
	const onComplete = jest.fn();
	await startPdfPrint({
		apiUrlCreator: {} as never,
		catalogProps: {} as never,
		signal: controller.signal,
		isCategory: true,
		itemPath: "section",
		params: {} as never,
		onComplete,
		onError: jest.fn(),
		onProgress: jest.fn(),
	});
	const factory = (ArticleViewService.setBottomView as jest.Mock).mock.calls[0][0];
	expect(factory().props).toEqual(
		expect.objectContaining({ itemPath: "section", isCategory: true, exportSignal: controller.signal, onComplete }),
	);
});

it("does not start a cancelled print", async () => {
	(ArticleViewService.setBottomView as jest.Mock).mockClear();
	const controller = new AbortController();
	controller.abort();
	await startPdfPrint({
		apiUrlCreator: {} as never,
		catalogProps: {} as never,
		signal: controller.signal,
		isCategory: false,
		itemPath: "",
		params: {} as never,
		onComplete: jest.fn(),
		onError: jest.fn(),
		onProgress: jest.fn(),
	});
	expect(ArticleViewService.setBottomView).not.toHaveBeenCalled();
});

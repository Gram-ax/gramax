/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultBottomView: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { resetValue: jest.fn() },
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: jest.fn() },
}));

import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { useExportPdf } from "@ext/print/components/useExportPdf";
import { runPrint } from "@ext/print/utils/runPrint";
import { act, renderHook } from "@testing-library/react";

const tearDownPrintView = ArticleViewService.setDefaultBottomView as jest.Mock;
const notifyError = ErrorConfirmService.notify as jest.Mock;

const printWith = async (print: () => void | Promise<void>) => {
	const onClose = jest.fn();
	const { result } = renderHook(() => useExportPdf({ onClose, savesToFile: false }));
	const { handleComplete, handleError } = result.current;

	await act(() =>
		runPrint({ print, onComplete: handleComplete, onError: handleError, wait: () => Promise.resolve() }),
	);
	return { onClose };
};

describe("The PDF export's print view after printing", () => {
	afterEach(() => jest.clearAllMocks());

	test("is torn down once the print has finished, so it cannot reopen the print dialog or read a renamed article (gh#953, gh#966)", async () => {
		const { onClose } = await printWith(() => Promise.resolve());

		expect(tearDownPrintView).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(notifyError).not.toHaveBeenCalled();
	});

	test("stays mounted while the native print is still reading it (gh#981)", async () => {
		let finishPrinting: () => void;
		const printing = new Promise<void>((resolve) => {
			finishPrinting = resolve;
		});
		const { result } = renderHook(() => useExportPdf({ savesToFile: false }));
		const { handleComplete, handleError } = result.current;

		let running: Promise<void>;
		await act(async () => {
			running = runPrint({
				print: () => printing,
				onComplete: handleComplete,
				onError: handleError,
				wait: () => Promise.resolve(),
			});
			await new Promise((resolve) => setTimeout(resolve, 100));
		});
		expect(tearDownPrintView).not.toHaveBeenCalled();

		await act(async () => {
			finishPrinting();
			await running;
		});
		expect(tearDownPrintView).toHaveBeenCalledTimes(1);
	});

	test("is torn down without an error when print() completes synchronously", async () => {
		await printWith(() => undefined);

		expect(tearDownPrintView).toHaveBeenCalledTimes(1);
		expect(notifyError).not.toHaveBeenCalled();
	});

	test("is torn down and the error shown when the print fails", async () => {
		await printWith(() => Promise.reject(new Error("print operation failed")));

		expect(tearDownPrintView).toHaveBeenCalledTimes(1);
		expect(notifyError).toHaveBeenCalledTimes(1);
	});
});

describe("The PDF export dialog while printing", () => {
	afterEach(() => jest.clearAllMocks());

	const reachPrinting = async (savesToFile: boolean) => {
		const { result } = renderHook(() => useExportPdf({ savesToFile }));
		await act(async () => {
			result.current.handleProgress({ stage: "printing", ratio: 1 });
			await new Promise((resolve) => requestAnimationFrame(resolve));
		});
		return result;
	};

	test("closes before the print dialog opens over it", async () => {
		const result = await reachPrinting(false);

		expect(result.current.open).toBe(false);
	});

	test("stays open with its progress until the PDF file is written, then closes", async () => {
		const result = await reachPrinting(true);
		expect(result.current.open).toBe(true);

		act(() => result.current.handleComplete());
		expect(result.current.open).toBe(false);
	});
});

describe("Choosing where to save the PDF", () => {
	afterEach(() => jest.clearAllMocks());

	const pendingChoice = () => {
		let choose: (path: string) => void;
		const choice = jest.fn(
			() =>
				new Promise<string>((resolve) => {
					choose = resolve;
				}),
		);
		return { choice, choose: (path: string) => choose(path) };
	};

	test("opens one save dialog at a time, however often the save button is pressed", async () => {
		const { result } = renderHook(() => useExportPdf({ savesToFile: true }));
		const { choice, choose } = pendingChoice();

		let first: Promise<string | null>;
		let second: Promise<string | null>;
		act(() => {
			first = result.current.chooseDestination(choice);
		});
		expect(result.current.isChoosingDestination).toBe(true);
		act(() => {
			second = result.current.chooseDestination(choice);
		});

		await act(async () => choose("/tmp/Guide.pdf"));

		expect(choice).toHaveBeenCalledTimes(1);
		expect(await first).toBe("/tmp/Guide.pdf");
		expect(await second).toBeNull();
		expect(result.current.isChoosingDestination).toBe(false);
	});

	test("drops a path chosen after the export dialog was closed", async () => {
		const { result } = renderHook(() => useExportPdf({ savesToFile: true }));
		const { choice, choose } = pendingChoice();

		let chosen: Promise<string | null>;
		act(() => {
			chosen = result.current.chooseDestination(choice);
		});
		act(() => result.current.onOpenChange(false));
		await act(async () => choose("/tmp/Guide.pdf"));

		expect(await chosen).toBeNull();
	});
});

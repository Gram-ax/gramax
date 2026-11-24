/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

jest.mock("@app/resolveModule/frontend", () => ({
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
// Under jest the ics-ui-kit build lacks DialogFooterTemplate and CodeBlock cannot highlight; neither is what these tests check.
jest.mock("@ui-kit/Dialog", () => {
	const Block = ({ children }: { children?: unknown }) => <div>{children as never}</div>;
	const Footer = (props: {
		primaryButton: string;
		primaryButtonProps: object;
		secondaryButton: string;
		secondaryButtonProps: object;
	}) => (
		<div>
			<button type="button" {...props.secondaryButtonProps}>
				{props.secondaryButton}
			</button>
			<button type="button" {...props.primaryButtonProps}>
				{props.primaryButton}
			</button>
		</div>
	);
	return { DialogHeader: Block, DialogTitle: Block, DialogBody: Block, DialogFooterTemplate: Footer };
});
jest.mock("@ext/markdown/elements/codeBlockLowlight/render/component/CodeBlock", () => ({
	__esModule: true,
	default: ({ children }: { children?: unknown }) => <pre>{children as never}</pre>,
}));

import resolveFrontendModule from "@app/resolveModule/frontend";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { usePdfFile } from "@ext/print/components/usePdfFile";
import PdfSaveFailedError, { PDF_SAVE_FAILED } from "@ext/print/errors/PdfSaveFailed";
import type { PdfDestination, PdfFileSaver } from "@ext/print/types";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";

const notifyError = ErrorConfirmService.notify as jest.Mock;
const showToast = toast as jest.Mock;

const desktop = (destination: PdfDestination): jest.Mocked<PdfFileSaver> => {
	const saver = {
		chooseDestination: jest.fn().mockResolvedValue(destination),
		save: jest.fn().mockResolvedValue(undefined),
		showInFolder: jest.fn().mockResolvedValue(undefined),
	};
	(resolveFrontendModule as jest.Mock).mockReturnValue(() => saver);
	return saver;
};

const pdfFileFor = (title: string) => renderHook(() => usePdfFile(title)).result.current;

describe("Saving the PDF export to a file on macOS and Windows desktop", () => {
	afterEach(() => jest.clearAllMocks());

	test("web and Linux keep the print dialog", () => {
		(resolveFrontendModule as jest.Mock).mockReturnValue(() => null);

		expect(pdfFileFor("User guide")).toBeNull();
	});

	test("the Save dialog suggests the title as the file name", async () => {
		const saver = desktop({ kind: "cancelled" });

		await pdfFileFor("User guide").chooseDestination(jest.fn());

		expect(saver.chooseDestination).toHaveBeenCalledWith("User guide.pdf");
	});

	test("characters a macOS or Windows file name cannot hold are replaced in the suggested name", async () => {
		const saver = desktop({ kind: "cancelled" });

		await pdfFileFor('Olympiads 2026/27: "dates" <draft> | a*b? c\\d').chooseDestination(jest.fn());

		expect(saver.chooseDestination).toHaveBeenCalledWith("Olympiads 2026-27- -dates- -draft- - a-b- c-d.pdf");
	});

	test("Cancel in the Save dialog starts no export", async () => {
		desktop({ kind: "cancelled" });

		expect(await pdfFileFor("User guide").chooseDestination(jest.fn())).toBeNull();
		expect(notifyError).not.toHaveBeenCalled();
	});

	test("the chosen place is where the export saves the file", async () => {
		const saver = desktop({ kind: "chosen", path: "/Users/me/Documents/User guide.pdf" });
		const pdfFile = pdfFileFor("User guide");

		const destination = await pdfFile.chooseDestination(jest.fn());
		await pdfFile.save(destination);

		expect(saver.save).toHaveBeenCalledWith("/Users/me/Documents/User guide.pdf");
	});

	test("a place Gramax cannot write to shows the error before any generation, and Choose another location reopens the Save dialog", async () => {
		desktop({
			kind: "notWritable",
			path: "/System/User guide.pdf",
			reason: "Permission denied (os error 13)",
		});
		const chooseAgain = jest.fn();

		const destination = await pdfFileFor("User guide").chooseDestination(chooseAgain);

		expect(destination).toBeNull();
		const error: DefaultError = notifyError.mock.calls[0][0];
		expect(error.props.errorCode).toBe(PDF_SAVE_FAILED);
		expect(error.title).toBe(t("export.pdf.saveError.title"));
		expect(error.message).toContain("User guide.pdf");
		error.props.chooseAnotherLocation();
		expect(chooseAgain).toHaveBeenCalledTimes(1);
	});

	test("once written, a notification names the file as inline code and Show in folder reveals it", () => {
		const saver = desktop({ kind: "cancelled" });

		pdfFileFor("User guide").showSaved("/Users/me/Documents/Guide v2.pdf");

		const [title, options] = showToast.mock.calls[0];
		expect(title).toBe(t("export.pdf.saved.title"));
		expect(options).toMatchObject({ status: "success", size: "lg", focus: "medium" });
		render(<>{options.description}</>);
		expect(screen.getByText("Guide v2.pdf").tagName).toBe("CODE");
		expect(options.primaryAction.title).toBe(t("export.pdf.saved.showInFolder"));
		options.primaryAction.onClick();
		expect(saver.showInFolder).toHaveBeenCalledWith("/Users/me/Documents/Guide v2.pdf");
	});
});

describe("The error when the PDF cannot be written", () => {
	afterEach(() => jest.clearAllMocks());

	const renderError = async () => {
		desktop({
			kind: "notWritable",
			path: "/System/User guide.pdf",
			reason: "Permission denied (os error 13)",
		});
		const chooseAgain = jest.fn();
		await pdfFileFor("User guide").chooseDestination(chooseAgain);
		const onCancelClick = jest.fn();
		render(<PdfSaveFailedError error={notifyError.mock.calls[0][0]} onCancelClick={onCancelClick} />);
		return { chooseAgain, onCancelClick };
	};

	test("follows the error standard: title, diagnosis naming the file as inline code, recipe, technical details, Close and Choose another location", async () => {
		await renderError();

		expect(screen.getByText(t("export.pdf.saveError.title"))).toBeTruthy();
		expect(screen.getByText("User guide.pdf").tagName).toBe("CODE");
		expect(screen.getByText(t("export.pdf.saveError.recipe"))).toBeTruthy();
		expect(screen.getByText(t("technical-details"))).toBeTruthy();
		expect(screen.getByRole("button", { name: t("close") })).toBeTruthy();
		expect(screen.getByRole("button", { name: t("export.pdf.saveError.chooseAnotherLocation") })).toBeTruthy();
	});

	test("Choose another location closes the error and opens the Save dialog again", async () => {
		const { chooseAgain, onCancelClick } = await renderError();

		fireEvent.click(screen.getByRole("button", { name: t("export.pdf.saveError.chooseAnotherLocation") }));

		expect(onCancelClick).toHaveBeenCalledTimes(1);
		expect(chooseAgain).toHaveBeenCalledTimes(1);
	});
});

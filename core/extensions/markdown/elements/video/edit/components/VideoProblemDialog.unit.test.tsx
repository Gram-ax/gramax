import VideoProblemDialog from "@ext/markdown/elements/video/edit/components/VideoProblemDialog";
import { convertVideoInWorker } from "@ext/markdown/elements/video/edit/logic/media/videoWorkerClient";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/markdown/elements/video/edit/logic/media/videoWorkerClient", () => ({
	convertVideoInWorker: jest.fn(),
}));

const file = new File(["hevc"], "IMG_0001.MOV", { type: "video/quicktime" });

const renderDialog = (props: Partial<Parameters<typeof VideoProblemDialog>[0]> = {}) => {
	const onClose = jest.fn();
	render(<VideoProblemDialog conversionBlock={null} file={file} onClose={onClose} problem="hevc" {...props} />);
	return onClose;
};

const button = (name: string) => screen.queryByRole("button", { name });
const convertButton = () => button("editor.video.error.codec.convert");

afterEach(() => jest.clearAllMocks());

describe("video problem dialog", () => {
	test("the stop button takes the focus, and stopping aborts the conversion and leaves the choice open", async () => {
		let signal: AbortSignal;
		jest.mocked(convertVideoInWorker).mockImplementation((_, __, abortSignal) => {
			signal = abortSignal;
			return new Promise((_resolve, reject) =>
				abortSignal.addEventListener("abort", () => reject(abortSignal.reason)),
			);
		});
		const onClose = renderDialog();

		fireEvent.click(convertButton());
		await waitFor(() => expect(button("editor.video.error.codec.convert-stop")).toBeTruthy());
		expect(document.activeElement).toBe(button("editor.video.error.codec.convert-stop"));
		await act(async () => fireEvent.click(button("editor.video.error.codec.convert-stop")));

		expect(signal.aborted).toBe(true);
		expect(onClose).not.toHaveBeenCalled();
		expect(convertButton()).toBeTruthy();
		expect(button("editor.video.error.codec.upload")).toBeTruthy();
	});

	test("a conversion this browser turns out unable to do disables the button and says why", async () => {
		jest.mocked(convertVideoInWorker).mockResolvedValue(null);
		renderDialog();

		await act(async () => fireEvent.click(convertButton()));

		expect(convertButton().hasAttribute("disabled")).toBe(true);
		expect(screen.getByText("editor.video.error.codec.convert-blocked.unavailable")).toBeTruthy();
		expect(button("editor.video.error.codec.upload")).toBeTruthy();
	});

	test("a conversion that fails midway says so and can be tried again", async () => {
		jest.mocked(convertVideoInWorker).mockRejectedValue(new Error("encoder error"));
		renderDialog();

		await act(async () => fireEvent.click(convertButton()));

		expect(screen.getByText("editor.video.error.codec.convert-failed")).toBeTruthy();
		expect(convertButton()).toBeTruthy();
	});
});

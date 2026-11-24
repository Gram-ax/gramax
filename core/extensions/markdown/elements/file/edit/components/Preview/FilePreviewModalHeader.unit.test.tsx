import Path from "@core/FileProvider/Path/Path";
import downloadResource from "@core-ui/downloadResource";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { FilePreviewModalProvider } from "./FilePreviewModalContext";
import { FilePreviewModalHeader } from "./FilePreviewModalHeader";

// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
jest.mock("@core-ui/downloadResource", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isTauri: true }) }));

beforeEach(() => jest.clearAllMocks());

test.each([true, false])("preview download uses the provided resource callback=%s", (embedded) => {
	const download = jest.fn();
	const path = new Path("resources/file.pdf");
	const value = {
		path,
		file: new File(["pdf"], "file.pdf"),
		closeModal: jest.fn(),
		downloadResource: embedded ? download : undefined,
	};
	render(
		<TooltipProvider>
			<FilePreviewModalProvider value={value as never}>
				<FilePreviewModalHeader />
			</FilePreviewModalProvider>
		</TooltipProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Download" }));
	expect(download).toHaveBeenCalledTimes(embedded ? 1 : 0);
	expect(downloadResource).toHaveBeenCalledTimes(embedded ? 0 : 1);
	expect(screen.queryByRole("button", { name: "Open in supported app" })).toBeNull();
});

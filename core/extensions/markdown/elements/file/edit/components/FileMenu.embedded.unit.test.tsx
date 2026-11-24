import { ResourceServiceContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import { downloadServiceResource } from "@core-ui/downloadResource";
import { useLegacyAiAvailable } from "@ext/ai/components/useLegacyAiAvailable";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import FileMenu from "./FileMenu";

jest.mock("@core-ui/downloadResource", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: jest.fn(),
	downloadServiceResource: jest.fn(),
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isWeb: true }) }));
jest.mock("@ext/ai/components/useLegacyAiAvailable", () => ({ useLegacyAiAvailable: jest.fn(() => true) }));
jest.mock("@ext/ai/components/Audio/FileTranscription", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Transcribe</button>,
}));
jest.mock("./Menu/Name", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: ({ openInSupportedApp }) => (
		<button onClick={openInSupportedApp} type="button">
			Preview fallback
		</button>
	),
}));

beforeEach(() => jest.clearAllMocks());
test.each([true, false])("file actions respect embedded=%s", async (isEmbedded) => {
	const buffer = Buffer.from("audio bytes");
	const getResource = jest.fn().mockResolvedValue({ buffer });
	render(
		<TooltipProvider>
			<GlassToolbar>
				<ResourceServiceContext.Provider value={{ isEmbedded, getResource } as never}>
					<FileMenu context={{ kind: "file", resourcePath: "resources/clip.mp3" } as never} editor={null} />
				</ResourceServiceContext.Provider>
			</GlassToolbar>
		</TooltipProvider>,
	);
	expect(Boolean(screen.queryByRole("button", { name: "Transcribe" }))).toBe(!isEmbedded);
	expect(useLegacyAiAvailable).toHaveBeenCalledTimes(isEmbedded ? 0 : 1);
	if (isEmbedded) {
		fireEvent.click(screen.getByRole("button", { name: "Preview fallback" }));
		await waitFor(() =>
			expect(downloadServiceResource).toHaveBeenCalledWith(
				expect.objectContaining({ isEmbedded: true }),
				expect.objectContaining({ value: "resources/clip.mp3" }),
			),
		);
	}
});

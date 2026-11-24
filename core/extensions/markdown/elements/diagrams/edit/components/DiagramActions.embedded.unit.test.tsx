import DiagramType from "@core/components/Diagram/DiagramType";
import { ResourceServiceContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import downloadResource, { downloadServiceResource } from "@core-ui/downloadResource";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import DiagramActions from "./DiagramActions";

jest.mock("@core-ui/downloadResource", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: jest.fn(),
	downloadServiceResource: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isTauri: true }) }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: { current: () => ({ path: "workspace" }) },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: { value: { settings: {} } },
}));

beforeEach(() => jest.clearAllMocks());

test.each([true, false])("diagram resource actions respect embedded=%s", async (isEmbedded) => {
	const buffer = Buffer.from("diagram");
	const getResource = jest.fn().mockResolvedValue({ buffer });
	render(
		<TooltipProvider>
			<GlassToolbar>
				<ResourceServiceContext.Provider value={{ isEmbedded, getResource, getBuffer: () => buffer } as never}>
					<DiagramActions
						editor={null}
						hasSignature={false}
						node={
							{ attrs: { src: "resources/diagram.puml", diagramName: DiagramType["plant-uml"] } } as never
						}
						openEditor={jest.fn()}
						setHasSignature={jest.fn()}
						signatureRef={{ current: null }}
					/>
				</ResourceServiceContext.Provider>
			</GlassToolbar>
		</TooltipProvider>,
	);
	expect(Boolean(screen.queryByTestId("show-diagram-in-explorer"))).toBe(!isEmbedded);
	expect(screen.getByTestId("edit-diagram")).toBeTruthy();
	fireEvent.click(screen.getByTestId("download-diagram"));
	if (isEmbedded) {
		await waitFor(() =>
			expect(downloadServiceResource).toHaveBeenCalledWith(
				expect.objectContaining({ getResource }),
				expect.objectContaining({ value: "resources/diagram.puml" }),
			),
		);
		expect(downloadResource).not.toHaveBeenCalled();
	} else expect(downloadResource).toHaveBeenCalledTimes(1);
});

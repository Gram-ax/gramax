import VideoActions from "@ext/markdown/elements/video/edit/components/VideoActions";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const renderActions = (
	path: string,
	upload = { open: jest.fn(), isUploading: false },
	updateAttributes = jest.fn(),
) => {
	render(
		<TooltipProvider>
			<GlassToolbar>
				<VideoActions
					editor={{} as Editor}
					getPos={() => 0}
					hasSignature={false}
					node={{ attrs: { path } } as unknown as Node}
					setHasSignature={jest.fn()}
					signatureRef={{ current: null }}
					updateAttributes={updateAttributes}
					upload={upload}
				/>
			</GlassToolbar>
		</TooltipProvider>,
	);
	return upload;
};

describe("video block toolbar", () => {
	describe("the link field", () => {
		const openLinkField = async () => {
			const trigger = screen.getByRole("button", { name: "editor.video.link" });
			fireEvent.pointerDown(trigger, { button: 0 });
			fireEvent.click(trigger);
			return screen.findByPlaceholderText("https://youtu.be/...");
		};

		test("takes the link on Enter, not on every keystroke", async () => {
			const updateAttributes = jest.fn();
			renderActions("", undefined, updateAttributes);
			const input = await openLinkField();

			for (const value of ["h", "ht", "htt", "http", "https://youtu.be/abc"])
				fireEvent.change(input, { target: { value } });
			expect(updateAttributes).not.toHaveBeenCalled();

			fireEvent.keyDown(input, { key: "Enter" });
			expect(updateAttributes).toHaveBeenCalledTimes(1);
			expect(updateAttributes).toHaveBeenCalledWith({ path: "https://youtu.be/abc" });
		});
	});
});

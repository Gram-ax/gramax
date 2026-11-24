import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import { useLegacyAiAvailable } from "@ext/ai/components/useLegacyAiAvailable";
import { render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import InlineMenuGroup from "./Inline";

jest.mock("@ext/agent/components/hooks/useAgentChatVisibility", () => ({
	useAgentChatVisibility: jest.fn(() => ({ showToggle: true })),
}));
jest.mock("@ext/ai/components/useLegacyAiAvailable", () => ({ useLegacyAiAvailable: jest.fn(() => true) }));
// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
jest.mock("./hooks/useSupportedElements", () => ({ __esModule: true, default: () => ({ isCommentSupported: true }) }));
jest.mock("@ext/agent/components/panel/DiscussInChat", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Discuss</button>,
}));
jest.mock("@ext/ai/components/Buttons/TextPrettify", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Prettify</button>,
}));
jest.mock("@ext/markdown/elements/comment/edit/components/CommentMenuButton", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Comment</button>,
}));
jest.mock("@ext/markdown/elements/fragment-link/edit/components/FragmentLinkMenuButton", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Fragment</button>,
}));
jest.mock("@ext/markdown/elements/link/edit/components/LinkMenuButton", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Link</button>,
}));
jest.mock("@ext/markdown/elements/code/edit/components/CodeMenuButton", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Code</button>,
}));
jest.mock("@ext/markdown/elements/file/edit/components/FileMenuButton", () => ({
	FileMenuButton: () => <button type="button">File</button>,
}));

beforeEach(() => jest.clearAllMocks());
test.each([true, false])("inline actions respect embedded=%s", (isEmbedded) => {
	const editor = { storage: { editorContext: { resourceService: { isEmbedded } } } } as unknown as Editor;
	render(
		<TooltipProvider>
			<GlassToolbar>
				<InlineMenuGroup editor={editor} />
			</GlassToolbar>
		</TooltipProvider>,
	);
	expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(
		isEmbedded ? ["Link", "Code", "File"] : ["Link", "Code", "File", "Fragment", "Discuss", "Comment", "Prettify"],
	);
	expect(useAgentChatVisibility).toHaveBeenCalledTimes(isEmbedded ? 0 : 1);
	expect(useLegacyAiAvailable).toHaveBeenCalledTimes(isEmbedded ? 0 : 1);
});

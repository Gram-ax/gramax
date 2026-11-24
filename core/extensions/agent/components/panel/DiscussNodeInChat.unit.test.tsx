import { fireEvent, render, screen } from "@testing-library/react";
import { Schema } from "@tiptap/pm/model";
import DiscussNodeInChat from "./DiscussNodeInChat";

let mockShowToggle = true;
const mockSetQuote = jest.fn();
const mockSetAgentChatIsOpen = jest.fn();

jest.mock("../hooks/useAgentChatVisibility", () => ({
	useAgentChatVisibility: () => ({ showToggle: mockShowToggle, showBrowserReveal: false }),
}));
jest.mock("../hooks/useAgentOpenCatalogPaths", () => ({
	useAgentOpenCatalogPaths: () => ({ openCatalogName: "docs", openItemPath: "guide/setup.md" }),
}));
jest.mock("../store/ChatStore", () => ({ setQuote: (quote) => mockSetQuote(quote) }));
jest.mock("../store/AgentChatIsOpenStore", () => ({ setAgentChatIsOpen: (open) => mockSetAgentChatIsOpen(open) }));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbarIcon: () => null,
	GlassToolbarToggleButton: ({ onClick, tooltipText }) => (
		<button onClick={onClick} type="button">
			{tooltipText}
		</button>
	),
}));

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		code_block: { group: "block", content: "text*", code: true },
		text: {},
	},
});

const codeBlock = schema.nodes.code_block.create(null, schema.text("const a = 1;\nconsole.log(a);"));

beforeEach(() => {
	mockShowToggle = true;
	mockSetQuote.mockClear();
	mockSetAgentChatIsOpen.mockClear();
});

describe("DiscussNodeInChat", () => {
	test("quotes the whole code block of the open article and opens the chat", () => {
		render(<DiscussNodeInChat node={codeBlock} />);

		fireEvent.click(screen.getByRole("button", { name: "editor.ai.discuss" }));

		expect(mockSetQuote).toHaveBeenCalledWith({
			text: "const a = 1;\nconsole.log(a);",
			catalogName: "docs",
			itemPath: "guide/setup.md",
		});
		expect(mockSetAgentChatIsOpen).toHaveBeenCalledWith(true);
	});

	test("is not shown when the agent chat is unavailable", () => {
		mockShowToggle = false;

		render(<DiscussNodeInChat node={codeBlock} />);

		expect(screen.queryByRole("button")).toBeNull();
	});
});

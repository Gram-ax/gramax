import { ArticleSelectionAskAgent } from "@ext/agent/components/panel/ArticleSelectionAskAgent";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SelectionCommentButton } from "./SelectionCommentButton";

let mockShowAgent = false;
const mockSetQuote = jest.fn();
const mockSetAgentChatIsOpen = jest.fn();

jest.mock("@ext/agent/components/hooks/useAgentChatVisibility", () => ({
	useAgentChatVisibility: () => ({ showToggle: mockShowAgent, showBrowserReveal: false }),
}));
jest.mock("@ext/agent/components/hooks/useAgentOpenCatalogPaths", () => ({
	useAgentOpenCatalogPaths: () => ({ openCatalogName: "docs", openItemPath: "docker.md" }),
}));
jest.mock("@ext/agent/components/store/ChatStore", () => ({
	setQuote: (quote: unknown) => mockSetQuote(quote),
}));
jest.mock("@ext/agent/components/store/AgentChatIsOpenStore", () => ({
	setAgentChatIsOpen: (open: boolean) => mockSetAgentChatIsOpen(open),
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	GlassToolbarIcon: () => null,
	GlassToolbarSeparator: () => null,
	GlassToolbarText: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
	GlassToolbarButton: ({
		children,
		onClick,
		tooltipText,
		"data-testid": testId,
	}: {
		children: React.ReactNode;
		onClick: () => void;
		tooltipText?: string;
		"data-testid"?: string;
	}) => (
		<button data-testid={testId} onClick={onClick} title={tooltipText} type="button">
			{children}
		</button>
	),
}));

const RECT = { top: 120, bottom: 140, left: 50, width: 80, right: 130, height: 20, x: 50, y: 120 };

beforeAll(() => {
	Range.prototype.getClientRects = () => [RECT] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => RECT as DOMRect;
});

const mountPage = (articleHtml: string) => {
	document.body.innerHTML = `<div class="article-body"><article>${articleHtml}</article></div><section id="comments"><p>блок комментариев</p></section>`;
};

const select = (selector: string, from = 0, to?: number) => {
	const text = document.querySelector(selector).firstChild as Text;
	const range = document.createRange();
	range.setStart(text, from);
	range.setEnd(text, to ?? text.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);
	act(() => {
		document.dispatchEvent(new Event("selectionchange"));
	});
};

afterEach(() => {
	mockShowAgent = false;
	jest.clearAllMocks();
	document.body.innerHTML = "";
	window.getSelection().removeAllRanges();
});

describe("SelectionCommentButton", () => {
	test("is not there while nothing is selected", () => {
		mountPage("<p>контейнер слушает порт 8080</p>");

		render(<SelectionCommentButton onComment={jest.fn()} />);

		expect(screen.queryByTestId("selection-comment")).toBeNull();
	});

	test("stands over a selection in the text of the article and hands over its quote on a click", async () => {
		mountPage("<h2>Docker</h2><p>контейнер слушает порт 8080 и ждёт</p>");
		const onComment = jest.fn();
		render(<SelectionCommentButton onComment={onComment} />);

		select("p", 18, 27);
		const button = await screen.findByTestId("selection-comment");
		fireEvent.click(button);

		// The button says what it does in words, next to its icon: no tooltip, no popup in between.
		expect(button.textContent).toBe("article.feedback.quote.comment");
		expect(onComment).toHaveBeenCalledWith({
			text: "порт 8080",
			before: "Dockerконтейнер слушает ",
			after: " и ждёт",
		});
	});

	test("keeps the button and builds the quote from the selection it stood over when a press has taken the selection off before the click", async () => {
		mountPage("<h2>Docker</h2><p>контейнер слушает порт 8080 и ждёт</p>");
		const onComment = jest.fn();
		render(<SelectionCommentButton onComment={onComment} />);
		select("p", 18, 27);
		const button = await screen.findByTestId("selection-comment");

		fireEvent.pointerDown(button);
		window.getSelection().removeAllRanges();
		act(() => {
			document.dispatchEvent(new Event("selectionchange"));
		});
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
		});
		fireEvent.click(screen.getByTestId("selection-comment"));

		expect(onComment).toHaveBeenCalledWith(expect.objectContaining({ text: "порт 8080" }));
		await waitFor(() => expect(screen.queryByTestId("selection-comment")).toBeNull());
	});

	test("lets the button go a second after a press that was not a click", async () => {
		jest.useFakeTimers();
		try {
			mountPage("<p>контейнер слушает порт 8080</p>");
			render(<SelectionCommentButton onComment={jest.fn()} />);
			select("p", 10, 20);
			await act(async () => {
				await jest.advanceTimersByTimeAsync(50);
			});
			fireEvent.pointerDown(screen.getByTestId("selection-comment"));
			window.getSelection().removeAllRanges();
			act(() => {
				document.dispatchEvent(new Event("selectionchange"));
			});

			await act(async () => {
				await jest.advanceTimersByTimeAsync(1100);
			});

			expect(screen.queryByTestId("selection-comment")).toBeNull();
		} finally {
			jest.useRealTimers();
		}
	});

	test.each([
		["two letters", "<p>ab</p>", "p", 0, 2],
		["spaces", "<p>слово     слово</p>", "p", 5, 10],
	])("is not there for a selection of %s", async (_, html, selector, from, to) => {
		mountPage(html);
		render(<SelectionCommentButton onComment={jest.fn()} />);

		select(selector, from, to);

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByTestId("selection-comment")).toBeNull();
	});

	test("is not there for a selection outside the text of the article", async () => {
		mountPage("<p>текст статьи</p>");
		render(<SelectionCommentButton onComment={jest.fn()} />);

		select("#comments p");

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByTestId("selection-comment")).toBeNull();
	});

	test("asks for a shorter fragment instead of the button when the selection is over 1000 characters", async () => {
		mountPage(`<p>${"я".repeat(1001)}</p>`);
		render(<SelectionCommentButton onComment={jest.fn()} />);

		select("p");

		expect(await screen.findByText("article.feedback.quote.too-long")).toBeTruthy();
		expect(screen.queryByTestId("selection-comment")).toBeNull();
	});

	test("goes away when the selection is taken off", async () => {
		mountPage("<p>контейнер слушает порт 8080</p>");
		render(<SelectionCommentButton onComment={jest.fn()} />);
		select("p", 10, 20);
		await screen.findByTestId("selection-comment");

		window.getSelection().removeAllRanges();
		act(() => {
			document.dispatchEvent(new Event("selectionchange"));
		});

		await waitFor(() => expect(screen.queryByTestId("selection-comment")).toBeNull());
	});

	test("shows Ask agent next to Comment in the same toolbar and quotes the article selection into chat", async () => {
		mockShowAgent = true;
		mountPage("<h2>Docker</h2><p>контейнер слушает порт 8080 и ждёт</p>");
		render(
			<>
				<SelectionCommentButton onComment={jest.fn()} />
				<ArticleSelectionAskAgent />
			</>,
		);

		select("p", 18, 27);
		expect(await screen.findByTestId("selection-comment")).toBeTruthy();
		const askButtons = screen.getAllByTestId("selection-ask-agent");
		expect(askButtons).toHaveLength(1);
		expect(askButtons[0].textContent).toBe("agent.ask-agent");
		expect(askButtons[0].getAttribute("title")).toBeNull();

		fireEvent.click(askButtons[0]);

		expect(mockSetQuote).toHaveBeenCalledWith({
			text: "порт 8080",
			catalogName: "docs",
			itemPath: "docker.md",
		});
		expect(mockSetAgentChatIsOpen).toHaveBeenCalledWith(true);
	});

	test("shows standalone Ask agent button when comments are disabled on docportal", async () => {
		mockShowAgent = true;
		mountPage("<p>контейнер слушает порт 8080</p>");
		render(<ArticleSelectionAskAgent />);

		select("p", 18, 27);
		const askButton = await screen.findByTestId("selection-ask-agent");
		fireEvent.click(askButton);

		expect(screen.queryByTestId("selection-comment")).toBeNull();
		expect(mockSetQuote).toHaveBeenCalledWith({
			text: "порт 8080",
			catalogName: "docs",
			itemPath: "docker.md",
		});
		expect(mockSetAgentChatIsOpen).toHaveBeenCalledWith(true);
	});
});

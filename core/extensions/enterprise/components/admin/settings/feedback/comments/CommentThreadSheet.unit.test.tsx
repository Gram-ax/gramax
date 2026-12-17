import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { JSONContent } from "@tiptap/core";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import type { CommentsReportItem, CommentThread } from "../reportTypes";
import { CommentThreadSheet } from "./CommentThreadSheet";

const mockThread = jest.fn();
const mockDelete = jest.fn();
const mockOpenInWeb = jest.fn();
const mockMessages: {
	content: JSONContent[];
	user: { name: string };
	onReply?: () => void;
	onDelete: () => void;
	canDelete: boolean;
}[] = [];

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => mockOpenInWeb,
}));
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ getFeedbackCommentThread: mockThread, deleteFeedbackComment: mockDelete }),
}));
jest.mock("@ext/enterprise/components/admin/ui-kit/SheetComponent", () => ({
	SheetComponent: ({
		isOpen,
		title,
		sheetContent,
		confirmButton,
	}: {
		isOpen: boolean;
		title: ReactNode;
		sheetContent: ReactNode;
		confirmButton?: ReactNode;
	}) => (
		// The sheet of the kit keeps its content on screen while it slides away.
		<div data-open={isOpen} data-testid="sheet">
			<h3>{title}</h3>
			{confirmButton}
			{sheetContent}
		</div>
	),
}));
// The message of the portal discussion; its editor is not what this test is about.
jest.mock("@ext/markdown/elements/comment/edit/components/Popover/CommentMessage", () => ({
	CommentMessage: (props: (typeof mockMessages)[number] & { quote?: ReactNode }) => {
		mockMessages.push(props);
		return (
			<div data-testid="thread-message">
				{props.quote}
				{props.user.name}
			</div>
		);
	},
}));

const at = "2026-11-09T10:00:00.000Z";
const message = (id: string, name: string, text: string) => ({
	id,
	author: { name, color: "abcd1234" },
	text,
	quote: null,
	createdAt: at,
	editedAt: null,
	canEdit: false,
	// GES lets the administrator delete every live message.
	canDelete: true,
});
const THREAD: CommentThread = {
	catalog: "vklady",
	catalogTitle: "Вклады",
	article: "osnovnaya-lineyka/dokhodnyy",
	title: "Доходный",
	titlePath: ["Основная линейка"],
	portalUrl: "https://portal.bank.ru",
	thread: {
		...message("7", "Мария Иванова", "**Не нашла**, где открыть"),
		quote: { text: "открыть вклад", before: "Как ", after: " онлайн" },
		deleted: false,
		processed: null,
		processedAt: null,
		processedBy: null,
		replies: [
			{ ...message("8", "Олег Петров", "Во втором абзаце"), replyTo: null },
			{ ...message("9", "Мария Иванова", "Спасибо"), replyTo: "8" },
		],
	},
};

const ROW: CommentsReportItem = {
	...THREAD,
	id: "7",
	processed: false,
	processedAt: null,
	processedBy: null,
	author: "Мария Иванова",
	mail: "maria@bank.ru",
	text: "Не нашла, где открыть",
	deleted: false,
	replies: 2,
	lastAt: at,
};
const mockChange = jest.fn();
const mockMark = jest.fn();
const panel = (row: CommentsReportItem | null) => (
	<TooltipProvider>
		<CommentThreadSheet onChange={mockChange} onClose={jest.fn()} onMark={mockMark} row={row} />
	</TooltipProvider>
);

const show = async (row = ROW) => {
	const view = render(panel(row));
	await screen.findAllByTestId("thread-message", {}, { timeout: 10_000 });
	return view;
};

beforeEach(() => {
	jest.clearAllMocks();
	mockMessages.length = 0;
	mockThread.mockResolvedValue(THREAD);
});

describe("discussion in the side panel of the comments report", () => {
	test("names the window, puts the way to the portal in the header and the article title under the section titles", async () => {
		await show();

		const heading = screen.getByRole("heading", { level: 3 });
		expect(within(heading).getByText(t("enterprise.admin.feedback.report.comments.title"))).toBeTruthy();
		fireEvent.click(
			within(heading).getByRole("button", { name: t("enterprise.admin.feedback.report.open-article") }),
		);
		expect(mockOpenInWeb).toHaveBeenCalledWith("https://portal.bank.ru/vklady/osnovnaya-lineyka/dokhodnyy");
		expect(screen.getByText("Доходный")).toBeTruthy();
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(screen.getByText("Вклады › Основная линейка")).toBeTruthy();
	});

	test("heads the messages with «Комментарий» under the article, the way a long value of the panel is labeled", async () => {
		await show();

		const label = screen.getByText(t("enterprise.admin.feedback.report.comments.text"));
		const thread = screen.getByTestId("comment-thread");
		expect(label.compareDocumentPosition(thread) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(
			label.compareDocumentPosition(screen.getByText("Доходный")) & Node.DOCUMENT_POSITION_PRECEDING,
		).toBeTruthy();
		expect(within(thread).getAllByTestId("thread-message")).toHaveLength(3);
	});

	test("draws the discussion as the portal does, read-only: formatted text, a preview of a reply to a reply, no «reply»", async () => {
		await show();

		const [main] = mockMessages;
		expect(JSON.stringify(main.content)).toContain('"strong"');
		expect(mockMessages.every((props) => props.onReply === undefined)).toBe(true);
		const [, , replyToReply] = screen.getAllByTestId("thread-message");
		expect(replyToReply.textContent).toContain("Во втором абзаце");
	});

	test("lets the administrator delete the main comment and any reply, then reads the discussion and the report again", async () => {
		mockDelete.mockResolvedValue(true);
		await show();
		expect(mockMessages.slice(0, 3).map((props) => props.canDelete)).toEqual([true, true, true]);

		await act(async () => mockMessages[1].onDelete());

		expect(mockDelete).toHaveBeenCalledWith("8");
		expect(mockThread).toHaveBeenCalledTimes(2);
		expect(mockChange).toHaveBeenCalledTimes(1);
	});

	test("marks the discussion processed from the panel, as the row of the table does", async () => {
		mockMark.mockResolvedValue(true);
		await show();

		await act(async () =>
			screen.getByRole("button", { name: t("article.feedback.comments.not-processed"), pressed: false }).click(),
		);

		expect(mockMark).toHaveBeenCalledWith(true);
	});

	test("opens the quoted fragment on the portal", async () => {
		await show();

		fireEvent.click(screen.getByTestId("anchor-quote"));

		expect(mockOpenInWeb).toHaveBeenCalledWith(expect.stringMatching(/dokhodnyy#:~:text=/));
	});

	test("keeps the discussion on screen while the panel slides away", async () => {
		const { rerender } = await show();

		rerender(panel(null));

		expect(screen.getByTestId("sheet").dataset.open).toBe("false");
		expect(screen.getByTestId("comment-thread")).toBeTruthy();
	});

	test("does not offer the quote as a link while the portal address of the article is unknown", async () => {
		await show({ ...ROW, portalUrl: null });

		expect(screen.getByTestId("anchor-quote").closest("button")).toBeNull();
	});
});

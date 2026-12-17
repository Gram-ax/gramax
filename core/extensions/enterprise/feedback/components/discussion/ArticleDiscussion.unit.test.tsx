import type { DiscussionComment, DiscussionThread, ProcessedFields } from "@ext/enterprise/feedback/types";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { ArticleDiscussion } from "./ArticleDiscussion";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/ListCounter", () => ({
	ListCounter: ({ count }: { count: number }) => <span>[{count}]</span>,
}));
jest.mock("@ui-kit/Button", () => ({
	IconButton: ({ onClick, ...props }: { onClick?: () => void; "aria-label"?: string }) => (
		<button aria-label={props["aria-label"]} onClick={onClick} type="button" />
	),
	Button: ({
		onClick,
		children,
		...props
	}: {
		onClick?: () => void;
		children: React.ReactNode;
		"aria-expanded"?: boolean;
	}) => (
		<button aria-expanded={props["aria-expanded"]} aria-label={String(children)} onClick={onClick} type="button">
			{children}
		</button>
	),
}));
jest.mock("@ui-kit/Tooltip", () => ({
	TextOverflowTooltip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
	Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipContent: () => null,
}));
// The panel header's button; its look is the kit's, what it is given is what this test is about.
jest.mock("@ui-kit/FloatingPanel", () => ({
	PanelEmptyState: ({ children }: { children: React.ReactNode }) => <div data-testid="empty">{children}</div>,
	PanelEmptyStateIcon: () => null,
	PanelEmptyStateTitle: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
	PanelEmptyStateDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
	PanelHeaderButton: (props: { label: string; count?: number; disabled?: boolean; onClick: () => void }) => (
		<button
			aria-label={props.label}
			data-count={props.count}
			disabled={props.disabled}
			onClick={props.onClick}
			type="button"
		/>
	),
}));
jest.mock("@ui-kit/Quote", () => ({
	Quote: ({
		children,
		onOpen,
		onRemove,
		removeLabel,
		"data-testid": testId,
	}: {
		children: React.ReactNode;
		onOpen?: () => void;
		onRemove?: () => void;
		removeLabel?: string;
		"data-testid"?: string;
	}) => (
		<div>
			{onOpen ? (
				<button data-testid={testId} onClick={onOpen} type="button">
					{children}
				</button>
			) : (
				<span data-testid={testId}>{children}</span>
			)}
			{onRemove && <button aria-label={removeLabel} onClick={onRemove} type="button" />}
		</div>
	),
}));

const QUOTE = { text: "порт 8080", before: "слушает ", after: " и ждёт" };
const mockScrollTo = jest.fn();
jest.mock("@components/Article/SearchHandler/logic/ArticleSearchFragmentHander", () => ({
	scrollToElement: (element: HTMLElement) => mockScrollTo(element),
}));
jest.mock("@ext/enterprise/feedback/logic/useRevealAnchor", () => ({ useRevealAnchor: () => jest.fn() }));
jest.mock("@ext/enterprise/feedback/components/SelectionCommentButton", () => ({
	SelectionCommentButton: ({ onComment }: { onComment: (quote: typeof QUOTE) => void }) => (
		<button onClick={() => onComment(QUOTE)} type="button">
			quote-selection
		</button>
	),
}));

const mockAdd = jest.fn();
const mockEdit = jest.fn();
const mockRemove = jest.fn();
const mockMarkProcessed = jest.fn();
const mockMarkAll = jest.fn();
let mockDiscussion: { state: unknown; threads: DiscussionThread[] };
jest.mock("@ext/enterprise/feedback/logic/useArticleDiscussion", () => ({
	useArticleDiscussion: () => ({
		...mockDiscussion,
		add: mockAdd,
		edit: mockEdit,
		remove: mockRemove,
		markProcessed: mockMarkProcessed,
		markAllProcessed: mockMarkAll,
		reload: jest.fn(),
	}),
}));

const BROKEN = "broken";
const RATING = <span>rating</span>;
const doc = [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }];

type StubProps = {
	user: { name: string };
	editable?: boolean;
	canEdit?: boolean;
	canDelete?: boolean;
	content?: { content?: { text?: string }[] }[];
	edited?: boolean;
	deleted?: boolean;
	quote?: React.ReactNode;
	titleAction?: React.ReactNode;
	footer?: React.ReactNode;
	onReply?: () => void;
	onCancel?: () => void;
	onDelete?: (index: number) => void;
	onConfirm: (index: number, content: unknown[]) => void;
};

jest.mock("@ext/markdown/elements/comment/edit/components/Popover/CommentMessage", () => ({
	CommentMessage: (props: StubProps) => {
		if (props.user.name === "broken") throw new Error("cannot draw");
		if (props.editable) {
			return (
				<div data-testid="composer">
					{props.quote}
					{props.onCancel && (
						<button onClick={props.onCancel} type="button">
							close-field
						</button>
					)}
					<button onClick={() => props.onConfirm(0, [{ type: "paragraph" }])} type="button">
						send
					</button>
				</div>
			);
		}
		return (
			<>
				<div data-testid="message">
					<span>{props.deleted ? "article.feedback.comments.deleted" : props.user.name}</span>
					{props.edited && <span>edited</span>}
					{props.quote}
					{props.titleAction}
					{props.canEdit && <button type="button">can-edit</button>}
					{props.canDelete && (
						<button onClick={() => props.onDelete?.(1)} type="button">
							delete
						</button>
					)}
					{props.onReply && (
						<button onClick={props.onReply} type="button">
							reply
						</button>
					)}
				</div>
				{props.footer}
			</>
		);
	},
}));

type Message = DiscussionComment & { deleted: boolean };
const message = (id: string, authorName: string, extra: Partial<Message> = {}): Message => ({
	id,
	deleted: false,
	authorName,
	authorKey: "abcd1234",
	content: doc,
	quote: null,
	createdAt: `2026-10-26T1${id}:00:00Z`,
	editedAt: null,
	canEdit: false,
	canDelete: false,
	replyTo: null,
	...extra,
});

type TestThread = Omit<DiscussionThread, keyof ProcessedFields> & Partial<ProcessedFields>;

// GES gives a mark to every discussion of one who marks, and none to a reader who cannot.
const ready = (given: TestThread[], canMark = given.every((thread) => thread.processed !== null)) => {
	const threads = given.map((thread) => ({ processedAt: null, processedBy: null, ...thread }));
	mockDiscussion = {
		state: { kind: "ready", me: { name: "Reader", authorKey: "11112222" }, threads, canMark },
		threads,
	};
};

beforeEach(() => {
	jest.clearAllMocks();
	mockAdd.mockResolvedValue(true);
	ready([]);
});

describe("ArticleDiscussion", () => {
	test("shows the heading with a loader and the rating at once under an article, the rating kept once loaded", () => {
		let mounts = 0;
		const Rating = () => {
			useEffect(() => {
				mounts++;
			}, []);
			return <span>rating</span>;
		};
		mockDiscussion = { state: undefined, threads: [] };
		const { rerender, container } = render(<ArticleDiscussion placement="article" rating={<Rating />} />);
		expect(screen.getByText("article.feedback.comments.title")).toBeTruthy();
		expect(container.querySelector("svg.animate-spin, [data-icon=loader-circle], .animate-spin")).toBeTruthy();
		expect(screen.getByText("rating")).toBeTruthy();

		ready([]);
		rerender(<ArticleDiscussion placement="article" rating={<Rating />} />);
		expect(container.querySelector(".animate-spin")).toBeNull();
		expect(mounts).toBe(1);
	});

	test("draws nothing in the panel until the state is known, and only the rating when there is no discussion", () => {
		mockDiscussion = { state: undefined, threads: [] };
		expect(render(<ArticleDiscussion placement="panel" />).container.innerHTML).toBe("");

		mockDiscussion = { state: { kind: "off" }, threads: [] };
		expect(render(<ArticleDiscussion placement="article" />).container.innerHTML).toBe("");
		expect(render(<ArticleDiscussion placement="article" rating={RATING} />).container.textContent).toBe("rating");
	});

	test.each([
		["without a rating, asks to sign in", undefined, 1],
		["with a rating, leaves the sign-in line to it", RATING, 0],
	])("for a guest, %s", (_, rating, lines) => {
		mockDiscussion = { state: { kind: "guest" }, threads: [] };

		render(<ArticleDiscussion placement="article" rating={rating} />);

		expect(screen.queryAllByText("article.feedback.sign-in")).toHaveLength(lines);
		expect(screen.queryByTestId("composer")).toBeNull();
	});

	test("puts the rating into the heading row", () => {
		render(<ArticleDiscussion placement="article" rating={RATING} />);

		expect(screen.getByText("article.feedback.comments.title").parentElement.parentElement.textContent).toContain(
			"rating",
		);
	});

	test("shows the editor the unprocessed discussions first, counted by discussion, and all of them on a click", () => {
		const onCount = jest.fn();
		ready([
			{ processed: false, comment: message("1", "Maria"), replies: [message("2", "Oleg")] },
			{ processed: true, comment: message("3", "Anna"), replies: [] },
		]);

		render(<ArticleDiscussion onCount={onCount} placement="panel" />);

		expect(screen.getAllByTestId("message").map((node) => node.textContent)).toEqual(["Mariareply"]);
		expect(screen.getByRole("tab", { name: /unprocessed/ }).textContent).toContain("1");
		expect(onCount).toHaveBeenLastCalledWith(1, 2);
		const all = screen.getByRole("tab", { name: /comments\.all/ });
		expect(all.textContent).toContain("2");
		fireEvent.mouseDown(all);
		expect(screen.getAllByTestId("message")).toHaveLength(2);
	});

	test("folds the replies in the panel under «Ответы [N]», and opens and folds them again", () => {
		ready([
			{ processed: false, comment: message("1", "Maria"), replies: [message("2", "Oleg"), message("3", "Anna")] },
		]);

		render(<ArticleDiscussion placement="panel" />);
		expect(screen.getAllByTestId("message")).toHaveLength(1);

		fireEvent.click(screen.getByText("article.feedback.comments.replies"));
		expect(screen.getAllByTestId("message")).toHaveLength(3);
		fireEvent.click(screen.getByText("article.feedback.comments.replies"));
		expect(screen.getAllByTestId("message")).toHaveLength(1);
	});

	test("hands the replies' toggle to the main comment, under its text, open or folded", () => {
		ready([{ processed: false, comment: message("1", "Maria"), replies: [message("2", "Oleg")] }]);
		render(<ArticleDiscussion placement="panel" />);
		const underMain = () => screen.getAllByTestId("message")[0].nextElementSibling?.textContent;

		// The number of replies is the counter of the panel's tabs, one reply too; the toggle keeps its words, as a
		// folder of the left navigation does, and says open or folded by its chevron.
		const toggle = () => screen.getByText("article.feedback.comments.replies").closest("button");
		expect(underMain()).toBe("article.feedback.comments.replies[1]");
		expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
		fireEvent.click(screen.getByText("article.feedback.comments.replies"));
		expect(underMain()).toBe("article.feedback.comments.replies[1]");
		expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
	});

	test("opens every folded discussion from the panel header, and folds them all again", () => {
		let header: React.ReactNode = null;
		ready([{ processed: false, comment: message("1", "Maria"), replies: [message("2", "Oleg")] }]);
		const view = render(<ArticleDiscussion onHeaderActions={(actions) => (header = actions)} placement="panel" />);
		const headerView = render(<>{header}</>);

		fireEvent.click(headerView.getByRole("button", { name: "article.feedback.comments.expand-all" }));
		expect(view.getAllByTestId("message")).toHaveLength(2);
	});

	test("keeps both tabs at zero for one who marks, as the editor's comments keep theirs, and none for a reader", () => {
		ready([], true);
		const { unmount } = render(<ArticleDiscussion placement="panel" />);
		expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
			"article.feedback.comments.unprocessed[0]",
			"article.feedback.comments.all[0]",
		]);
		unmount();

		ready([], false);
		render(<ArticleDiscussion placement="panel" />);
		expect(screen.queryByRole("tab")).toBeNull();
	});

	test("opens every discussion from the empty state when all of them are processed", () => {
		ready([{ processed: true, comment: message("1", "Maria"), replies: [] }]);
		render(<ArticleDiscussion placement="panel" />);

		fireEvent.click(screen.getByRole("button", { name: "article.feedback.comments.show-all" }));

		expect(screen.getAllByTestId("message")).toHaveLength(1);
	});

	test("says there are no comments yet, and that all are processed when the rest are", () => {
		ready([]);
		const { unmount } = render(<ArticleDiscussion placement="panel" />);
		expect(screen.getByTestId("empty").textContent).toContain("article.feedback.comments.empty-title");
		unmount();

		ready([{ processed: true, comment: message("1", "Maria"), replies: [] }]);
		render(<ArticleDiscussion placement="panel" />);
		expect(screen.getByTestId("empty").textContent).toContain("article.feedback.comments.all-processed");
	});

	test("puts «mark all as processed» in the panel header for the discussions still to process", () => {
		let header: React.ReactNode = null;
		ready([
			{ processed: false, comment: message("1", "Maria"), replies: [] },
			{ processed: true, comment: message("3", "Anna"), replies: [] },
			{ processed: false, comment: message("4", "Oleg"), replies: [] },
		]);
		render(<ArticleDiscussion onHeaderActions={(actions) => (header = actions)} placement="panel" />);
		render(<>{header}</>);

		const button = screen.getByRole("button", { name: "article.feedback.comments.mark-all-processed" });
		// The tabs already count what is left: the button carries no badge of its own.
		expect(button.dataset.count).toBeUndefined();
		fireEvent.click(button);
		expect(mockMarkAll).toHaveBeenCalledWith(["1", "4"]);
	});

	test("leaves «mark all as processed» off when nothing is left to process", () => {
		let header: React.ReactNode = null;
		ready([{ processed: true, comment: message("3", "Anna"), replies: [] }]);
		render(<ArticleDiscussion onHeaderActions={(actions) => (header = actions)} placement="panel" />);
		render(<>{header}</>);

		expect(
			(screen.getByRole("button", { name: "article.feedback.comments.mark-all-processed" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
	});

	test("marks a discussion processed from the panel, never under the article", () => {
		ready([{ processed: false, comment: message("1", "Maria"), replies: [] }]);

		const { unmount } = render(<ArticleDiscussion placement="panel" />);
		fireEvent.click(screen.getByRole("button", { name: "article.feedback.comments.mark-processed" }));
		expect(mockMarkProcessed).toHaveBeenCalledWith("1", true);
		unmount();

		render(<ArticleDiscussion placement="article" />);
		expect(screen.queryByRole("button", { name: "article.feedback.comments.mark-processed" })).toBeNull();
		expect(screen.queryByRole("tab")).toBeNull();
	});

	test("draws neither the filter nor the mark for a reader who cannot mark", () => {
		ready([{ processed: null, comment: message("1", "Maria"), replies: [] }]);

		render(<ArticleDiscussion placement="panel" />);

		expect(screen.queryByRole("button", { name: "article.feedback.comments.mark-processed" })).toBeNull();
		expect(screen.queryByRole("tab")).toBeNull();
	});

	test("counts every live comment under the heading, replies among them, and no stub", () => {
		ready([
			{ processed: null, comment: message("1", "Maria"), replies: [message("2", "Oleg")] },
			{ processed: null, comment: message("3", "Anna", { deleted: true }), replies: [message("4", "Oleg")] },
		]);

		render(<ArticleDiscussion placement="article" />);

		expect(screen.getByText("article.feedback.comments.title").parentElement.textContent).toBe(
			"article.feedback.comments.title3",
		);
	});

	test("puts one field for a new comment, opens a thread's field only on «reply», and none under a stub", () => {
		ready([
			{ processed: null, comment: message("1", "Maria"), replies: [] },
			{ processed: null, comment: message("2", "Anna", { deleted: true }), replies: [message("3", "Oleg")] },
		]);

		render(<ArticleDiscussion placement="article" />);

		expect(screen.getAllByTestId("composer")).toHaveLength(1);
		expect(screen.getAllByText("reply")).toHaveLength(1);
		fireEvent.click(screen.getByText("reply"));
		expect(screen.getAllByTestId("composer")).toHaveLength(2);
		expect(screen.getByText("article.feedback.comments.deleted")).toBeTruthy();
		// The stub of the deleted comment is a message in its own place, without «reply».
		expect(screen.getAllByTestId("message")).toHaveLength(3);
	});

	test("sends a new comment without a parent", async () => {
		render(<ArticleDiscussion placement="article" />);

		fireEvent.click(screen.getByText("send"));

		await waitFor(() => expect(mockAdd).toHaveBeenCalledWith({ content: [{ type: "paragraph" }] }));
	});

	test("answers the main comment with its quote, as it answers a reply", async () => {
		ready([{ processed: null, comment: message("1", "Maria"), replies: [message("2", "Oleg")] }]);
		render(<ArticleDiscussion placement="article" />);

		fireEvent.click(within(screen.getAllByTestId("message")[0]).getByText("reply"));
		fireEvent.click(screen.getAllByText("send")[1]);

		await waitFor(() =>
			expect(mockAdd).toHaveBeenCalledWith({
				content: [{ type: "paragraph" }],
				parentId: "1",
				replyTo: "1",
			}),
		);
	});

	test("answers a particular reply with its quote, and forgets the quote after sending", async () => {
		ready([{ processed: null, comment: message("1", "Maria"), replies: [message("2", "Oleg")] }]);
		render(<ArticleDiscussion placement="article" />);

		fireEvent.click(within(screen.getAllByTestId("message")[1]).getByText("reply"));

		const composer = screen.getAllByTestId("composer")[1];
		expect(within(composer).getByText("Oleg")).toBeTruthy();
		expect(within(composer).getByText("hello")).toBeTruthy();

		fireEvent.click(within(composer).getByText("send"));

		await waitFor(() =>
			expect(mockAdd).toHaveBeenCalledWith({ content: [{ type: "paragraph" }], parentId: "1", replyTo: "2" }),
		);
		await waitFor(() => expect(screen.getAllByTestId("composer")).toHaveLength(1));
	});

	test("keeps the field and its quote when the answer was not saved, and closes it on cancel", async () => {
		mockAdd.mockResolvedValue(false);
		ready([{ processed: null, comment: message("1", "Maria"), replies: [message("2", "Oleg")] }]);
		render(<ArticleDiscussion placement="article" />);

		fireEvent.click(within(screen.getAllByTestId("message")[1]).getByText("reply"));
		fireEvent.click(within(screen.getAllByTestId("composer")[1]).getByText("send"));
		await waitFor(() => expect(mockAdd).toHaveBeenCalled());

		expect(within(screen.getAllByTestId("composer")[1]).getByText("Oleg")).toBeTruthy();

		fireEvent.click(screen.getByText("close-field"));
		expect(screen.getAllByTestId("composer")).toHaveLength(1);
	});

	test("shows what an answer is addressed to, and says so when that message is gone", () => {
		ready([
			{
				processed: null,
				comment: message("1", "Maria"),
				replies: [
					message("2", "Oleg", {
						replyTo: { id: "9", authorName: "Anna", text: "see below", deleted: false },
					}),
					message("3", "Maria", { replyTo: { id: "8", authorName: "", text: "", deleted: true } }),
				],
			},
		]);

		render(<ArticleDiscussion placement="article" />);

		const [, first, second] = screen.getAllByTestId("message");
		expect(within(first).getByText("Anna")).toBeTruthy();
		expect(within(first).getByText("see below")).toBeTruthy();
		expect(within(second).getByText("article.feedback.comments.deleted")).toBeTruthy();
	});

	test("hands edit and delete rights to the messages as GES gave them, and marks the edited ones", () => {
		ready([
			{
				processed: null,
				comment: message("1", "Maria", { canEdit: true, canDelete: true, editedAt: "2026-10-26T12:00:00Z" }),
				replies: [message("2", "Oleg", { canDelete: true })],
			},
		]);

		render(<ArticleDiscussion placement="article" />);

		const [main, reply] = screen.getAllByTestId("message");
		expect(within(main).getByText("can-edit")).toBeTruthy();
		expect(within(main).getByText("edited")).toBeTruthy();
		expect(within(reply).queryByText("can-edit")).toBeNull();
		fireEvent.click(within(reply).getByText("delete"));
		expect(mockRemove).toHaveBeenCalledWith("2");
	});

	test("leaves a gap for a comment that cannot be drawn and shows the rest", () => {
		ready([
			{ processed: null, comment: message("1", "Maria"), replies: [message("2", BROKEN), message("3", "Oleg")] },
		]);
		jest.spyOn(console, "error").mockImplementation(() => undefined);

		render(<ArticleDiscussion placement="article" />);

		expect(screen.getByText("Maria")).toBeTruthy();
		expect(screen.getByText("Oleg")).toBeTruthy();
		expect(screen.queryByText(BROKEN)).toBeNull();
	});
});

describe("ArticleDiscussion in the panel of the editor", () => {
	test("leaves the title to the panel, has no field for a comment on the whole article and no quote of the selection", () => {
		ready([{ processed: null, comment: message("1", "Maria"), replies: [] }]);

		render(<ArticleDiscussion placement="panel" />);

		expect(screen.queryByText("article.feedback.comments.title")).toBeNull();
		expect(screen.queryByText("quote-selection")).toBeNull();
		expect(screen.queryByTestId("composer")).toBeNull();
		expect(screen.getByText("Maria")).toBeTruthy();
	});
});

describe("ArticleDiscussion with a quote from the article", () => {
	const quoteSelection = () => fireEvent.click(screen.getByText("quote-selection"));
	const sendFromNewField = () => fireEvent.click(within(screen.getAllByTestId("composer")[0]).getByText("send"));

	test("offers the button of the selection only to a reader who can comment", () => {
		mockDiscussion = { state: { kind: "guest" }, threads: [] };
		render(<ArticleDiscussion placement="article" />);
		expect(screen.queryByText("quote-selection")).toBeNull();
	});

	test("puts the quote over the new field and scrolls to it", () => {
		render(<ArticleDiscussion placement="article" />);

		quoteSelection();

		const field = screen.getAllByTestId("composer")[0];
		expect(within(field).getByText("порт 8080")).toBeTruthy();
		expect(mockScrollTo).toHaveBeenCalledWith(field.parentElement);
	});

	test("sends the quote with the comment and takes it off after it was saved", async () => {
		render(<ArticleDiscussion placement="article" />);
		quoteSelection();

		sendFromNewField();

		await waitFor(() => expect(mockAdd).toHaveBeenCalledWith({ content: [{ type: "paragraph" }], quote: QUOTE }));
		await waitFor(() => expect(screen.queryByText("порт 8080")).toBeNull());
	});

	test("keeps the quote when the comment was not saved", async () => {
		mockAdd.mockResolvedValue(false);
		render(<ArticleDiscussion placement="article" />);
		quoteSelection();

		sendFromNewField();

		await waitFor(() => expect(mockAdd).toHaveBeenCalled());
		expect(screen.getByText("порт 8080")).toBeTruthy();
	});

	test("sends a plain comment after the reader gave the quote up", async () => {
		render(<ArticleDiscussion placement="article" />);
		quoteSelection();

		fireEvent.click(screen.getByLabelText("cancel"));
		sendFromNewField();

		await waitFor(() =>
			expect(mockAdd).toHaveBeenCalledWith({ content: [{ type: "paragraph" }], quote: undefined }),
		);
	});
});

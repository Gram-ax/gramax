import type { DiscussionComment, DiscussionThread } from "@ext/enterprise/feedback/types";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { DiscussionThreadView } from "./DiscussionThreadView";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Button", () => ({
	Button: ({
		onClick,
		children,
		...props
	}: {
		onClick?: () => void;
		children?: React.ReactNode;
		"aria-expanded"?: boolean;
	}) => (
		<button aria-expanded={props["aria-expanded"]} onClick={onClick} type="button">
			{children}
		</button>
	),
	IconButton: ({ onClick, ...props }: { onClick?: () => void; "aria-label"?: string }) => (
		<button aria-label={props["aria-label"]} onClick={onClick} type="button" />
	),
}));
jest.mock("@ui-kit/Tooltip", () => ({
	TextOverflowTooltip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
jest.mock("@ui-kit/ListCounter", () => ({
	ListCounter: ({ count }: { count: number }) => <span>[{count}]</span>,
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
				<span data-testid={testId ?? "quote-text"}>{children}</span>
			)}
			{onRemove && <button aria-label={removeLabel} onClick={onRemove} type="button" />}
		</div>
	),
}));

type StubProps = {
	user: { name: string };
	editable?: boolean;
	deleted?: boolean;
	placeholder?: string;
	autofocus?: unknown;
	quote?: React.ReactNode;
	footer?: React.ReactNode;
	titleAction?: React.ReactNode;
	unread?: boolean;
	onReply?: () => void;
	onConfirm?: (index: number, content: unknown[]) => unknown;
	content?: { content?: { text?: string }[] }[];
};

// Like the real input: every message has an editor, and only the one that can be typed in takes focus.
jest.mock("@ext/markdown/elements/comment/edit/components/Popover/CommentMessage", () => ({
	CommentMessage: (props: StubProps) => (
		<div data-testid={props.editable ? "composer" : "message"}>
			<span>{props.user.name}</span>
			{props.titleAction}
			{props.deleted && <span data-testid="deleted" />}
			{props.unread && <span data-testid="unread" />}
			{props.quote}
			{props.onReply && (
				<button onClick={props.onReply} type="button">
					reply
				</button>
			)}
			{props.editable && (
				<button onClick={() => props.onConfirm?.(0, [])} type="button">
					send
				</button>
			)}
			{props.editable ? (
				<input
					aria-label={props.placeholder}
					autoFocus={Boolean(props.autofocus)}
					data-testid="comment-editor"
				/>
			) : (
				<div data-testid="comment-editor">
					{props.content?.map((block) => block.content?.map((part) => part.text).join("")).join(" ")}
				</div>
			)}
			{props.footer}
		</div>
	),
}));

const doc = [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }];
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

const me = { name: "Reader", authorKey: "11112222" };
const discussion = { add: jest.fn().mockResolvedValue(true), edit: jest.fn(), remove: jest.fn() };
const view = (thread: DiscussionThread) => (
	<DiscussionThreadView onOpenAnchor={jest.fn()} reader={{ me, discussion }} thread={thread} />
);

describe("DiscussionThreadView", () => {
	test("only reads a discussion nobody replies in: no «reply» on any message", () => {
		render(
			<DiscussionThreadView
				onOpenAnchor={jest.fn()}
				thread={{
					processed: null,
					processedAt: null,
					processedBy: null,
					comment: message("1", "Maria"),
					replies: [message("2", "Oleg")],
				}}
			/>,
		);

		expect(screen.getAllByTestId("message")).toHaveLength(2);
		expect(screen.queryByRole("button", { name: "reply" })).toBeNull();
	});

	test("has no field for an answer until «reply» is pressed", () => {
		render(
			view({
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: message("1", "Maria"),
				replies: [message("2", "Oleg")],
			}),
		);

		expect(screen.queryByTestId("composer")).toBeNull();
	});

	test("opens the field for the answer with the cursor in it, not in a message that cannot be typed in", async () => {
		render(
			view({
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: message("1", "Maria"),
				replies: [message("2", "Oleg")],
			}),
		);

		fireEvent.click(within(screen.getAllByTestId("message")[1]).getByText("reply"));

		const editor = within(screen.getByTestId("composer")).getByTestId("comment-editor");
		await waitFor(() => expect(document.activeElement).toBe(editor));
	});

	test("asks for an answer in the field under the discussion", () => {
		render(
			view({
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: message("1", "Maria"),
				replies: [],
			}),
		);
		fireEvent.click(screen.getByText("reply"));

		expect(within(screen.getByTestId("composer")).getByTestId("comment-editor").getAttribute("aria-label")).toBe(
			"article.feedback.comments.reply",
		);
	});

	test("keeps a deleted comment in the message's own place and offers no answer under it", () => {
		render(
			view({
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: message("1", "Maria", { deleted: true }),
				replies: [message("2", "Oleg")],
			}),
		);

		const [root, reply] = screen.getAllByTestId("message");
		expect(root.querySelector("[data-testid=deleted]")).not.toBeNull();
		expect(reply.querySelector("[data-testid=deleted]")).toBeNull();
		expect(screen.queryByText("reply")).toBeNull();
		expect(screen.queryByTestId("composer")).toBeNull();
	});

	describe("the menu that deletes the replies of a deleted comment", () => {
		const deletedThread = (...replies: Message[]) => (
			<DiscussionThreadView
				onRemoveThread={jest.fn()}
				reader={{ me, discussion }}
				thread={{
					processed: null,
					processedAt: null,
					processedBy: null,
					comment: message("1", "Maria", { deleted: true }),
					replies,
				}}
			/>
		);

		test("is offered to whoever may delete every reply", () => {
			render(deletedThread(message("2", "Oleg", { canDelete: true }), message("3", "Ivan", { canDelete: true })));

			expect(screen.queryByLabelText("actions")).not.toBeNull();
		});

		test("is not offered when one of the replies is not the reader's to delete", () => {
			render(deletedThread(message("2", "Oleg", { canDelete: true }), message("3", "Ivan")));

			expect(screen.queryByLabelText("actions")).toBeNull();
		});
	});

	test("lets the quote go when the message it points to is gone from the list", () => {
		const thread = {
			processed: null,
			processedAt: null,
			processedBy: null,
			comment: message("1", "Maria"),
			replies: [message("2", "Oleg")],
		};
		const { rerender } = render(view(thread));
		fireEvent.click(within(screen.getAllByTestId("message")[1]).getByText("reply"));
		expect(within(screen.getByTestId("composer")).getByText("Oleg")).toBeTruthy();

		rerender(view({ ...thread, replies: [] }));

		expect(within(screen.getByTestId("composer")).queryByText("Oleg")).toBeNull();
	});

	test("quotes the message that is answered", async () => {
		const thread = {
			processed: null,
			processedAt: null,
			processedBy: null,
			comment: message("1", "Maria"),
			replies: [message("2", "Oleg"), message("3", "Anna")],
		};
		render(view(thread));

		fireEvent.click(within(screen.getAllByTestId("message")[2]).getByText("reply"));

		expect(within(screen.getByTestId("composer")).getByText("Anna")).toBeTruthy();
	});

	test("quotes the root comment when it is answered, the way a reply is quoted", () => {
		render(
			view({
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: message("1", "Maria"),
				replies: [message("2", "Oleg")],
			}),
		);

		fireEvent.click(within(screen.getAllByTestId("message")[0]).getByText("reply"));

		expect(within(screen.getByTestId("composer")).getByText("Maria")).toBeTruthy();
	});

	describe("folded replies", () => {
		const Folding = ({ thread }: { thread: DiscussionThread }) => {
			const [collapsed, setCollapsed] = useState(true);
			return (
				<DiscussionThreadView
					collapsed={collapsed}
					layout="panel"
					onToggleReplies={() => setCollapsed((was) => !was)}
					reader={{ me, discussion }}
					thread={thread}
				/>
			);
		};
		const thread = {
			processed: null,
			processedAt: null,
			processedBy: null,
			comment: message("1", "Maria"),
			replies: [message("2", "Oleg")],
		};

		test("unfolds the replies for good when «reply» opens the field, and keeps «hide» on screen", async () => {
			render(<Folding thread={thread} />);
			expect(screen.queryByText("Oleg")).toBeNull();

			fireEvent.click(screen.getAllByText("reply")[0]);
			expect(screen.getByText("Oleg")).toBeTruthy();
			expect(
				screen.getByText("article.feedback.comments.replies").closest("button")?.getAttribute("aria-expanded"),
			).toBe("true");

			await act(async () => screen.getByText("send").click());
			expect(screen.queryByTestId("composer")).toBeNull();
			expect(screen.getByText("Oleg")).toBeTruthy();
		});

		test("folds the replies and the open field together on «hide»", () => {
			render(<Folding thread={thread} />);
			fireEvent.click(screen.getAllByText("reply")[0]);

			fireEvent.click(screen.getByText("article.feedback.comments.replies"));

			expect(screen.queryByText("Oleg")).toBeNull();
			expect(screen.queryByTestId("composer")).toBeNull();
		});
	});

	describe("a reply quotes the fragment selected in the message it answers", () => {
		const said = (text: string) => [{ type: "paragraph", content: [{ type: "text", text }] }];
		const thread = {
			processed: null,
			processedAt: null,
			processedBy: null,
			comment: message("1", "Maria", { content: said("Ставка на 12 месяцев ниже") }),
			replies: [
				message("2", "Oleg", { content: said("Для пенсионеров ставка выше") }),
				message("3", "Anna", {
					content: said("Для всех вкладчиков одна"),
					replyTo: { id: "2", authorName: "Oleg", text: "", deleted: false },
				}),
			],
		};
		const select = (index: number, fragment: string) => {
			const text = within(screen.getAllByTestId("message")[index]).getByTestId("comment-editor").firstChild;
			const start = text.textContent.indexOf(fragment);
			const range = document.createRange();
			range.setStart(text, start);
			range.setEnd(text, start + fragment.length);
			window.getSelection().removeAllRanges();
			window.getSelection().addRange(range);
		};
		const reply = (index: number) => {
			const button = within(screen.getAllByTestId("message")[index]).getByText("reply");
			fireEvent.pointerDown(button);
			fireEvent.click(button);
		};
		const quoted = () => within(screen.getByTestId("composer")).getByTestId("quote-text").textContent;

		beforeEach(() => {
			window.getSelection().removeAllRanges();
			discussion.add.mockClear();
		});

		test.each([
			["the root", 0, "Ставка на 12", "ниже"],
			["a reply", 1, "пенсионеров", "выше"],
			["a reply to a reply", 2, "всех вкладчиков", "одна"],
		])("in %s, and sends the fragment with the answer", async (_, index, fragment, rest) => {
			render(view(thread));
			select(index, fragment);

			reply(index);
			expect(quoted()).toContain(fragment);
			expect(quoted()).not.toContain(rest);
			await act(async () => screen.getByText("send").click());

			expect(discussion.add).toHaveBeenCalledWith(
				expect.objectContaining({ quote: expect.objectContaining({ text: fragment }) }),
			);
		});

		test("quotes the whole message when the selection is in another one", () => {
			render(view(thread));
			select(0, "Ставка на 12");

			reply(1);

			expect(quoted()).toContain("Для пенсионеров ставка выше");
		});

		test("shows a sent reply with the fragment it quotes", () => {
			const quote = { text: "пенсионеров", before: "Для ", after: " ставка выше" };
			render(view({ ...thread, replies: [thread.replies[0], { ...thread.replies[1], quote }] }));

			expect(within(screen.getAllByTestId("message")[2]).getByTestId("quote-text").textContent).toContain(
				"пенсионеров",
			);
		});
	});

	test("marks each message newer than the last mark as unread, as the notification center marks one, and no other", () => {
		render(
			view({
				processed: false,
				// The replies came at 12:00 and 13:00: the mark of 12:30 has seen the first of them only.
				processedAt: "2026-10-26T12:30:00Z",
				processedBy: { name: "Anna" },
				comment: message("1", "Maria"),
				replies: [message("2", "Oleg"), message("3", "Ivan")],
			}),
		);

		const unread = screen
			.getAllByTestId("message")
			.map((node) => Boolean(node.querySelector("[data-testid=unread]")));
		expect(unread).toEqual([false, false, true]);
	});

	test("marks nothing as unread without a mark", () => {
		render(
			view({
				processed: null,
				processedAt: null,
				processedBy: null,
				comment: message("1", "Maria"),
				replies: [message("2", "Oleg")],
			}),
		);

		expect(screen.queryByTestId("unread")).toBeNull();
	});
});

import { act, fireEvent, render as renderPlain, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";
import { CommentMessage } from "./CommentMessage";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@components/Atoms/Date", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => <time />,
}));
jest.mock("@ext/agent/components/AgentMessageIndicator", () => ({ AgentMessageIndicator: () => null }));
const mockInput = jest.fn();
jest.mock("./CommentInput", () => ({
	CommentInput: (props: object) => {
		mockInput(props);
		return <div data-testid="input" />;
	},
}));
const mockActions = jest.fn();
jest.mock("./CommentTitleActions", () => ({
	CommentTitleActions: (props: object) => {
		mockActions(props);
		return null;
	},
}));

const render = (ui: ReactElement) => renderPlain(<TooltipProvider>{ui}</TooltipProvider>);

const user = { mail: "", name: "Maria" };
const hover = async (element: HTMLElement) => {
	fireEvent.pointerMove(element, { pointerType: "mouse" });
	await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
};
const baseProps = { index: 1, user, onConfirm: jest.fn(), content: [{ type: "paragraph" }] };

beforeEach(() => jest.clearAllMocks());

describe("CommentMessage", () => {
	test("hands the rights and the answer button to the title actions as given", () => {
		const onReply = jest.fn();
		const onDelete = jest.fn();
		render(<CommentMessage {...baseProps} canDelete canEdit={false} onDelete={onDelete} onReply={onReply} />);

		expect(mockActions).toHaveBeenCalledWith(
			expect.objectContaining({ canDelete: true, canEdit: false, onClickReply: onReply }),
		);
		mockActions.mock.calls[0][0].onClickDelete();
		expect(onDelete).toHaveBeenCalledWith(1);
	});

	test("gives a name without a mail no hint that repeats it", async () => {
		render(<CommentMessage {...baseProps} />);

		await hover(screen.getByText("Maria"));

		expect(screen.queryByRole("tooltip")).toBeNull();
	});

	test("hints the author's mail on the name where it is known", async () => {
		render(<CommentMessage {...baseProps} user={{ mail: "maria@bank.ru", name: "Maria" }} />);

		await hover(screen.getByText("Maria"));

		expect(screen.getByRole("tooltip").textContent).toContain("maria@bank.ru");
	});

	test("lets nobody change a message by default", () => {
		render(<CommentMessage {...baseProps} />);

		expect(mockActions).toHaveBeenCalledWith(expect.objectContaining({ canDelete: false, canEdit: false }));
	});

	test("marks an edited message and shows the quote above its text", () => {
		render(<CommentMessage {...baseProps} edited quote={<span>quoted</span>} />);

		expect(screen.getByText("article.feedback.comments.edited")).toBeTruthy();
		const quote = screen.getByText("quoted");
		const input = screen.getByTestId("input");
		expect(quote.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	test("puts the unread dot right after the time, in the title row, and none on a read message", () => {
		const { container, rerender } = render(<CommentMessage {...baseProps} unread />);

		const time = container.querySelector("time");
		expect(time.nextElementSibling).toBe(screen.getByTestId("unread"));

		rerender(
			<TooltipProvider>
				<CommentMessage {...baseProps} />
			</TooltipProvider>,
		);
		expect(screen.queryByTestId("unread")).toBeNull();
	});

	test("keeps a deleted message in the same columns: an empty avatar, the stub in the text column, the title action", () => {
		const action = <button type="button">mark</button>;
		const footer = <button type="button">replies</button>;
		const { container } = render(
			<CommentMessage {...baseProps} deleted footer={footer} quote={<q>quote</q>} titleAction={action} />,
		);

		const avatar = screen.getByTestId("deleted-avatar");
		expect(avatar.textContent.trim()).toBe("");
		expect(screen.queryByText("Maria")).toBeNull();
		const column = screen.getByText("article.feedback.comments.deleted").closest("div.flex-col");
		expect(column.parentElement).toBe(container.firstElementChild);
		expect(column.contains(screen.getByText("replies"))).toBe(true);
		expect(screen.queryByText("quote")).toBeNull();
		expect(screen.queryByTestId("input")).toBeNull();
		expect(mockActions).toHaveBeenCalledWith(expect.objectContaining({ action, canDelete: false, canEdit: false }));
	});

	test("keeps the fade of a long name inside the name's own clipping box, off the gap before the time", () => {
		render(<CommentMessage {...baseProps} date="2026-11-27" />);

		const author = screen.getByTestId("comment-author");
		expect(author.className.split(" ")).toEqual(expect.arrayContaining(["min-w-0", "overflow-hidden"]));
		expect(author.textContent).toBe("Maria");
		expect(author.nextElementSibling?.tagName).toBe("TIME");
	});

	test("gives the empty avatar of a deleted message the text line initials give, so the stub aligns as a name", () => {
		render(<CommentMessage {...baseProps} deleted />);

		expect(screen.getByTestId("deleted-avatar").textContent).toBe("\u00a0");
	});

	test("does not mark an unedited message", () => {
		render(<CommentMessage {...baseProps} />);

		expect(screen.queryByText("article.feedback.comments.edited")).toBeNull();
	});

	describe("leaving the edit", () => {
		const startEditing = () => act(() => mockActions.mock.calls.at(-1)[0].onClickEdit());
		const confirm = (content = [{ type: "paragraph" }]) =>
			act(async () => {
				await mockInput.mock.calls.at(-1)[0].onConfirm(content);
			});
		const isEditing = () => mockInput.mock.calls.at(-1)[0].editable;

		test("ends at once when the handler answers nothing, as the editor popover always did", async () => {
			render(<CommentMessage {...baseProps} onConfirm={jest.fn()} />);
			startEditing();
			expect(isEditing()).toBe(true);

			await confirm();

			expect(isEditing()).toBe(false);
		});

		test("stays open while the handler is saving and when it says that nothing was saved", async () => {
			let answer: (saved: boolean) => void;
			const onConfirm = jest.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
			render(<CommentMessage {...baseProps} onConfirm={onConfirm} />);
			startEditing();

			const pending = confirm();
			expect(isEditing()).toBe(true);
			await act(async () => answer(false));
			await pending;

			expect(isEditing()).toBe(true);
		});

		test("ends when the handler says that the change was saved", async () => {
			render(<CommentMessage {...baseProps} onConfirm={jest.fn(async () => true)} />);
			startEditing();

			await confirm();

			expect(isEditing()).toBe(false);
		});
	});
});

import { fireEvent, render, screen } from "@testing-library/react";
import { CommentTitleActions } from "./CommentTitleActions";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
const mockIconButton = jest.fn();
jest.mock("@ui-kit/Button", () => ({
	IconButton: ({ icon, onClick, ...props }: { icon: string; onClick?: () => void; "aria-label"?: string }) => {
		mockIconButton({ icon, ...props });
		return <button aria-label={props["aria-label"] ?? icon} onClick={onClick} type="button" />;
	},
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	DropdownMenuContent: ({
		children,
		onCloseAutoFocus,
	}: {
		children: React.ReactNode;
		onCloseAutoFocus?: (event: { preventDefault: () => void }) => void;
	}) => {
		mockCloseAutoFocus = onCloseAutoFocus;
		return <div>{children}</div>;
	},
	DropdownMenuItem: ({ children, onSelect }: { children: React.ReactNode; onSelect: () => void }) => (
		<button onClick={onSelect} type="button">
			{children}
		</button>
	),
}));

let mockCloseAutoFocus: ((event: { preventDefault: () => void }) => void) | undefined;
const onClickEdit = jest.fn();
const onClickDelete = jest.fn();
const onClickReply = jest.fn();

beforeEach(() => jest.clearAllMocks());

describe("CommentTitleActions", () => {
	test("draws nothing for a message the reader may neither change nor answer", () => {
		const { container } = render(
			<CommentTitleActions canDelete={false} canEdit={false} onClickEdit={onClickEdit} />,
		);

		expect(container.innerHTML).toBe("");
	});

	test("offers both items to the author", () => {
		render(<CommentTitleActions canDelete canEdit onClickDelete={onClickDelete} onClickEdit={onClickEdit} />);

		fireEvent.click(screen.getByText("edit2"));
		fireEvent.click(screen.getByText("delete"));

		expect(onClickEdit).toHaveBeenCalledTimes(1);
		expect(onClickDelete).toHaveBeenCalledTimes(1);
	});

	test("leaves the focus in the edit field: the closing menu does not take it back to its button", () => {
		render(<CommentTitleActions canDelete canEdit onClickDelete={onClickDelete} onClickEdit={onClickEdit} />);
		const event = { preventDefault: jest.fn() };

		mockCloseAutoFocus?.(event);

		expect(event.preventDefault).toHaveBeenCalledTimes(1);
	});

	test("lets whoever may only delete delete, without editing", () => {
		render(
			<CommentTitleActions canDelete canEdit={false} onClickDelete={onClickDelete} onClickEdit={onClickEdit} />,
		);

		expect(screen.getByText("delete")).toBeTruthy();
		expect(screen.queryByText("edit2")).toBeNull();
	});

	test("keeps the main comment of the editor popover edit-only: there is nothing to delete it with", () => {
		render(<CommentTitleActions canDelete canEdit onClickEdit={onClickEdit} />);

		expect(screen.getByText("edit2")).toBeTruthy();
		expect(screen.queryByText("delete")).toBeNull();
	});

	test("shows no menu to a reader who may only answer, but keeps the answer button", () => {
		render(
			<CommentTitleActions
				canDelete={false}
				canEdit={false}
				onClickEdit={onClickEdit}
				onClickReply={onClickReply}
			/>,
		);

		expect(screen.queryByLabelText("ellipsis")).toBeNull();
		fireEvent.click(screen.getByLabelText("article.feedback.comments.reply"));
		expect(onClickReply).toHaveBeenCalledTimes(1);
	});

	test("draws the reply and the menu as the kit's xs text icon buttons, without sizes of their own", () => {
		render(
			<CommentTitleActions
				canDelete
				canEdit
				onClickDelete={onClickDelete}
				onClickEdit={onClickEdit}
				onClickReply={onClickReply}
			/>,
		);

		const buttons = mockIconButton.mock.calls.map(([props]) => props);
		expect(buttons.map((props) => props.icon).sort()).toEqual(["ellipsis", "reply"]);
		for (const props of buttons) {
			expect(props).toMatchObject({ size: "xs", variant: "text" });
			expect(props).not.toHaveProperty("iconClassName");
			expect(String(props.className ?? "")).not.toMatch(/\[|\bh-|\bw-|\bp-0\b/);
		}
	});

	test("keeps the reply button visible without a hover: a touch screen has none to reveal it", () => {
		render(
			<CommentTitleActions
				canDelete={false}
				canEdit={false}
				onClickEdit={onClickEdit}
				onClickReply={onClickReply}
			/>,
		);

		const reply = mockIconButton.mock.calls.map(([props]) => props).find((props) => props.icon === "reply");
		expect(String(reply.className ?? "")).not.toMatch(/opacity|hidden|invisible/);
	});
});

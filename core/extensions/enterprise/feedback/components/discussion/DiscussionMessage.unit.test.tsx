import type { DiscussionComment } from "@ext/enterprise/feedback/types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { DiscussionMessage } from "./DiscussionMessage";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

let mockMounts = 0;
let mockConfirm: (index: number, content: unknown[]) => Promise<boolean>;
jest.mock("@ext/markdown/elements/comment/edit/components/Popover/CommentMessage", () => {
	const { useEffect } = jest.requireActual("react");
	return {
		CommentMessage: (props: { onConfirm: typeof mockConfirm; quote?: ReactNode }) => {
			mockConfirm = props.onConfirm;
			useEffect(() => {
				mockMounts += 1;
			}, []);
			return <div>{props.quote}</div>;
		},
	};
});

const comment = (extra: Partial<DiscussionComment> = {}): DiscussionComment => ({
	id: "1",
	authorName: "Maria",
	authorKey: "abcd1234",
	content: [],
	quote: null,
	createdAt: "2026-10-26T10:00:00Z",
	editedAt: null,
	canEdit: true,
	canDelete: true,
	replyTo: null,
	...extra,
});

const noop = jest.fn();

beforeEach(() => {
	mockMounts = 0;
});

const QUOTE = { text: "контейнер слушает порт 8080", before: "", after: "" };

describe("DiscussionMessage", () => {
	test("puts the quote of the article over a comment that has one, and opens it on a click", () => {
		const onOpenAnchor = jest.fn();
		render(
			<TooltipProvider>
				<DiscussionMessage
					comment={comment({ quote: QUOTE })}
					onDelete={noop}
					onEdit={jest.fn()}
					onOpenAnchor={onOpenAnchor}
				/>
			</TooltipProvider>,
		);

		expect(screen.getByText(QUOTE.text)).toBeTruthy();
		fireEvent.click(screen.getByTestId("anchor-quote"));

		expect(onOpenAnchor).toHaveBeenCalledWith(QUOTE);
	});

	test("shows the message that an answer is addressed to, not a quote of the article, over an answer", () => {
		render(
			<TooltipProvider>
				<DiscussionMessage
					comment={comment({ replyTo: { id: "9", authorName: "Oleg", text: "Согласен", deleted: false } })}
					onDelete={noop}
					onEdit={jest.fn()}
					onOpenAnchor={noop}
				/>
			</TooltipProvider>,
		);

		expect(screen.getByText("Согласен")).toBeTruthy();
		expect(screen.queryByTestId("anchor-quote")).toBeNull();
	});

	test("starts the editor over when the text of the message changed, and only then", () => {
		const { rerender } = render(
			<DiscussionMessage comment={comment()} onDelete={noop} onEdit={jest.fn()} onOpenAnchor={noop} />,
		);

		rerender(
			<DiscussionMessage
				comment={comment({ replyTo: null, canDelete: false })}
				onDelete={noop}
				onEdit={jest.fn()}
				onOpenAnchor={noop}
			/>,
		);
		expect(mockMounts).toBe(1);

		rerender(
			<DiscussionMessage
				comment={comment({ editedAt: "2026-10-26T11:00:00Z" })}
				onDelete={noop}
				onEdit={jest.fn()}
				onOpenAnchor={noop}
			/>,
		);
		expect(mockMounts).toBe(2);
	});

	test("tells the editor that the edit was refused and keeps it, so the unsaved text stays in the field", async () => {
		const onEdit = jest.fn().mockResolvedValue(false);
		render(<DiscussionMessage comment={comment()} onDelete={noop} onEdit={onEdit} onOpenAnchor={noop} />);

		let saved: boolean;
		await act(async () => {
			saved = await mockConfirm(1, [{ type: "paragraph" }]);
		});

		expect(onEdit).toHaveBeenCalledWith("1", [{ type: "paragraph" }]);
		expect(saved).toBe(false);
		expect(mockMounts).toBe(1);
	});

	test("keeps the editor when the edit was saved: the new text arrives with the next list", async () => {
		render(
			<DiscussionMessage
				comment={comment()}
				onDelete={noop}
				onEdit={jest.fn().mockResolvedValue(true)}
				onOpenAnchor={noop}
			/>,
		);

		await act(() => mockConfirm(1, []));

		expect(mockMounts).toBe(1);
	});
});

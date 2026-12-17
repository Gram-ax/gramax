import { act, render, screen } from "@testing-library/react";
import { DiscussionComposer } from "./DiscussionComposer";

type ComposerProps = {
	onConfirm: (index: number, content: unknown[]) => Promise<void>;
	user: { name: string; mail: string };
	avatarId?: string;
	maxLength?: number;
};

const confirmations: ComposerProps["onConfirm"][] = [];
let lastProps: ComposerProps | undefined;
let mounted = 0;

jest.mock("@ext/markdown/elements/comment/edit/components/Popover/CommentMessage", () => ({
	CommentMessage: (props: ComposerProps) => {
		confirmations.push(props.onConfirm);
		lastProps = props;
		mounted += 1;
		return <div>composer</div>;
	},
}));
const me = { name: "Maria", authorKey: "abcd1234" };

beforeEach(() => {
	confirmations.length = 0;
	mounted = 0;
});

describe("DiscussionComposer", () => {
	test("signs the field with the reader as GES names them, without the mail, and limits it to 4000 characters", () => {
		render(<DiscussionComposer me={me} onSubmit={jest.fn()} />);

		expect(lastProps?.user).toEqual({ name: "Maria", mail: "" });
		expect(lastProps?.avatarId).toBe("abcd1234");
		expect(lastProps?.maxLength).toBe(4000);
	});

	test("sends with the handler of the moment even through a confirm callback taken earlier", async () => {
		const first = jest.fn().mockResolvedValue(false);
		const second = jest.fn().mockResolvedValue(false);
		const { rerender } = render(<DiscussionComposer me={me} onSubmit={first} />);
		const earlyConfirm = confirmations[0];

		rerender(<DiscussionComposer me={me} onSubmit={second} />);
		await act(() => earlyConfirm(0, [{ type: "paragraph" }]));

		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledWith([{ type: "paragraph" }]);
	});

	test("empties the field only after the comment was saved", async () => {
		const onSubmit = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
		render(<DiscussionComposer me={me} onSubmit={onSubmit} />);
		expect(screen.getByText("composer")).toBeTruthy();

		await act(() => confirmations.at(-1)(0, []));
		expect(mounted).toBe(1);

		await act(() => confirmations.at(-1)(0, []));
		expect(mounted).toBeGreaterThan(1);
	});
});

import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { BUBBLE_MENU_REFRESH_META } from "@ext/markdown/elements/customBubbleMenu/edit/logic/customBubbleMenuPlugin";

const runCommand = (name: "openComment" | "closeComment", ...args: unknown[]) => {
	const storage = { openedComment: null, positions: new Map() };
	const commands = Comment.config.addCommands.call({ storage, type: null, editor: null });
	const tr = { setMeta: jest.fn() };
	commands[name](...args)({ commands: { command: (fn: (props: { tr: typeof tr }) => boolean) => fn({ tr }) } });
	return { storage, tr };
};

// The toolbar over the commented text re-checks itself only on a transaction that asks for it.
describe("opening and closing a comment asks the bubble menus to re-check", () => {
	test("opening a comment", () => {
		const { storage, tr } = runCommand("openComment", "c1", { from: 1, to: 5 });

		expect(storage.openedComment).toEqual({ id: "c1", position: { from: 1, to: 5 } });
		expect(tr.setMeta).toHaveBeenCalledWith(BUBBLE_MENU_REFRESH_META, true);
	});

	test("closing a comment", () => {
		const { tr } = runCommand("closeComment");

		expect(tr.setMeta).toHaveBeenCalledWith(BUBBLE_MENU_REFRESH_META, true);
	});
});

import usePlayerPointer from "@ext/markdown/elements/video/edit/logic/usePlayerPointer";
import { fireEvent, render, screen } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";

const Block = () => {
	const pointer = usePlayerPointer({ editor: null, getPos: () => 0, selected: false } as unknown as NodeViewProps);
	return (
		<div data-testid="block" draggable {...pointer}>
			<video data-testid="player" />
		</div>
	);
};

const renderBlock = () => {
	render(<Block />);
	return {
		block: screen.getByTestId("block"),
		player: screen.getByTestId("player"),
	};
};

const dragMovesBlock = (block: HTMLElement) => fireEvent.dragStart(block);

describe("A drag in a video block", () => {
	test("after the player seeks on the press stays with the player", () => {
		const { block, player } = renderBlock();
		fireEvent.mouseDown(player);
		fireEvent(player, new Event("seeking"));

		expect(dragMovesBlock(block)).toBe(false);
	});

	test("while the player is still seeking stays with the player", () => {
		const { block, player } = renderBlock();
		Object.defineProperty(player, "seeking", { value: true });
		fireEvent.mouseDown(player);

		expect(dragMovesBlock(block)).toBe(false);
	});

	test("after the player changes the volume on the press stays with the player", () => {
		const { block, player } = renderBlock();
		fireEvent.mouseDown(player);
		fireEvent(player, new Event("volumechange"));

		expect(dragMovesBlock(block)).toBe(false);
	});

	test("forgets a press once it is released", () => {
		const { block, player } = renderBlock();
		fireEvent.mouseDown(player);
		fireEvent.mouseUp(window);

		expect(dragMovesBlock(block)).toBe(false);
	});

	test("does not count a seek from an earlier press", () => {
		const { block, player } = renderBlock();
		fireEvent.mouseDown(player);
		fireEvent(player, new Event("seeking"));
		fireEvent.mouseUp(window);
		fireEvent.mouseDown(player);

		expect(dragMovesBlock(block)).toBe(true);
	});
});

import isInsidePlayer from "@ext/markdown/elements/video/edit/logic/isInsidePlayer";
import isInsidePlayerControls from "@ext/markdown/elements/video/render/logic/player/isInsidePlayerControls";
import type { NodeViewProps } from "@tiptap/react";
import { type DragEvent, type MouseEvent, type SyntheticEvent, useEffect, useRef, useState } from "react";

// An active player takes over the drag its selecting press starts, so only a second click activates it.
const usePlayerActivation = (selected: boolean) => {
	const [isActive, setIsActive] = useState(false);
	const wasSelectedRef = useRef(false);

	useEffect(() => {
		if (!selected) setIsActive(false);
	}, [selected]);

	return {
		playerState: isActive ? "active" : "idle",
		onMouseDown: () => {
			wasSelectedRef.current = selected;
		},
		onClick: () => {
			if (wasSelectedRef.current) setIsActive(true);
		},
	};
};

// WebKit passes presses on native controls to the page, the player seeks on them; Chromium only focuses the player.
const PLAYER_ANSWERS = ["seeking", "volumechange"] as const;

interface Press {
	player: HTMLVideoElement | null;
	answered: boolean;
	controller: AbortController;
}

const isPlayersPress = (press: Press | null): boolean => !press || press.answered || press.player?.seeking === true;

const usePlayerDragGuard = () => {
	const pressRef = useRef<Press | null>(null);
	useEffect(() => () => pressRef.current?.controller.abort(), []);

	const onMouseDownCapture = (event: MouseEvent<HTMLElement>) => {
		pressRef.current?.controller.abort();
		const controller = new AbortController();
		const player = event.target instanceof Element ? event.target.closest("video") : null;
		const press: Press = { player, answered: false, controller };
		pressRef.current = press;

		const { signal } = controller;
		for (const type of PLAYER_ANSWERS) player?.addEventListener(type, () => (press.answered = true), { signal });
		window.addEventListener("mouseup", () => controller.abort(), { signal });
		window.addEventListener("dragend", () => controller.abort(), { signal });
		signal.addEventListener("abort", () => {
			if (pressRef.current === press) pressRef.current = null;
		});
	};

	const onDragStartCapture = (event: DragEvent<HTMLElement>) => {
		if (!isPlayersPress(pressRef.current)) return;
		event.preventDefault();
		event.stopPropagation();
	};

	return { onMouseDownCapture, onDragStartCapture };
};

type BlockOfPlayer = Pick<NodeViewProps, "editor" | "getPos" | "selected">;

const selectFromPlayer =
	({ editor, getPos, selected }: BlockOfPlayer) =>
	(event: SyntheticEvent<HTMLElement>) => {
		if (!editor || editor.isDestroyed || !editor.isEditable || selected || !isInsidePlayer(event.target)) return;
		// The player's controls act on the video, not on the block, and leave the editor's selection as it is.
		if (isInsidePlayerControls(event.target)) return;
		const pos = getPos();
		if (typeof pos === "number") editor.commands.setNodeSelection(pos);
	};

const usePlayerPointer = (block: BlockOfPlayer) => {
	const { playerState, onMouseDown, onClick } = usePlayerActivation(block.selected);
	const select = selectFromPlayer(block);

	return {
		"data-video-player": playerState,
		onClick,
		onMouseDown,
		...usePlayerDragGuard(),
		onFocus: select,
		onPointerDown: select,
	};
};

export default usePlayerPointer;

const isInsidePlayer = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest("video, [data-media-player]") !== null;

export default isInsidePlayer;

const isInsidePlayerControls = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest("[data-player-controls]") !== null;

export default isInsidePlayerControls;

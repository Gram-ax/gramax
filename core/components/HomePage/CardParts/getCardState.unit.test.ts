import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { getCardState } from "./getCardState";

const idle = { isCloning: false, isCloneFinished: false, error: null, isLoading: false };
const error = new Error("clone failed") as DefaultError;

describe("getCardState", () => {
	it("is the link status while nothing happens on the client", () => {
		expect(getCardState("ready", idle)).toBe("ready");
		expect(getCardState("unpublished", idle)).toBe("unpublished");
		expect(getCardState("clone-failed", idle)).toBe("clone-failed");
		expect(getCardState("not-loaded", idle)).toBe("not-loaded");
		expect(getCardState("cloning", idle)).toBe("cloning");
		expect(getCardState("space-cloning", idle)).toBe("space-cloning");
	});

	it("puts a clone error over everything else", () => {
		expect(getCardState("space-cloning", { ...idle, isCloning: true, error, isLoading: true })).toBe("clone-error");
	});

	it("puts a live clone over opening", () => {
		expect(getCardState("ready", { ...idle, isCloning: true, isLoading: true })).toBe("cloning");
	});

	it("is opening while the card loads", () => {
		expect(getCardState("ready", { ...idle, isLoading: true })).toBe("opening");
		expect(getCardState("clone-failed", { ...idle, isLoading: true })).toBe("opening");
	});

	it("keeps space-cloning while the clone is live", () => {
		expect(getCardState("space-cloning", { ...idle, isCloning: true })).toBe("space-cloning");
		expect(getCardState("cloning", { ...idle, isCloning: true })).toBe("cloning");
	});

	it("keeps the placeholder dashed over a live clone of a not-loaded link", () => {
		expect(getCardState("not-loaded", { ...idle, isCloning: true })).toBe("space-cloning");
	});

	it("is opening when the clone finished but the link still says cloning", () => {
		expect(getCardState("cloning", { ...idle, isCloneFinished: true })).toBe("opening");
		expect(getCardState("space-cloning", { ...idle, isCloneFinished: true })).toBe("opening");
	});

	it("takes the refreshed link status once the clone finished", () => {
		expect(getCardState("ready", { ...idle, isCloneFinished: true })).toBe("ready");
		expect(getCardState("not-loaded", { ...idle, isCloneFinished: true })).toBe("not-loaded");
	});
});

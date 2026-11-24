import { act, renderHook } from "@testing-library/react";
import { applyHomeScroll, requestHomeReveal, retryHomeReveal } from "./homeScrollMemory";
import { useHomeScrollOwner } from "./useHomeScroll";

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));

const CARD = '[data-catalog-card="guides"]';

const ownedContainer = () => {
	const container = document.createElement("div");
	const { result } = renderHook(() => useHomeScrollOwner());
	act(() => result.current.ref(container));
	return container;
};

const showCard = (container: HTMLElement) => {
	const card = document.createElement("div");
	card.setAttribute("data-catalog-card", "guides");
	jest.spyOn(card, "getBoundingClientRect").mockReturnValue({ top: 300, height: 50 } as DOMRect);
	container.append(card);
};

const waitForCard = (container: HTMLElement) => {
	requestHomeReveal("/", CARD, { overSaved: true });
	applyHomeScroll(container, "/workspace", "/", "home");
};

describe("useHomeScrollOwner", () => {
	test.each([
		["the wheel", new WheelEvent("wheel", { bubbles: true })],
		["a scroll key", new KeyboardEvent("keydown", { key: "PageDown", bubbles: true })],
	])("scrolling by %s gives up a reveal still waiting for its card", (_, event) => {
		const container = ownedContainer();
		waitForCard(container);

		container.dispatchEvent(event);
		showCard(container);
		retryHomeReveal(container, "/");

		expect(container.scrollTop).toBe(0);
	});

	test("a key that does not scroll keeps the reveal waiting", () => {
		const container = ownedContainer();
		waitForCard(container);

		container.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
		showCard(container);
		retryHomeReveal(container, "/");

		expect(container.scrollTop).toBeGreaterThan(0);
	});
});

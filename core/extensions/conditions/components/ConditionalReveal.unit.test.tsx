import { act, render } from "@testing-library/react";
import { ConditionalReveal } from "./ConditionalReveal";

const setReducedMotion = (reduced: boolean) => {
	window.matchMedia = jest.fn().mockReturnValue({ matches: reduced }) as unknown as typeof window.matchMedia;
};

const renderReveal = (visible: boolean, onHideWithFocus?: () => void) => {
	const view = render(
		<ConditionalReveal onHideWithFocus={onHideWithFocus} visible={visible}>
			<button type="button">inside</button>
		</ConditionalReveal>,
	);
	const rerender = (next: boolean) =>
		view.rerender(
			<ConditionalReveal onHideWithFocus={onHideWithFocus} visible={next}>
				<button type="button">inside</button>
			</ConditionalReveal>,
		);
	return { ...view, rerender };
};

const wrapper = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-condition-state]");

describe("ConditionalReveal", () => {
	const originalMatchMedia = window.matchMedia;

	beforeEach(() => {
		jest.useFakeTimers();
		setReducedMotion(false);
	});

	afterEach(() => {
		jest.useRealTimers();
		window.matchMedia = originalMatchMedia;
	});

	test("renders open content without animating the first render", () => {
		const { container } = renderReveal(true);

		expect(wrapper(container)?.dataset.conditionState).toBe("open");
		expect(wrapper(container)?.hasAttribute("inert")).toBe(false);
	});

	test("renders nothing for content hidden from the start", () => {
		const { container } = renderReveal(false);

		expect(container.innerHTML).toBe("");
	});

	test("keeps hidden content inert during the exit and unmounts it afterwards", () => {
		const { container, rerender } = renderReveal(true);

		rerender(false);

		expect(wrapper(container)?.dataset.conditionState).toBe("closed");
		expect(wrapper(container)?.hasAttribute("inert")).toBe(true);
		expect(wrapper(container)?.getAttribute("aria-hidden")).toBe("true");
		act(() => jest.advanceTimersByTime(150));
		expect(wrapper(container)).not.toBeNull();
		act(() => jest.advanceTimersByTime(80));
		expect(container.innerHTML).toBe("");
	});

	test("shown content starts closed and opens after the collapsed state is painted", () => {
		const { container, rerender } = renderReveal(false);

		rerender(true);
		expect(wrapper(container)?.dataset.conditionState).toBe("closed");
		act(() => jest.advanceTimersByTime(20));
		expect(wrapper(container)?.dataset.conditionState).toBe("closed");
		act(() => jest.advanceTimersByTime(20));

		expect(wrapper(container)?.dataset.conditionState).toBe("open");
	});

	test("hands focus back before hiding focused content", () => {
		const onHideWithFocus = jest.fn();
		const { container, rerender } = renderReveal(true, onHideWithFocus);
		container.querySelector("button")?.focus();

		rerender(false);

		expect(onHideWithFocus).toHaveBeenCalledTimes(1);
	});

	test("does not touch focus elsewhere", () => {
		const onHideWithFocus = jest.fn();
		const { rerender } = renderReveal(true, onHideWithFocus);

		rerender(false);

		expect(onHideWithFocus).not.toHaveBeenCalled();
	});

	test("reduced motion unmounts at once", () => {
		setReducedMotion(true);
		const { container, rerender } = renderReveal(true);

		rerender(false);

		expect(container.innerHTML).toBe("");
	});

	test("changes the user did not cause apply at once", () => {
		const view = render(
			<ConditionalReveal animate={false} visible>
				<span>inside</span>
			</ConditionalReveal>,
		);

		view.rerender(
			<ConditionalReveal animate={false} visible={false}>
				<span>inside</span>
			</ConditionalReveal>,
		);

		expect(view.container.innerHTML).toBe("");
	});

	test("hidden content unmounts as soon as its height transition ends", () => {
		const { container, rerender } = renderReveal(true);

		rerender(false);
		const node = wrapper(container) as HTMLElement;
		const event = new Event("transitionend", { bubbles: true });
		Object.defineProperty(event, "propertyName", { value: "grid-template-rows" });
		act(() => {
			node.dispatchEvent(event);
		});

		expect(container.innerHTML).toBe("");
	});

	test("the collapsed state carries the extra classes that take back the parent's gap", () => {
		const view = render(
			<ConditionalReveal closedClassName="-mt-[0.75em]" visible>
				<span>inside</span>
			</ConditionalReveal>,
		);
		expect(wrapper(view.container)?.className).not.toContain("-mt-[0.75em]");

		view.rerender(
			<ConditionalReveal closedClassName="-mt-[0.75em]" visible={false}>
				<span>inside</span>
			</ConditionalReveal>,
		);

		expect(wrapper(view.container)?.className).toContain("-mt-[0.75em]");
	});
});

import { fireEvent, render, waitFor } from "@testing-library/react";
import { AnimatedIconTriggerContext, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { Icon } from "@ui-kit/Icon";
import type { ReactNode } from "react";

const Trigger = ({ children }: { children: ReactNode }) => {
	const { hub, handlers } = useAnimatedIconTrigger<HTMLDivElement>();
	return (
		<AnimatedIconTriggerContext.Provider value={hub}>
			<div data-testid="trigger" {...handlers}>
				{children}
			</div>
		</AnimatedIconTriggerContext.Provider>
	);
};

const classesOf = (container: HTMLElement) => container.querySelector("svg")?.getAttribute("class")?.split(" ") ?? [];

describe("Icon em size", () => {
	test("is as large as the text and replaces the kit size", () => {
		const { container } = render(<Icon icon="trash" size="em" />);

		expect(classesOf(container)).toEqual(expect.arrayContaining(["em-icon", "size-[1em]", "align-middle"]));
		expect(classesOf(container)).not.toContain("h-4");
	});

	test("keeps the em size when a trigger swaps it to the animated icon", async () => {
		const { getByTestId, container } = render(
			<Trigger>
				<Icon icon="trash" size="em" />
			</Trigger>,
		);

		fireEvent.pointerEnter(getByTestId("trigger"));

		await waitFor(() => expect(container.querySelector("svg")?.dataset.animatedIcon).toBe("live"));
		expect(classesOf(container)).toEqual(expect.arrayContaining(["em-icon", "size-[1em]"]));
	});

	test("without em keeps the kit scale", () => {
		const { container } = render(<Icon icon="trash" size="sm" />);

		expect(classesOf(container)).toEqual(expect.arrayContaining(["h-3", "w-3"]));
		expect(classesOf(container)).not.toContain("em-icon");
	});
});

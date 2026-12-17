import { render, waitFor } from "@testing-library/react";
import { Icon } from "@ui-kit/Icon";
import { PlayAnimatedIcon } from "./PlayAnimatedIcon";

const isLive = (container: HTMLElement) => container.querySelector("svg")?.dataset.animatedIcon === "live";

describe("PlayAnimatedIcon", () => {
	test("stays static until play turns on", async () => {
		const view = (play: boolean) => (
			<PlayAnimatedIcon play={play}>
				<Icon icon="check" />
			</PlayAnimatedIcon>
		);
		const { container, rerender } = render(view(false));
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(isLive(container)).toBe(false);

		rerender(view(true));
		await waitFor(() => expect(isLive(container)).toBe(true));
	});

	test("plays on mount after the delay", async () => {
		const { container } = render(
			<PlayAnimatedIcon delay={20} play>
				<Icon icon="triangle-alert" />
			</PlayAnimatedIcon>,
		);

		expect(isLive(container)).toBe(false);
		await waitFor(() => expect(isLive(container)).toBe(true));
	});
});

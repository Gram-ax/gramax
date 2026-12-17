import IsolatedSvg, { type IsolatedSvgFit } from "@components/Atoms/Image/IsolatedSvg";
import { render } from "@testing-library/react";
import { useLayoutEffect, useRef } from "react";

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
	<a href="https://example.com" pointer-events="all"><rect width="200" height="100"/></a>
</svg>`;

describe("IsolatedSvg", () => {
	test("keeps the diagram's accessible name on the host unless an explicit alt overrides it", () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" aria-label="Order flow"/>';
		const { getByRole, rerender } = render(<IsolatedSvg svg={svg} />);
		const host = getByRole("img", { name: "Order flow" });

		rerender(<IsolatedSvg alt="Custom title" svg={svg} />);
		expect(getByRole("img", { name: "Custom title" })).toBe(host);

		rerender(<IsolatedSvg svg={SAMPLE_SVG} />);
		expect(host.hasAttribute("aria-label")).toBe(false);
	});

	test.each<IsolatedSvgFit>(["width", "fill", "contain"])(
		"restores inherited visibility, pointer-events, cursor, and print-color-adjust after all: initial for fit=%s",
		(fit) => {
			const { getByRole } = render(<IsolatedSvg fit={fit} svg={SAMPLE_SVG} />);
			const host = getByRole("img");
			const styleText = host.shadowRoot?.querySelector("style")?.textContent ?? "";

			const allInitialIdx = styleText.indexOf("all: initial;");
			expect(allInitialIdx).toBeGreaterThanOrEqual(0);
			for (const declaration of [
				"visibility: inherit;",
				"pointer-events: inherit;",
				"cursor: inherit;",
				"print-color-adjust: inherit;",
			]) {
				expect(styleText.indexOf(declaration)).toBeGreaterThan(allInitialIdx);
			}
		},
	);

	test("marks the shadow wrapper inert so links and focusable elements inside SVG stay non-interactive", () => {
		const { getByRole } = render(<IsolatedSvg svg={SAMPLE_SVG} />);
		const wrapper = getByRole("img").shadowRoot?.querySelector(".svg-root") as HTMLDivElement | null;

		expect(wrapper).not.toBeNull();
		expect(wrapper?.inert).toBe(true);
		expect(wrapper?.hasAttribute("inert")).toBe(true);
	});

	test("populates the shadow root synchronously before a parent useLayoutEffect measures it", () => {
		let svgPresentInParentLayout = false;

		const Parent = () => {
			const ref = useRef<HTMLDivElement>(null);
			useLayoutEffect(() => {
				svgPresentInParentLayout = Boolean(ref.current?.shadowRoot?.querySelector("svg"));
			}, []);
			return <IsolatedSvg ref={ref} svg={SAMPLE_SVG} />;
		};

		render(<Parent />);
		expect(svgPresentInParentLayout).toBe(true);
	});
});

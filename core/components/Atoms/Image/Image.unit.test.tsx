import { render } from "@testing-library/react";
import { createRef } from "react";
import Image from "./Image";

describe("Image", () => {
	// A natively draggable <img> puts itself into the drag as a file, and the editor reads that as an external drop.
	test("is not draggable by itself", () => {
		const { container } = render(<Image alt="" ref={createRef()} src="image.png" />);

		expect(container.querySelector("img")?.getAttribute("draggable")).toBe("false");
	});
});

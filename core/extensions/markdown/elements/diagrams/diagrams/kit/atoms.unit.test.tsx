import type { ReactElement } from "react";
import ReactDOMServer from "react-dom/server";
import Card, { cardTextCenter } from "./Card";
import Edge from "./Edge";
import Group from "./Group";
import Label, { labelSize } from "./Label";
import Note, { bubblePath, noteSize } from "./Note";
import TextLines from "./TextLines";
import Title from "./Title";

const draw = (element: ReactElement) => {
	const svg = new DOMParser().parseFromString(
		`<svg xmlns="http://www.w3.org/2000/svg">${ReactDOMServer.renderToStaticMarkup(element)}</svg>`,
		"image/svg+xml",
	).documentElement;
	return svg;
};

describe("Diagram kit atoms", () => {
	describe("Edge", () => {
		test("draws its head as a path turned along the last run, with no marker", () => {
			const svg = draw(
				<Edge
					points={[
						[0, 0],
						[0, 50],
					]}
				/>,
			);
			const head = svg.querySelector(".gx-edge-head");

			expect(svg.querySelector("marker")).toBeNull();
			expect(head.getAttribute("transform")).toBe("translate(0 50) rotate(90) translate(-4.5 -4.5)");
		});

		test("draws a head at the start only when asked, and none where told", () => {
			const both = draw(
				<Edge
					end="filled"
					points={[
						[0, 0],
						[40, 0],
					]}
					start="circle"
				/>,
			);
			const bare = draw(
				<Edge
					end="none"
					points={[
						[0, 0],
						[40, 0],
					]}
				/>,
			);

			expect(both.querySelector(".gx-edge-head-filled")).not.toBeNull();
			expect(both.querySelector(".gx-edge-head-circle").getAttribute("transform")).toContain("rotate(180)");
			expect(bare.querySelectorAll("path")).toHaveLength(1);
		});

		test("gives its tone to the line and to the heads", () => {
			const svg = draw(
				<Edge
					dashed
					points={[
						[0, 0],
						[40, 0],
					]}
					tone="green"
				/>,
			);

			expect(svg.querySelector(".gx-edge").getAttribute("class")).toBe("gx-edge gx-dashed gx-edge-tone-green");
			expect(svg.querySelector(".gx-edge-head").getAttribute("class")).toContain("gx-edge-tone-green");
		});

		test("stops its line at the base of a filled head, at either end", () => {
			const svg = draw(
				<Edge
					end="filled"
					points={[
						[0, 0],
						[40, 0],
					]}
					start="filled"
				/>,
			);

			expect(svg.querySelector(".gx-edge").getAttribute("d")).toBe("M4.5 0 L35.5 0");
		});

		test("fades as one group, a toned edge at full strength", () => {
			const line = [
				[0, 0],
				[40, 0],
			] as const;

			expect(
				draw(<Edge points={line} />)
					.querySelector("g")
					.getAttribute("class"),
			).toBe("gx-edge-group");
			expect(
				draw(<Edge points={line} tone="green" />)
					.querySelector("g")
					.getAttribute("class"),
			).toBe("gx-edge-group gx-edge-toned");
			expect(
				draw(<Edge points={line} strong />)
					.querySelector("g")
					.getAttribute("class"),
			).toBe("gx-edge-group gx-edge-strong");
		});

		test("draws nothing for a single point", () => {
			expect(draw(<Edge points={[[0, 0]]} />).childElementCount).toBe(0);
		});
	});

	describe("Label", () => {
		test("is a pill no rounder than 10 px, its text in the middle", () => {
			const svg = draw(<Label height={18} lines={["yes"]} width={40} x={10} y={20} />);
			const tall = draw(<Label height={40} lines={["a", "b"]} width={40} x={0} y={0} />);

			expect(svg.querySelector("rect").getAttribute("rx")).toBe("9");
			expect(tall.querySelector("rect").getAttribute("rx")).toBe("10");
			expect(svg.querySelector("tspan").getAttribute("x")).toBe("30");
			expect(svg.querySelector("tspan").getAttribute("y")).toBe("29");
		});

		test("keeps a start-anchored text at the left padding", () => {
			const svg = draw(<Label anchor="start" height={18} lines={["loop"]} width={40} x={10} y={0} />);

			expect(svg.querySelector("text").getAttribute("text-anchor")).toBe("start");
			expect(svg.querySelector("tspan").getAttribute("x")).toBe("19");
		});

		test("is as wide as its text and padding, as tall as its lines", () => {
			const measure = (text: string) => text.length * 7;

			expect(labelSize(["alt"], measure)).toEqual({ width: 3 * 7 + 18, height: 16 + 6 });
			expect(labelSize(["one", "longer line"], measure)).toEqual({ width: 11 * 7 + 18, height: 32 + 6 });
			expect(labelSize([[{ text: "bo", bold: true }, { text: "ld" }]], measure).width).toBe(4 * 7 + 18);
		});

		test("measures each run in the font it is drawn in: bold heavier, small smaller", () => {
			const measure = (text: string, { size, weight }: { size: number; weight: number }) =>
				text.length * size * (weight > 400 ? 0.7 : 0.5);

			expect(
				labelSize(
					[
						[
							{ text: "ab", bold: true },
							{ text: "cd", small: true },
						],
					],
					measure,
				).width,
			).toBe(Math.ceil(2 * 12 * 0.7 + 2 * 12 * 0.85 * 0.5) + 18);
		});

		test("outlines a frame's keyword and mutes it as a word of the diagram, not of the author", () => {
			const svg = draw(<Label anchor="start" height={18} keyword lines={["loop"]} width={40} x={10} y={0} />);

			expect(svg.querySelector("rect").getAttribute("class")).toBe("gx-label-keyword");
			expect(svg.querySelector("text").getAttribute("class")).toBe("gx-text-keyword");
		});

		test("turns red for a danger mark, its text on the accent", () => {
			const svg = draw(<Label danger height={16} lines={["today"]} width={40} x={0} y={0} />);

			expect(svg.querySelector(".gx-label-danger")).not.toBeNull();
			expect(svg.querySelector("text").getAttribute("class")).toBe("gx-text-danger");
		});
	});

	describe("Note", () => {
		test("is as wide as its text and padding, as tall as its lines", () => {
			const measure = (text: string) => text.length * 7;

			expect(noteSize(["one", "longer line"], measure)).toEqual({ width: 11 * 7 + 20, height: 32 + 14 });
		});
	});

	describe("Card", () => {
		test("is a rounded rectangle by default and passes its data attributes on", () => {
			const svg = draw(<Card data-node="a" height={30} width={80} x={0} y={0} />);

			expect(svg.querySelector("g").getAttribute("data-node")).toBe("a");
			expect(svg.querySelector("rect.gx-card").getAttribute("rx")).toBe("8");
		});

		test("draws each of its shapes", () => {
			const box = { x: 0, y: 0, width: 80, height: 40 };

			expect(
				draw(<Card {...box} shape="stadium" />)
					.querySelector("rect")
					.getAttribute("rx"),
			).toBe("20");
			// A question comes to a point on either side, at mid-height, rounded off.
			const question = draw(<Card {...box} shape="question" />)
				.querySelector("path.gx-card")
				.getAttribute("d");
			expect(question).toContain("Q0 20");
			expect(question).toContain("Q80 20");
			expect(question.match(/Q/g)).toHaveLength(6);
			expect(
				draw(<Card {...box} shape="circle" />)
					.querySelector("circle")
					.getAttribute("r"),
			).toBe("40");
			expect(draw(<Card {...box} shape="cylinder" />).querySelector(".gx-card-rim")).not.toBeNull();
			expect(
				draw(
					<Card
						{...box}
						points={[
							[0, 0],
							[80, 0],
							[40, 40],
						]}
					/>,
				)
					.querySelector("polygon")
					.getAttribute("points"),
			).toBe("0,0 80,0 40,40");
		});

		test("centres text on a cylinder's face, under the near edge of its top", () => {
			const box = { x: 0, y: 0, width: 80, height: 40 };

			expect(cardTextCenter("rect", box)).toEqual({ x: 40, y: 20 });
			expect(cardTextCenter("cylinder", box)).toEqual({ x: 40, y: 25 });
		});

		test.each(["cylinder", "subroutine", "doublecircle"] as const)(
			"outlines the inner line of a %s as its body: tone, dash and thickness",
			(shape) => {
				const svg = draw(<Card dashed height={40} shape={shape} thick tone="green" width={80} x={0} y={0} />);

				expect(svg.querySelector(".gx-card-rim").getAttribute("class")).toBe(
					"gx-card gx-tone-green gx-dashed gx-thick gx-card-rim",
				);
			},
		);

		test("takes a tone, a dash and a thick outline as classes", () => {
			const svg = draw(<Card dashed height={30} thick tone="red" width={80} x={0} y={0} />);

			expect(svg.querySelector("rect").getAttribute("class")).toBe("gx-card gx-tone-red gx-dashed gx-thick");
		});
	});

	test("Group is a tinted area, a frame only an outline, both rounded by 12 px", () => {
		const group = draw(<Group height={100} width={200} x={0} y={0} />).querySelector("rect");
		const frame = draw(<Group frame height={100} width={200} x={0} y={0} />).querySelector("rect");

		expect(group.getAttribute("class")).toBe("gx-group");
		expect(frame.getAttribute("class")).toBe("gx-frame");
		expect(group.getAttribute("rx")).toBe("12");
	});

	test("Note holds its lines in its middle", () => {
		const svg = draw(<Note about="left" height={40} lines={["one", "two"]} width={100} x={0} y={0} />);
		const lines = [...svg.querySelectorAll("text > tspan")].map((line) => line.getAttribute("y"));

		expect(svg.querySelector(".gx-note")).not.toBeNull();
		expect(lines).toEqual(["12", "28"]);
	});

	test("Note is a bubble whose bottom corner on the side of what it is about is sharp", () => {
		const box = { x: 0, y: 0, width: 100, height: 40 };
		const corners = (d: string) => d.match(/A/g).length;

		expect(corners(bubblePath(box, "left"))).toBe(3);
		expect(bubblePath(box, "left")).toMatch(/ 40H0V12A/);
		expect(corners(bubblePath(box, "right"))).toBe(3);
		expect(bubblePath(box, "right")).toMatch(/A12 12 0 0 1 100 12V40H12A/);
	});

	test("TextLines centres its lines on y and keeps bold and small runs", () => {
		const svg = draw(
			<TextLines
				className="gx-text-node"
				lineHeight={20}
				lines={[
					"first",
					[
						{ text: "bold", bold: true },
						{ text: " small", small: true },
					],
				]}
				x={50}
				y={50}
			/>,
		);
		const [first, second] = [...svg.querySelectorAll("text > tspan")];

		expect([first.getAttribute("y"), second.getAttribute("y")]).toEqual(["40", "60"]);
		expect(second.querySelector("[font-weight]").textContent).toBe("bold");
		expect(second.querySelector("[font-size]").getAttribute("font-size")).toBe("0.85em");
	});

	test("Title shows the whole text on hover only when it is cut", () => {
		expect(draw(<Title text="Plan" x={0} y={10} />).querySelector("title")).toBeNull();
		expect(
			draw(<Title fullText="Plan for the year" text="Plan for…" x={0} y={10} />).querySelector("title")
				.textContent,
		).toBe("Plan for the year");
	});
});

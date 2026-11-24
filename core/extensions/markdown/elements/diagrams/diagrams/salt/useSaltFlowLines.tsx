import { type RefObject, useLayoutEffect } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Edge, { type EdgeEnd } from "../kit/Edge";
import type { Point } from "../kit/geometry";
import { LOOP_SPREAD as LOOP, LANE_OUTSET as OUTSET, LANE_STEP as STEP } from "../kit/routing";
import { DIAGRAM_CLASS, KIT_STYLE } from "../kit/style";

const SVG = "http://www.w3.org/2000/svg";

interface Link {
	from: string;
	to: string;
	label: string;
}

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

interface Line {
	points: Point[];
	end: EdgeEnd;
	/** A line down the column, or a link beside it. */
	of: "column" | "link";
}

/** An edge of the layout that ends at a card, a caption or a step ends in an arrowhead; one into a fork does not. */
const HEADED = ["to-screen", "to-title", "to-step"];

/**
 * The lines down the column, from the boxes `renderSaltFlow` laid out for them: every edge is a straight run from
 * its top to its bottom. An outermost way of a branch turns into the fork from the column's middle, and back to it
 * where the ways meet; a way between them joins the fork straight, so no two lines run over each other.
 */
const columnLines = (flow: HTMLElement, boxOf: (element: Element) => Box): Line[] =>
	Array.from(flow.querySelectorAll<HTMLElement>(".salt-flow-edge"), (edge) => {
		const box = boxOf(edge);
		const x = (box.left + box.right) / 2;
		const end: EdgeEnd = HEADED.some((name) => edge.classList.contains(name)) ? "chevron" : "none";
		const down: Point[] = [
			[x, box.top],
			[x, box.bottom],
		];
		const arm = edge.parentElement;
		const tail = edge.classList.contains("tail");
		if (!(tail || edge.classList.contains("arm")) || !arm?.classList.contains("salt-flow-arm"))
			return { points: down, end, of: "column" };

		const branch = boxOf(arm.parentElement);
		const middle = (branch.left + branch.right) / 2;
		const arms = Array.from(arm.parentElement.children).filter((way) => !tail || way.classList.contains("reaches"));
		const outermost = arm.classList.contains("to-right")
			? arms[0] === arm
			: arm.classList.contains("to-left") && arms.at(-1) === arm;
		if (!outermost) return { points: down, end, of: "column" };
		return tail
			? { points: [...down, [middle, box.bottom]], end, of: "column" }
			: { points: [[middle, box.top], ...down], end, of: "column" };
	});

const readLinks = (flow: HTMLElement): Link[] => {
	try {
		const links = JSON.parse(flow.dataset.links ?? "[]");
		return Array.isArray(links) ? links : [];
	} catch {
		return [];
	}
};

/**
 * Draws every line of a flow with the diagram kit's Edge, once the screens are laid out: the lines down the column
 * where `renderSaltFlow` left room for them, and the links -- arrows back to an earlier screen or across to one drawn
 * elsewhere -- beside the column, from the side of one card to the side of the other, each with its label on it.
 * Only the flow `renderSaltFlow` put straight into the frame is read, never markup from inside a screen. Measured in
 * the flow's own pixels, so a mockup shrunk to the page keeps its lines on the cards.
 */
const useSaltFlowLines = (frameRef: RefObject<HTMLElement>, html: string) => {
	useLayoutEffect(() => {
		const flow = frameRef.current?.firstElementChild as HTMLElement | null;
		if (!html || !flow?.classList.contains("salt-flow")) return;
		const links = readLinks(flow);

		const clear = () => {
			for (const drawn of flow.querySelectorAll(":scope > [data-link]")) drawn.remove();
		};

		const draw = () => {
			clear();
			const frame = flow.getBoundingClientRect();
			const scale = flow.offsetWidth ? frame.width / flow.offsetWidth : 1;
			const boxOf = (element: Element): Box => {
				const box = element.getBoundingClientRect();
				return {
					left: (box.left - frame.left) / scale,
					right: (box.right - frame.left) / scale,
					top: (box.top - frame.top) / scale,
					bottom: (box.bottom - frame.top) / scale,
				};
			};
			/** The card of a screen sits in the screen's padding; a step is its own box. */
			const cards = new Map<string, Box>();
			for (const node of flow.querySelectorAll<HTMLElement>("[data-node]")) {
				cards.set(
					node.dataset.node,
					boxOf(
						node.querySelector(
							":scope > .salt > *, :scope > .salt-flow-body > .salt > *, :scope > .salt-flow-body > .salt-flow-step",
						) ?? node,
					),
				);
			}
			const all = [...cards.values()];
			const outer = {
				left: Math.min(...all.map((card) => card.left), flow.offsetWidth / 2),
				right: Math.max(...all.map((card) => card.right), flow.offsetWidth / 2),
			};
			const middle = flow.offsetWidth / 2;
			const used = { left: 0, right: 0 };
			const centre = (card: Box) => (card.top + card.bottom) / 2;
			/** Cards a link would cut through on its way from the side of `from` and `to` out to the gutter. */
			const crossed = (right: boolean, from: Box, to: Box) =>
				all.filter(
					(card) =>
						card !== from &&
						card !== to &&
						[from, to].some(
							(end) =>
								centre(end) > card.top &&
								centre(end) < card.bottom &&
								(right ? card.right > end.right : card.left < end.left),
						),
				).length;

			const svg = document.createElementNS(SVG, "svg");
			svg.setAttribute("class", `salt-flow-links ${DIAGRAM_CLASS}`);
			svg.setAttribute("aria-hidden", "true");
			svg.dataset.link = "";
			const style = document.createElementNS(SVG, "style");
			style.textContent = KIT_STYLE;
			svg.append(style);
			const labels: HTMLElement[] = [];
			const lines = columnLines(flow, boxOf);

			for (const link of links) {
				const from = cards.get(link.from);
				const to = cards.get(link.to);
				if (!from || !to) continue;
				const [onRight, onLeft] = [crossed(true, from, to), crossed(false, from, to)];
				const right =
					onRight === onLeft ? (from.left + from.right + to.left + to.right) / 4 >= middle : onRight < onLeft;
				const side = right ? 1 : -1;
				// The line keeps half its label's width off the cards, so the label sits on the line, not on a card.
				let label: HTMLElement | undefined;
				if (link.label) {
					label = document.createElement("span");
					label.className = "salt-flow-label";
					label.dataset.link = "";
					// The label is the flow's own markup: `saltInline` made it when the flow was rendered.
					label.innerHTML = link.label;
					flow.append(label);
					labels.push(label);
				}
				const room = Math.max(OUTSET, (label?.offsetWidth ?? 0) / 2 + 8);
				const x = right ? outer.right + room + STEP * used.right++ : outer.left - room - STEP * used.left++;
				const x1 = right ? from.right : from.left;
				const x2 = (right ? to.right : to.left) + side;
				let y1 = centre(from);
				let y2 = centre(to);
				if (link.from === link.to) {
					y1 += LOOP;
					y2 -= LOOP;
				}
				lines.push({
					points: [
						[x1, y1],
						[x, y1],
						[x, y2],
						[x2, y2],
					],
					end: "chevron",
					of: "link",
				});

				if (label) {
					label.style.left = `${x}px`;
					label.style.top = `${(y1 + y2) / 2}px`;
				}
			}
			// The kit's own edges, as every diagram draws them: rounded corners, the chevron, one fade for line and head.
			svg.insertAdjacentHTML(
				"beforeend",
				renderToStaticMarkup(
					<>
						{lines.map(({ points, end, of }) => (
							<Edge data-of={of} end={end} key={points.join()} points={points} />
						))}
					</>,
				),
			);
			// Under everything the flow lays out (salt.css): a card and a label are drawn over their lines.
			flow.prepend(svg);
			// From here the drawn lines stand in for the plain ones the page draws without scripts.
			flow.dataset.lines = "";

			// A long label may stick out of the flow, where the page would clip it: widen the room beside the column.
			const width = flow.offsetWidth;
			const sticksOut = Math.max(
				0,
				...labels.map((label) => {
					const x = Number.parseFloat(label.style.left);
					const half = label.offsetWidth / 2;
					return Math.max(x + half - width, half - x);
				}),
			);
			if (sticksOut > 0.5) {
				const padding = Number.parseFloat(getComputedStyle(flow).paddingLeft) || 0;
				flow.style.paddingInline = `${padding + sticksOut + 4}px`;
			}
		};

		draw();
		let frameId = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frameId);
			frameId = requestAnimationFrame(draw);
		});
		observer.observe(flow);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frameId);
			clear();
			delete flow.dataset.lines;
			flow.style.paddingInline = "";
		};
	}, [frameRef, html]);
};

export default useSaltFlowLines;

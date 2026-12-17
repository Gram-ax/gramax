import customIcons from "@components/Atoms/Icon/customIcons";
import { render } from "@testing-library/react";
import type { AnimatedIconDef } from "lucide-animated-icons/core";
import * as lucide from "lucide-react";
import type { Variants } from "motion/react";
import { animatedIconLoaders } from "./animatedIconLoaders";
import { customAnimatedIconLoaders } from "./defs";

const mockDefs = new Map<string, AnimatedIconDef>();

jest.mock("lucide-animated-icons/core", () => {
	const actual = jest.requireActual("lucide-animated-icons/core");
	return {
		...actual,
		createAnimatedIcon: (def: AnimatedIconDef) => {
			mockDefs.set(def.name, def);
			return actual.createAnimatedIcon(def);
		},
	};
});

const GEOMETRY = ["d", "cx", "cy", "r", "x", "y", "x1", "x2", "y1", "y2", "width", "height", "rx", "ry", "points"];

const CUSTOM_ATTRIBUTES = [
	"class",
	"clip-path",
	"fill",
	"opacity",
	"stroke",
	"stroke-linecap",
	"stroke-linejoin",
	"stroke-width",
	"transform",
];

const SVG_ATTRIBUTES = [
	"fill",
	"height",
	"stroke",
	"stroke-linecap",
	"stroke-linejoin",
	"stroke-width",
	"viewBox",
	"width",
];

const toPascal = (name: string) =>
	name
		.split("-")
		.map((part) => part[0].toUpperCase() + part.slice(1))
		.join("");

const customGeometry = (container: HTMLElement) =>
	Array.from(container.querySelectorAll("path, circle, rect, line, polygon"))
		.flatMap((element) => {
			const attributes = [...GEOMETRY, ...CUSTOM_ATTRIBUTES]
				.filter((attribute) => attribute !== "d")
				.map((attribute) => [attribute, element.getAttribute(attribute)])
				.filter(([, value]) => value);
			const subpaths = (element.getAttribute("d") ?? "").split(/(?=M)/).filter(Boolean);
			if (!subpaths.length) return [JSON.stringify([element.tagName, attributes])];
			return subpaths.map((d) => JSON.stringify([element.tagName, [["d", d], ...attributes]]));
		})
		.sort();

const svgAttributes = (container: HTMLElement) =>
	SVG_ATTRIBUTES.map((attribute) => [attribute, container.querySelector("svg")?.getAttribute(attribute) ?? null]);

type Bag = Record<string, unknown>;

const RESERVED = new Set(["transition", "transitionEnd"]);
const ABRUPT_EASES = new Set(["linear", "easeOut", "circOut", "backOut"]);

const isBag = (value: unknown): value is Bag => typeof value === "object" && value !== null && !Array.isArray(value);
const neutral = (key: string) => (key.startsWith("scale") || key === "opacity" || key === "pathLength" ? 1 : 0);
const last = (value: unknown) => (Array.isArray(value) ? value[value.length - 1] : value);

const sameVisual = (key: string, a: unknown, b: unknown) =>
	a === b || (key === "rotate" && typeof a === "number" && typeof b === "number" && (a - b) % 360 === 0);

const firstEase = (transition: unknown, key: string) => {
	if (!isBag(transition)) return undefined;
	const own = isBag(transition[key]) ? (transition[key] as Bag) : transition;
	if (own.type === "spring") return undefined;
	return Array.isArray(own.ease) ? own.ease[0] : own.ease;
};

const discontinuities = (variants: Variants) => {
	const rest = isBag(variants.rest) ? variants.rest : {};
	const found: string[] = [];
	for (const [name, variant] of Object.entries(variants)) {
		if (name === "rest" || !isBag(variant)) continue;
		const ends = isBag(variant.transitionEnd) ? variant.transitionEnd : {};
		for (const [key, value] of Object.entries(variant)) {
			if (RESERVED.has(key)) continue;
			const restValue = last(rest[key]) ?? neutral(key);
			const end = key in ends ? ends[key] : undefined;
			if (Array.isArray(value)) {
				if (value[0] !== restValue) found.push(`${name}.${key} starts at ${value[0]}, rest is ${restValue}`);
				const settled = end ?? last(value);
				if (!sameVisual(key, last(value), restValue) || !sameVisual(key, settled, restValue))
					found.push(`${name}.${key} ends at ${last(value)}, rest is ${restValue}`);
				const ease = firstEase(variant.transition, key);
				if (typeof ease === "string" && ABRUPT_EASES.has(ease))
					found.push(`${name}.${key} leaves rest with ${ease}`);
			} else if (end !== undefined && !sameVisual(key, value, end)) {
				found.push(`${name}.${key} snaps from ${value} to ${end}`);
			}
		}
	}
	return found;
};

describe("custom animated icons", () => {
	test.each(Object.entries(customAnimatedIconLoaders))(
		"%s keeps custom icon geometry and svg attributes",
		async (name, load) => {
			const { default: Animated } = await load();
			const Custom = customIcons[name as keyof typeof customIcons] as React.ComponentType;
			const animated = render(<Animated />).container;
			const original = render(<Custom />).container;

			expect(customGeometry(animated)).toEqual(customGeometry(original));
			expect(svgAttributes(animated)).toEqual(svgAttributes(original));
		},
	);

	test.each(Object.entries(customAnimatedIconLoaders))(
		"%s leaves and returns to rest smoothly",
		async (name, load) => {
			await load();
			const variants: Variants[] = [];
			mockDefs.get(name)?.render((part) => {
				variants.push(part);
				return {};
			});

			expect(variants.length).toBeGreaterThan(0);
			expect(variants.flatMap(discontinuities)).toEqual([]);
		},
	);

	test("every lucide icon has a loader", () => {
		const animated = new Set(Object.keys(animatedIconLoaders).map(toPascal));
		const missing = Object.keys(lucide.icons).filter((name) => !animated.has(name));

		expect(missing).toEqual([]);
	});
});

import { parseAndSanitizeSvg } from "@components/Atoms/Image/sanitizeSvg";
import {
	type CSSProperties,
	forwardRef,
	type MouseEventHandler,
	type MutableRefObject,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";

export type IsolatedSvgFit = "width" | "fill" | "contain";

interface IsolatedSvgProps {
	svg: string;
	id?: string;
	alt?: string;
	className?: string;
	style?: CSSProperties;
	fit?: IsolatedSvgFit;
	onDoubleClick?: MouseEventHandler<HTMLDivElement>;
}

type CssDeclaration = readonly [property: string, value: string];

const formatRule = (selector: string, declarations: readonly CssDeclaration[]): string =>
	`${selector} { ${declarations.map(([property, value]) => `${property}: ${value};`).join(" ")} }`;

// Reset inherited document styles so article CSS cannot leak into SVG <foreignObject>,
// while preserving visibility, pointer-events, cursor, and print-color-adjust from ancestors.
const ROOT_BASE_DECLARATIONS: readonly CssDeclaration[] = [
	["all", "initial"],
	["visibility", "inherit"],
	["pointer-events", "inherit"],
	["cursor", "inherit"],
	["print-color-adjust", "inherit"],
	["width", "100%"],
];

const SVG_BASE_DECLARATIONS: readonly CssDeclaration[] = [
	["display", "block"],
	["user-select", "none"],
	["-webkit-user-select", "none"],
];

const CENTERED_ROOT_DECLARATIONS: readonly CssDeclaration[] = [
	["display", "flex"],
	["align-items", "center"],
	["justify-content", "center"],
	["height", "100%"],
];

const FIT_DECLARATIONS: Record<IsolatedSvgFit, { root: readonly CssDeclaration[]; svg: readonly CssDeclaration[] }> = {
	width: {
		root: [["display", "block"]],
		svg: [
			["width", "100% !important"],
			["height", "auto !important"],
		],
	},
	fill: {
		root: CENTERED_ROOT_DECLARATIONS,
		svg: [
			["width", "100% !important"],
			["height", "100% !important"],
			["max-width", "none !important"],
		],
	},
	contain: {
		root: CENTERED_ROOT_DECLARATIONS,
		svg: [
			["width", "auto !important"],
			["height", "100% !important"],
			["max-width", "none !important"],
		],
	},
};

const buildShadowStyle = (fit: IsolatedSvgFit): string =>
	[
		formatRule(".svg-root", [...ROOT_BASE_DECLARATIONS, ...FIT_DECLARATIONS[fit].root]),
		formatRule(".svg-root > svg", [...SVG_BASE_DECLARATIONS, ...FIT_DECLARATIONS[fit].svg]),
	].join("\n");

const IsolatedSvg = forwardRef<HTMLDivElement, IsolatedSvgProps>((props, forwardedRef) => {
	const { svg, id, alt, className, style, fit = "width", onDoubleClick } = props;
	const hostRef = useRef<HTMLDivElement | null>(null);
	const parsed = useMemo(() => parseAndSanitizeSvg(svg), [svg]);

	const setRefs = useCallback(
		(node: HTMLDivElement | null) => {
			hostRef.current = node;
			if (!forwardedRef) return;
			if (typeof forwardedRef === "function") {
				forwardedRef(node);
			} else {
				(forwardedRef as MutableRefObject<HTMLDivElement | null>).current = node;
			}
		},
		[forwardedRef],
	);

	useLayoutEffect(() => {
		const host = hostRef.current;
		if (!host) return;

		const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		if (!parsed) {
			shadow.replaceChildren();
			return;
		}

		const doc = host.ownerDocument;
		const styleEl = doc.createElement("style");
		styleEl.textContent = buildShadowStyle(fit);

		const wrapper = doc.createElement("div");
		wrapper.className = "svg-root";
		wrapper.inert = true;
		wrapper.setAttribute("inert", "");
		wrapper.appendChild(doc.importNode(parsed, true));

		shadow.replaceChildren(styleEl, wrapper);
	}, [parsed, fit]);

	return (
		<div
			aria-label={alt || parsed?.getAttribute("aria-label") || undefined}
			className={className}
			draggable={false}
			id={id}
			onDoubleClick={onDoubleClick}
			ref={setRefs}
			role="img"
			style={style}
		/>
	);
});

export default IsolatedSvg;

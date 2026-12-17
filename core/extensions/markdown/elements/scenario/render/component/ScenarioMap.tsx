import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { cn } from "@core-ui/utils/cn";
import dagre from "@dynamicImports/dagre";
import t from "@ext/localization/locale/translate";
import createMeasureText from "@ext/markdown/elements/diagrams/diagrams/kit/measureText";
import FlowchartSvg from "@ext/markdown/elements/diagrams/diagrams/mermaid/flowchart/FlowchartSvg";
import layoutFlowchart, {
	type FlowchartLayout,
} from "@ext/markdown/elements/diagrams/diagrams/mermaid/flowchart/layoutFlowchart";
import scenarioFlowModel, {
	MISSING_PREFIX,
	type ScenarioFlowOptions,
} from "@ext/markdown/elements/scenario/logic/scenarioFlowModel";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import { DEFAULT_MAP_ZOOM, scenarioMapZoom } from "@ext/markdown/elements/scenario/render/logic/scenarioMapViewStore";
import { GlassModal } from "@ui-kit/GlassModal";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarSeparator } from "@ui-kit/GlassToolbar";
import {
	memo,
	type ReactElement,
	type PointerEvent as ReactPointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

type Dagre = typeof import("dagre");

interface ScenarioMapProps extends Omit<ScenarioFlowOptions, "only"> {
	steps: StepAttrs[];
	title?: string;
	onOpen: (stepId: string) => void;
}

interface View {
	k: number;
	x: number;
	y: number;
}

// Panning re-renders the canvas on every frame; the drawing itself stays the same.
const MapSvg = memo(FlowchartSvg);
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;
const ZOOM_STEP = 1.25;
const fadeEdges = (edge: number) =>
	[
		`linear-gradient(to right, transparent 0, #000 ${edge}px, #000 calc(100% - ${edge}px), transparent 100%)`,
		`linear-gradient(to bottom, transparent 0, #000 ${edge}px, #000 calc(100% - ${edge}px), transparent 100%)`,
	].join(", ");

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Clear of the faded edges of the frame.
const EDGE_GAP = 32;

/** No empty band along an edge: a map smaller than the frame stands in its middle, a larger one against its edges. */
const keepInFrame = (view: View, layout: FlowchartLayout, size: { width: number; height: number }): View => {
	const axis = (offset: number, map: number, frame: number) =>
		map + 2 * EDGE_GAP <= frame ? (frame - map) / 2 : clamp(offset, frame - map - EDGE_GAP, EDGE_GAP);
	return {
		...view,
		x: axis(view.x, layout.width * view.k, size.width),
		y: axis(view.y, layout.height * view.k, size.height),
	};
};

/** Print waits for the map: the layout library comes in its own chunk. */
const useDagre = (): Dagre => {
	const [lib, setLib] = useState<Dagre>(null);
	useEffect(() => {
		let alive = true;
		const load = dagre().then((loaded) => {
			if (alive) setLib(() => loaded);
		});
		ResourceService.pendingLoads.add(load);
		void load.finally(() => ResourceService.pendingLoads.delete(load));
		return () => {
			alive = false;
		};
	}, []);
	return lib;
};

export const useScenarioFlowLayout = (steps: StepAttrs[], options: ScenarioFlowOptions): FlowchartLayout => {
	const lib = useDagre();
	const { current, passed, followed, errorSteps, showMissing } = options;
	const key = [passed, followed, errorSteps].map((set) => (set ? [...set].sort().join("|") : "")).join("#");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the sets are new on every render; their content is the key
	return useMemo(() => {
		if (!lib) return null;
		const model = scenarioFlowModel(steps, { current, passed, followed, errorSteps, showMissing });
		return layoutFlowchart(model, createMeasureText(), lib);
	}, [lib, steps, current, key, showMissing]);
};

const useStepTitles = (steps: StepAttrs[]) =>
	useMemo(() => new Map(steps.map((step) => [step.id, step.title])), [steps]);

const stepAt = (target: EventTarget): string | null => {
	const id =
		target instanceof Element ? target.closest("[data-flowchart-node]")?.getAttribute("data-flowchart-node") : null;
	return id && !id.startsWith(MISSING_PREFIX) ? id : null;
};

const useFrameSize = (ref: React.RefObject<HTMLElement>) => {
	const [size, setSize] = useState({ width: 0, height: 0 });
	useLayoutEffect(() => {
		const frame = ref.current;
		if (!frame) return;
		const measure = () => setSize({ width: frame.clientWidth, height: frame.clientHeight });
		const observer = new ResizeObserver(measure);
		observer.observe(frame);
		measure();
		return () => observer.disconnect();
	}, [ref]);
	return size;
};

/** The whole map is on view: a minimap would only repeat it. */
const showsWholeMap = (layout: FlowchartLayout, view: View, size: { width: number; height: number }) =>
	view.x >= -1 &&
	view.y >= -1 &&
	view.x + layout.width * view.k <= size.width + 1 &&
	view.y + layout.height * view.k <= size.height + 1;

/** The whole map small in a corner, with the part on view framed; drag the frame or press anywhere to move there. */
const Minimap = ({
	layout,
	view,
	size,
	onMove,
}: {
	layout: FlowchartLayout;
	view: View;
	size: { width: number; height: number };
	onMove: (x: number, y: number) => void;
}) => {
	const pressed = useRef(false);
	const moveTo = (event: ReactPointerEvent<HTMLDivElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		onMove(
			((event.clientX - box.left) / box.width) * layout.width,
			((event.clientY - box.top) / box.height) * layout.height,
		);
	};
	const frame = {
		left: (-view.x / view.k / layout.width) * 100,
		top: (-view.y / view.k / layout.height) * 100,
		width: (size.width / view.k / layout.width) * 100,
		height: (size.height / view.k / layout.height) * 100,
	};
	return (
		<div
			aria-hidden
			className="scenario-map-minimap absolute bottom-2 right-2 w-12 cursor-grab touch-none overflow-hidden rounded-md border border-secondary-border bg-primary-bg shadow-xs active:cursor-grabbing"
			data-qa="qa-scenario-minimap"
			onPointerCancel={() => {
				pressed.current = false;
			}}
			onPointerDown={(event) => {
				event.stopPropagation();
				pressed.current = true;
				event.currentTarget.setPointerCapture(event.pointerId);
				moveTo(event);
			}}
			onPointerMove={(event) => pressed.current && moveTo(event)}
			onPointerUp={() => {
				pressed.current = false;
			}}
		>
			<div className="pointer-events-none">
				<MapSvg layout={layout} />
			</div>
			<div
				className="pointer-events-none absolute rounded-sm border-2 border-[hsl(var(--primary-accent))] bg-[hsl(var(--primary-accent)/0.08)]"
				style={{
					left: `${frame.left}%`,
					top: `${frame.top}%`,
					width: `${frame.width}%`,
					height: `${frame.height}%`,
				}}
			/>
		</div>
	);
};

interface MapCanvasProps {
	layout: FlowchartLayout;
	titles: Map<string, string>;
	current: string;
	onOpen: (id: string) => void;
	/** In a window of its own the wheel zooms; in the article it scrolls the page unless Ctrl or ⌘ is held. */
	wheelZooms?: boolean;
	/** The scale it opens at, asked once the map is on screen. */
	zoom: () => number;
	onZoomChange?: (zoom: number) => void;
	onExpand?: () => void;
	className?: string;
}

/** A map larger than its frame: drag it, zoom it, and it brings the current step into view. */
const MapCanvas = (props: MapCanvasProps): ReactElement => {
	const { layout, titles, current, onOpen, wheelZooms, zoom, onZoomChange, onExpand, className } = props;
	const frameRef = useRef<HTMLDivElement>(null);
	const size = useFrameSize(frameRef);
	const [view, setView] = useState<View>({ k: DEFAULT_MAP_ZOOM, x: 0, y: 0 });
	const [smooth, setSmooth] = useState(false);
	const drag = useRef<{
		x: number;
		y: number;
		vx: number;
		vy: number;
		dx: number;
		dy: number;
		frame: number;
		moved: boolean;
	}>(null);
	const dragged = useRef(false);

	const fit = useCallback(() => {
		const k = Math.min(size.width / layout.width, size.height / layout.height, 1);
		setSmooth(true);
		setView({ k, x: (size.width - layout.width * k) / 2, y: (size.height - layout.height * k) / 2 });
	}, [layout, size]);

	const centerOn = useCallback(
		(id: string, animate: boolean, k?: number) => {
			const node = layout.nodes.find((item) => item.id === id);
			if (!node || !size.width) return;
			setSmooth(animate);
			// The step sits in the upper third: its answers lead down.
			setView((old) => {
				const scale = k ?? old.k;
				const view = { k: scale, x: size.width / 2 - node.x * scale, y: size.height / 3 - node.y * scale };
				return keepInFrame(view, layout, size);
			});
		},
		[layout, size],
	);

	const moveTo = (x: number, y: number) => {
		setSmooth(false);
		setView((old) => ({ ...old, x: size.width / 2 - x * old.k, y: size.height / 2 - y * old.k }));
	};

	const placed = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: reports the scale only, not the callback's identity
	useEffect(() => {
		if (placed.current) onZoomChange?.(view.k);
	}, [view.k]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: follows the current step and the size of the frame only
	useEffect(() => {
		if (!size.width) return;
		centerOn(current, placed.current, placed.current ? undefined : zoom());
		placed.current = true;
	}, [current, size.width, size.height]);

	const zoomAt = useCallback(
		(factor: number, px = size.width / 2, py = size.height / 2) => {
			setSmooth(false);
			setView((old) => {
				const k = clamp(old.k * factor, MIN_ZOOM, MAX_ZOOM);
				return { k, x: px - ((px - old.x) * k) / old.k, y: py - ((py - old.y) * k) / old.k };
			});
		},
		[size],
	);

	useEffect(() => {
		const frame = frameRef.current;
		if (!frame) return;
		const onWheel = (event: WheelEvent) => {
			if (!wheelZooms && !event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			const box = frame.getBoundingClientRect();
			zoomAt(Math.exp(-event.deltaY * 0.0015), event.clientX - box.left, event.clientY - box.top);
		};
		frame.addEventListener("wheel", onWheel, { passive: false });
		return () => frame.removeEventListener("wheel", onWheel);
	}, [wheelZooms, zoomAt]);

	// The steps on the map are buttons named by their titles: reachable from the keyboard and by their names
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new layout draws new nodes to name
	useEffect(() => {
		const svg = frameRef.current?.querySelector("svg");
		if (!svg) return;
		svg.setAttribute("role", "group");
		for (const node of svg.querySelectorAll<SVGGElement>("[data-flowchart-node]")) {
			const id = node.getAttribute("data-flowchart-node");
			if (id.startsWith(MISSING_PREFIX)) continue;
			node.setAttribute("role", "button");
			node.setAttribute("tabindex", "0");
			node.setAttribute("aria-label", titles.get(id) || "—");
			if (id === current) node.setAttribute("aria-current", "step");
			else node.removeAttribute("aria-current");
		}
	}, [layout, titles, current]);

	return (
		<div className={cn("scenario-map-canvas relative overflow-hidden rounded-lg bg-secondary-bg", className)}>
			<div
				className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing [&_[data-flowchart-node]]:cursor-pointer"
				onClick={(event) => {
					if (dragged.current) return;
					const id = stepAt(event.target);
					if (id) onOpen(id);
				}}
				onKeyDown={(event) => {
					if (event.key !== "Enter" && event.key !== " ") return;
					const id = stepAt(event.target);
					if (!id) return;
					event.preventDefault();
					onOpen(id);
				}}
				onPointerCancel={() => {
					drag.current = null;
				}}
				onPointerDown={(event) => {
					if (event.button !== 0) return;
					dragged.current = false;
					drag.current = {
						x: event.clientX,
						y: event.clientY,
						vx: view.x,
						vy: view.y,
						dx: 0,
						dy: 0,
						frame: 0,
						moved: false,
					};
				}}
				onPointerMove={(event) => {
					const state = drag.current;
					if (!state) return;
					const dx = event.clientX - state.x;
					const dy = event.clientY - state.y;
					if (!state.moved && Math.hypot(dx, dy) < 4) return;
					if (!state.moved) event.currentTarget.setPointerCapture(event.pointerId);
					state.moved = true;
					dragged.current = true;
					state.dx = dx;
					state.dy = dy;
					if (state.frame) return;
					state.frame = requestAnimationFrame(() => {
						state.frame = 0;
						setSmooth(false);
						setView((old) => ({ ...old, x: state.vx + state.dx, y: state.vy + state.dy }));
					});
				}}
				onPointerUp={() => {
					drag.current = null;
				}}
				ref={frameRef}
				style={{ maskImage: fadeEdges(28), WebkitMaskImage: fadeEdges(28), maskComposite: "intersect" }}
			>
				<div
					className={smooth ? "transition-transform duration-300 ease-out" : undefined}
					style={{
						width: layout.width,
						transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
						transformOrigin: "0 0",
					}}
				>
					<MapSvg layout={layout} />
				</div>
			</div>
			<GlassToolbar className="absolute bottom-2 left-1/2 h-8 -translate-x-1/2 p-0.5">
				<GlassToolbarButton
					onClick={() => zoomAt(1 / ZOOM_STEP)}
					tooltipText={t("editor.scenario.map-zoom-out")}
				>
					<GlassToolbarIcon icon="minus" />
				</GlassToolbarButton>
				<GlassToolbarButton onClick={() => zoomAt(ZOOM_STEP)} tooltipText={t("editor.scenario.map-zoom-in")}>
					<GlassToolbarIcon icon="plus" />
				</GlassToolbarButton>
				<GlassToolbarSeparator />
				<GlassToolbarButton onClick={fit} tooltipText={t("editor.scenario.map-fit")}>
					<GlassToolbarIcon icon="scan" />
				</GlassToolbarButton>
				<GlassToolbarButton
					onClick={() => centerOn(current, true, Math.max(view.k, zoom()))}
					tooltipText={t("editor.scenario.map-current")}
				>
					<GlassToolbarIcon icon="locate-fixed" />
				</GlassToolbarButton>
				{onExpand && (
					<>
						<GlassToolbarSeparator />
						<GlassToolbarButton onClick={onExpand} tooltipText={t("editor.scenario.map-expand")}>
							<GlassToolbarIcon icon="maximize-2" />
						</GlassToolbarButton>
					</>
				)}
			</GlassToolbar>
			{size.width > 0 && !showsWholeMap(layout, view, size) && (
				<Minimap layout={layout} onMove={moveTo} size={size} view={view} />
			)}
		</div>
	);
};

const windowZoom = () => 1;
const readerZoom = () => scenarioMapZoom.getState().zoom;
const saveReaderZoom = (zoom: number) => scenarioMapZoom.setState({ zoom });

/** The whole map in a window over the article: look around, open a step, and the window stays. */
const MapWindow = ({ props, onClose }: { props: ScenarioMapProps; onClose: () => void }): ReactElement => {
	const layout = useScenarioFlowLayout(props.steps, props);
	const titles = useStepTitles(props.steps);
	return (
		<GlassModal
			about={{ text: t("editor.scenario.about") }}
			icon="git-fork"
			kind={t("editor.scenario.name")}
			name={props.title}
			onClose={onClose}
		>
			{layout && (
				<MapCanvas
					className="flex-1 rounded-none bg-transparent"
					current={props.current}
					layout={layout}
					onOpen={props.onOpen}
					titles={titles}
					wheelZooms
					zoom={windowZoom}
				/>
			)}
		</GlassModal>
	);
};

/** The map beside the steps: the part around the current step, readable, and the whole map a click away. */
const ScenarioMap = (props: ScenarioMapProps): ReactElement => {
	const [expanded, setExpanded] = useState(false);
	const layout = useScenarioFlowLayout(props.steps, props);
	const titles = useStepTitles(props.steps);
	const close = useCallback(() => setExpanded(false), []);
	return (
		<nav aria-label={t("editor.scenario.map")} className="scenario-map h-full" contentEditable={false}>
			{layout && (
				<MapCanvas
					className="h-full min-h-[22rem] md:max-h-[80vh]"
					current={props.current}
					layout={layout}
					onExpand={() => setExpanded(true)}
					onOpen={props.onOpen}
					onZoomChange={saveReaderZoom}
					titles={titles}
					zoom={readerZoom}
				/>
			)}
			{expanded && <MapWindow onClose={close} props={props} />}
		</nav>
	);
};

/** On paper the map comes first, the full width of the page: the whole conversation before its steps. */
export const ScenarioPrintMap = ({ steps }: { steps: StepAttrs[] }): ReactElement => {
	const none = useMemo(() => new Set<string>(), []);
	const layout = useScenarioFlowLayout(steps, { current: "", passed: none, followed: none });
	return (
		<figure aria-label={t("editor.scenario.map")} className="scenario-print-map mb-4">
			{layout && <FlowchartSvg layout={layout} />}
		</figure>
	);
};

export default ScenarioMap;

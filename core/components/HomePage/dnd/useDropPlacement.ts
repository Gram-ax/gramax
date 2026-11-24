import type { ClientRect } from "@dnd-kit/core";
import { useEffect, useMemo, useRef } from "react";
import type { HomeItem, HomeSections } from "../utils/homeLayoutTypes";
import { type GridMetrics, readGridMetrics } from "../widgets/gridMetrics";
import {
	applyDrop,
	type DraggedItem,
	type DropPlan,
	findDraggedSection,
	isSamePlan,
	planDrop,
	type SectionGrid,
} from "./dropPlan";

const DWELL_MS = 150;

type Session = {
	dragged: DraggedItem;
	metrics: GridMetrics;
	box: { x: number; y: number } | null;
	pending: DropPlan | null;
	frame: number;
	timer: number;
};

const sectionGridNodes = () => {
	const nodes = new Map<string, HTMLElement>();
	for (const node of document.querySelectorAll<HTMLElement>("[data-home-section]")) {
		const { homeSection } = node.dataset;
		if (homeSection) nodes.set(homeSection, node);
	}
	return nodes;
};

const readSectionGrids = () => {
	const grids = new Map<string, SectionGrid>();
	for (const [id, node] of sectionGridNodes()) {
		const { left, top, height } = node.getBoundingClientRect();
		grids.set(id, { left, top, height });
	}
	return grids;
};

const stopTimers = (session: Session) => {
	cancelAnimationFrame(session.frame);
	window.clearTimeout(session.timer);
	session.frame = 0;
	session.pending = null;
};

export const useDropPlacement = (
	getSections: () => HomeSections,
	isDrawn: (item: HomeItem) => boolean,
	reorder: (updater: (prev: HomeSections) => HomeSections) => void,
) => {
	const sessionRef = useRef<Session | null>(null);

	useEffect(
		() => () => {
			if (sessionRef.current) stopTimers(sessionRef.current);
		},
		[],
	);

	return useMemo(() => {
		const plan = (session: Session) =>
			session.box
				? planDrop(getSections(), session.dragged, session.box, {
						grids: readSectionGrids(),
						metrics: session.metrics,
						isDrawn,
					})
				: null;

		const apply = (session: Session, next: DropPlan) => reorder((prev) => applyDrop(prev, session.dragged, next));

		const evaluate = () => {
			const session = sessionRef.current;
			if (!session) return;
			session.frame = 0;
			const next = plan(session);
			if (!next || (session.pending && isSamePlan(session.pending, next))) return;
			window.clearTimeout(session.timer);
			session.pending = next.type === "stay" ? null : next;
			if (!session.pending) return;
			session.timer = window.setTimeout(() => {
				session.pending = null;
				apply(session, next);
			}, DWELL_MS);
		};

		return {
			start(dragged: DraggedItem) {
				if (sessionRef.current) stopTimers(sessionRef.current);
				const section = findDraggedSection(getSections(), dragged);
				const grid = section && sectionGridNodes().get(section.id);
				sessionRef.current = grid
					? { dragged, metrics: readGridMetrics(grid), box: null, pending: null, frame: 0, timer: 0 }
					: null;
			},

			move(box: ClientRect | null) {
				const session = sessionRef.current;
				if (!session || !box) return;
				session.box = { x: box.left, y: box.top };
				if (!session.frame) session.frame = requestAnimationFrame(evaluate);
			},

			hold() {
				if (sessionRef.current) stopTimers(sessionRef.current);
			},

			finish() {
				const session = sessionRef.current;
				if (!session) return;
				sessionRef.current = null;
				stopTimers(session);
				const final = plan(session);
				if (final && final.type !== "stay") apply(session, final);
			},

			cancel() {
				if (sessionRef.current) stopTimers(sessionRef.current);
				sessionRef.current = null;
			},
		};
	}, [getSections, isDrawn, reorder]);
};

import { useEditorStore } from "@core-ui/stores/EditorStore";
import { useRevisionBarInfo } from "@ext/git/actions/Revisions/logic/hooks/useRevisionBarInfo";
import {
	DiffNavigationBar,
	type DiffNavigationBarNavigation,
	type DiffNavigationBarRevision,
} from "@ext/git/core/Diff/components/DiffNavigationBar";
import { setOnlyChangesEnabled, useOnlyChangesEnabled } from "@ext/git/core/Diff/components/store/DiffOnlyChangesStore";
import { openConflictAt } from "@ext/git/core/Diff/components/store/OpenConflictStore";
import { type ChangeStop, nextStopIndex } from "@ext/git/core/Diff/logic/changeStops";
import { expandDeletedAt } from "@ext/git/core/Diff/logic/collapseDeleted";
import { onlyChangesKey, setOnlyChanges, visiblePos } from "@ext/git/core/Diff/logic/onlyChanges";
import scrollToDiff from "@ext/git/core/Diff/logic/scrollToDiff";
import t from "@ext/localization/locale/translate";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";

const DASH = "–";

interface DiffNavigationPanelProps {
	editor?: Editor | null;
	revision?: DiffNavigationBarRevision;
}

const NO_STOPS: ChangeStop[] = [];

const TARGET_CLASS = "diff-line-target";
const TARGET_MS = 1200;

const highlightLine = (pos: number) => {
	const element = document.querySelector<HTMLElement>(`[data-type="diff-line"][data-from="${pos}"]`);
	if (!element) return;
	element.classList.add(TARGET_CLASS);
	setTimeout(() => element.classList.remove(TARGET_CLASS), TARGET_MS);
};

const DiffNavigationPanel = ({ editor, revision }: DiffNavigationPanelProps) => {
	const enabled = useOnlyChangesEnabled();

	const [stops, setStops] = useState<ChangeStop[]>(NO_STOPS);
	const [current, setCurrent] = useState<number | null>(null);
	const anchorRef = useRef<number | null>(null);
	const signatureRef = useRef("");

	useEffect(() => {
		if (!editor || editor.isDestroyed) {
			setStops(NO_STOPS);
			return;
		}

		const sync = () => {
			const next = onlyChangesKey.getState(editor.state)?.stops ?? NO_STOPS;
			setStops((previous) => {
				if (previous === next) return previous;

				const signature = next.map((stop) => stop.pos).join(",");
				if (signature !== signatureRef.current) {
					signatureRef.current = signature;
					setCurrent(null);
				}

				return next;
			});
		};

		sync();
		editor.on("transaction", sync);
		return () => {
			editor.off("transaction", sync);
		};
	}, [editor]);

	useEffect(() => {
		return () => setOnlyChangesEnabled(false);
	}, []);

	useEffect(() => {
		if (!editor || editor.isDestroyed) return;

		setOnlyChanges(editor.view, enabled);

		const anchor = anchorRef.current;
		anchorRef.current = null;
		if (anchor !== null) scrollToDiff(editor.view, visiblePos(editor.view.state, anchor));
	}, [enabled, editor]);

	const hasNavigation = Boolean(editor && !editor.isDestroyed && (stops.length || enabled));
	if (!hasNavigation && !revision) return null;

	const go = (direction: 1 | -1) => {
		if (!editor || editor.isDestroyed) return;
		const index = nextStopIndex(stops.length, current, direction);
		if (index === null) return;

		setCurrent(index);

		const stop = stops[index];
		const view = editor.view;

		if (stop.isDeleted) {
			const key = expandDeletedAt(view, stop.pos);
			const marker = key && view.dom.querySelector<HTMLElement>(`.diff-deleted-marker[data-diff-key="${key}"]`);
			if (marker) {
				scrollToDiff(view, marker);
				return;
			}
		}

		scrollToDiff(view, visiblePos(view.state, stop.pos));
		highlightLine(stop.pos);
		openConflictAt(stop.panel ?? stop.pos);
	};

	const toggle = () => {
		if (!editor || editor.isDestroyed) return;
		const view = editor.view;
		const box = view.dom.getBoundingClientRect();
		const top = Math.max(box.top, 0) + 1;
		anchorRef.current = view.posAtCoords({ left: box.left + 1, top })?.pos ?? null;
		setOnlyChangesEnabled(!enabled);
	};

	const hasStops = stops.length > 0;
	const counter = hasStops ? (current === null ? DASH : String(current + 1)) : "0";
	const toggleLabel = enabled ? t("diff.only-changes.expand") : t("diff.only-changes.collapse");

	const navigation: DiffNavigationBarNavigation | undefined = hasNavigation
		? {
				counter,
				total: stops.length,
				hasStops,
				onlyChangesEnabled: enabled,
				counterTitle: t("diff.only-changes.title"),
				previousLabel: t("diff.only-changes.previous"),
				nextLabel: t("diff.only-changes.next"),
				toggleLabel,
				onPrevious: () => go(-1),
				onNext: () => go(1),
				onToggleOnlyChanges: toggle,
			}
		: undefined;

	return (
		<DiffNavigationBar
			ariaLabel={navigation ? t("diff.only-changes.panel") : t("git.history.name")}
			navigation={navigation}
			revision={revision}
		/>
	);
};

export const ArticleDiffNavigation = () => {
	const editor = useEditorStore((state) => state.editor);
	const revisionBar = useRevisionBarInfo();
	const liveEditor = editor && !editor.isDestroyed ? editor : null;

	if (!liveEditor && !revisionBar) return null;

	const revision: DiffNavigationBarRevision | undefined = revisionBar
		? {
				info: revisionBar.info,
				exitLabel: t("git.revisions.return-to-current"),
				onExit: revisionBar.onExit,
			}
		: undefined;

	return (
		<DiffNavigationPanel editor={liveEditor} key={liveEditor?.instanceId ?? "revision-only"} revision={revision} />
	);
};

export default DiffNavigationPanel;

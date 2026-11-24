import { useCallback, useMemo, useState } from "react";
import type { HeaderActionEntry, PanelHeaderActionsScope } from "./PanelHeaderActionsContext";

type Entries = ReadonlyMap<string, HeaderActionEntry>;

const NO_ENTRIES: Entries = new Map();

const byDocumentOrder = ([, a]: [string, HeaderActionEntry], [, b]: [string, HeaderActionEntry]) =>
	a.marker.compareDocumentPosition(b.marker) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;

const isSameEntry = (a: HeaderActionEntry | undefined, b: HeaderActionEntry) =>
	a?.marker === b.marker && a.width === b.width && a.indicator === b.indicator;

type ScopeOverflow = Pick<
	PanelHeaderActionsScope,
	"hiddenCount" | "overflowAnchorRef" | "openRequest" | "requestOpen" | "consumeOpenRequest"
>;

export const useHeaderActionsScope = (placement: PanelHeaderActionsScope["placement"], overflow: ScopeOverflow) => {
	const [entries, setEntries] = useState<Entries>(NO_ENTRIES);
	const { hiddenCount, overflowAnchorRef, openRequest, requestOpen, consumeOpenRequest } = overflow;

	const register = useCallback((key: string, entry: HeaderActionEntry) => {
		setEntries((previous) => {
			if (isSameEntry(previous.get(key), entry)) return previous;
			return new Map(previous).set(key, entry);
		});
	}, []);

	const unregister = useCallback((key: string) => {
		setEntries((previous) => {
			if (!previous.has(key)) return previous;
			const next = new Map(previous);
			next.delete(key);
			return next;
		});
	}, []);

	const ordered = useMemo(() => [...entries].sort(byDocumentOrder), [entries]);

	const scope = useMemo<PanelHeaderActionsScope>(
		() => ({
			placement,
			hiddenCount,
			rankFromEnd: new Map(ordered.map(([key], index) => [key, ordered.length - 1 - index])),
			register,
			unregister,
			overflowAnchorRef,
			openRequest,
			requestOpen,
			consumeOpenRequest,
		}),
		[
			placement,
			hiddenCount,
			ordered,
			register,
			unregister,
			overflowAnchorRef,
			openRequest,
			requestOpen,
			consumeOpenRequest,
		],
	);

	const widths = useMemo(() => ordered.map(([, entry]) => entry.width), [ordered]);
	const hiddenIndicator = ordered.some(
		([, entry], index) => entry.indicator && ordered.length - 1 - index < hiddenCount,
	);

	return { scope, widths, hiddenIndicator };
};

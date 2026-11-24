import { type ReactNode, type RefObject, useId, useLayoutEffect, useRef, useState } from "react";
import { HEADER_ACTION_WIDTH } from "../../constants";
import { PanelHeaderActionPresence } from "./PanelHeaderActionPresence";
import { type PanelHeaderActionsScope, usePanelHeaderActionsScope } from "./PanelHeaderActionsContext";

export interface HeaderActionOverflow {
	overflowed: boolean;
	anchorRef: RefObject<HTMLButtonElement> | null;
	openRequested: boolean;
	consumeOpenRequest: () => void;
}

export interface HeaderActionMenuSlot {
	first: boolean;
	requestOpen: () => void;
}

interface PanelHeaderCollapsibleProps {
	inline: ReactNode;
	menu: ReactNode | ((slot: HeaderActionMenuSlot) => ReactNode);
	persistent?: (overflow: HeaderActionOverflow) => ReactNode;
	indicator?: boolean;
	measured?: boolean;
}

const STANDALONE: HeaderActionOverflow = {
	overflowed: false,
	anchorRef: null,
	openRequested: false,
	consumeOpenRequest: () => {},
};

export const PanelHeaderCollapsible = (props: PanelHeaderCollapsibleProps) => {
	const scope = usePanelHeaderActionsScope();

	if (!scope)
		return (
			<>
				{props.inline}
				{props.persistent?.(STANDALONE)}
			</>
		);

	return <ScopedAction {...props} scope={scope} />;
};

const ScopedAction = ({
	scope,
	inline,
	menu,
	persistent,
	indicator = false,
	measured = false,
}: PanelHeaderCollapsibleProps & { scope: PanelHeaderActionsScope }) => {
	const key = useId();
	const markerRef = useRef<HTMLSpanElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(HEADER_ACTION_WIDTH);
	const { register, unregister } = scope;

	const rank = scope.rankFromEnd.get(key);
	const overflowed = rank !== undefined && rank < scope.hiddenCount;

	useLayoutEffect(() => {
		register(key, { marker: markerRef.current, width, indicator });
	}, [register, key, width, indicator]);

	useLayoutEffect(() => () => unregister(key), [unregister, key]);

	useLayoutEffect(() => {
		if (!measured || overflowed || !contentRef.current) return;
		setWidth(contentRef.current.offsetWidth);
	});

	if (scope.placement === "menu") {
		const slot: HeaderActionMenuSlot = {
			first: rank === scope.hiddenCount - 1,
			requestOpen: () => scope.requestOpen(rank),
		};

		return (
			<>
				<span hidden ref={markerRef} />
				{overflowed && (typeof menu === "function" ? menu(slot) : menu)}
			</>
		);
	}

	return (
		<>
			<span hidden ref={markerRef} />
			<PanelHeaderActionPresence hiddenCount={scope.hiddenCount} visible={!overflowed}>
				{measured ? (
					<div className="flex items-center" ref={contentRef}>
						{inline}
					</div>
				) : (
					inline
				)}
			</PanelHeaderActionPresence>
			{persistent?.({
				overflowed,
				anchorRef: scope.overflowAnchorRef,
				openRequested: overflowed && scope.openRequest === rank,
				consumeOpenRequest: scope.consumeOpenRequest,
			})}
		</>
	);
};

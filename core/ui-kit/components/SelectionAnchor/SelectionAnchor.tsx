import type { PointerEventHandler, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SelectionSpot } from "./useSelectionSpot";

interface SelectionAnchorProps {
	spot: SelectionSpot<unknown>;
	onPointerDown?: PointerEventHandler<HTMLDivElement>;
	children: ReactNode;
}

/** Stands its content centered just above the selection, over the page. */
export const SelectionAnchor = ({ spot, onPointerDown, children }: SelectionAnchorProps) =>
	createPortal(
		<div
			className="fixed z-50 -mt-1.5 -translate-x-1/2 -translate-y-full"
			onPointerDown={onPointerDown}
			style={{ top: spot.top, left: spot.left }}
		>
			{children}
		</div>,
		document.body,
	);

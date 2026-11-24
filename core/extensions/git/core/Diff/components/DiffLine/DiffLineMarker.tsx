import Icon from "@components/Atoms/Icon";
import type { DiffLineType } from "@ext/git/core/Diff/logic/model/DiffLine";
import { tv } from "tailwind-variants";

const marker = tv({
	base: "h-[inherit]",
	variants: {
		type: {
			added: "w-[3px] rounded-[2px] bg-[var(--color-status-new)]",
			modified: "w-[3px] rounded-[2px] bg-[var(--color-status-modified)]",
			breadcrumb: "w-[3px] rounded-[2px] bg-[var(--color-status-rename)]",
			deleted: "w-1 border-solid border-transparent border-l-[var(--color-status-deleted)]",
			comment: "flex items-center",
			conflict: "w-[3px] rounded-[2px] bg-[hsl(var(--status-warning))]",
		},
		resolved: {
			true: "bg-[var(--color-status-new)]",
		},
	},
});

const ACCENT = "var(--color-text-accent)";

export const DiffLineMarker = ({
	type,
	height = 0,
	resolved,
}: {
	type: DiffLineType;
	height?: number;
	resolved?: boolean;
}) => {
	if (type === "comment")
		return (
			<div className={marker({ type })} data-diff-marker style={{ height }}>
				<Icon code="message-square" size="12px" svgStyle={{ color: ACCENT, fill: ACCENT }} />
			</div>
		);

	return (
		<div
			className={marker({ resolved, type })}
			data-diff-marker
			style={type === "deleted" ? { borderWidth: height } : undefined}
		/>
	);
};

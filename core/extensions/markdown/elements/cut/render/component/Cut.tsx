import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";

const BG = "bg-[rgb(0_134_255/15%)] pt-px pb-[3.2px]";

interface CutProps {
	text: string;
	expanded: boolean;
	children?: ReactNode;
	isInline?: boolean;
	onUpdate?: (isExpanded: boolean) => void;
	className?: string;
}

const Cut = ({ text, expanded, children, isInline, onUpdate, className }: CutProps): ReactElement => {
	const [isExpanded, setExpanded] = useState(expanded);
	useEffect(() => {
		setExpanded(expanded);
	}, [expanded]);

	return isInline ? (
		<span className={className} data-collapsed={isExpanded ? undefined : "true"}>
			<a
				className={cn(
					"cursor-pointer select-none [&>span]:pl-0 [&>svg]:text-[13px]",
					isExpanded && BG,
					isExpanded && "in-mp",
				)}
				// biome-ignore lint/a11y/useValidAnchor: pre-existing inline cut toggle; this change only swaps its icon
				onClick={() => {
					setExpanded(!isExpanded);
					onUpdate?.(!isExpanded);
				}}
			>
				<span>{isExpanded ? t("hide") : text}</span>
				<Icon icon={isExpanded ? "chevron-left" : "chevron-right"} size="em" />
			</a>
			{isExpanded && <span className={BG}>{children}</span>}
		</span>
	) : (
		<div className={`admonition admonition-cut admonition-column`} data-collapsed={isExpanded ? undefined : "true"}>
			<div
				className="admonition-heading"
				contentEditable={false}
				onClick={() => {
					setExpanded(!isExpanded);
					onUpdate?.(!isExpanded);
				}}
			>
				<div className="admonition-icon">
					<Icon icon={isExpanded ? "chevron-down" : "chevron-right"} size="em" />
				</div>
				<h5>{text}</h5>
			</div>
			{isExpanded && (
				<div className="admonition-content">
					<p className="paragraph">{children}</p>
				</div>
			)}
		</div>
	);
};

export default Cut;

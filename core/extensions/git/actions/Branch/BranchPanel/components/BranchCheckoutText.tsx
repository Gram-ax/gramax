import SmallFence from "@components/Labels/SmallFence";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { Fragment, type ReactNode } from "react";

const BranchName = ({ name }: { name: string }) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<span className="inline-flex min-w-0 max-w-full align-middle">
				<SmallFence fixWidth overflow="hidden" value={name} />
			</span>
		</TooltipTrigger>
		<TooltipContent>{name}</TooltipContent>
	</Tooltip>
);

export const renderWithBranches = (template: string, branches: Record<string, string>): ReactNode => {
	const nodes: ReactNode[] = [];
	for (const part of template.split(/(\{\{\w+\}\})/)) {
		const name = part.startsWith("{{") ? branches[part.slice(2, -2)] : undefined;
		nodes.push(
			name === undefined ? (
				<Fragment key={nodes.length}>{part}</Fragment>
			) : (
				<BranchName key={nodes.length} name={name} />
			),
		);
	}
	return nodes;
};

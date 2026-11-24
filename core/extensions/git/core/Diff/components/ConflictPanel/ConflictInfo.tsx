import { ConflictSwatch } from "@ext/git/core/Diff/components/ConflictPanel/ConflictPanelHeader";

interface ConflictInfoProps {
	hereLabel: string;
	here: string;
	howLabel: string;
	why: string;
	onlyMine: string;
	onlyIncoming: string;
	pending: string;
}

const Label = ({ children }: { children: string }) => <div className="text-xs font-medium opacity-70">{children}</div>;

export const ConflictInfo = ({
	here,
	hereLabel,
	howLabel,
	onlyIncoming,
	onlyMine,
	pending,
	why,
}: ConflictInfoProps) => (
	<div className="flex flex-col gap-2 py-1 text-left">
		<div className="flex flex-col gap-0.5">
			<Label>{hereLabel}</Label>
			<p className="text-sm">{here}</p>
		</div>
		<hr className="m-0 h-px border-0 bg-current opacity-20" />
		<div className="flex flex-col gap-0.5 text-xs">
			<Label>{howLabel}</Label>
			<p>{why}</p>
			<p className="flex items-center gap-1.5">
				<ConflictSwatch tone="mine" />
				{onlyMine}
			</p>
			<p className="flex items-center gap-1.5">
				<ConflictSwatch tone="incoming" />
				{onlyIncoming}
			</p>
			<p>{pending}</p>
		</div>
	</div>
);

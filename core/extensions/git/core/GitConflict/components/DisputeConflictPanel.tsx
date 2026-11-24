import { ConflictInfo } from "@ext/git/core/Diff/components/ConflictPanel/ConflictInfo";
import {
	ConflictPanelHeader,
	type ConflictVersion,
} from "@ext/git/core/Diff/components/ConflictPanel/ConflictPanelHeader";
import {
	type ConflictPropertyRow,
	ConflictPropertyRows,
	type ConflictPropertySide,
} from "@ext/git/core/GitConflict/components/ConflictPropertyRows";
import t from "@ext/localization/locale/translate";
import { useState } from "react";

interface DisputeConflictPanelProps {
	rows: ConflictPropertyRow[];
	chosen: ConflictPropertySide | null;
	author: string;
	date: string | null;
	onPick: (rows: ConflictPropertyRow[], side: ConflictPropertySide) => void;
}

export const DisputeConflictPanel = ({ author, chosen, date, onPick, rows }: DisputeConflictPanelProps) => {
	const [preview, setPreview] = useState<ConflictPropertySide | null>(null);
	const versions: ConflictVersion<ConflictPropertySide>[] = [
		{ label: t("diff.conflict.panel.mine"), tone: "mine", value: "mine" },
		{ date, label: author, tone: "incoming", value: "incoming" },
	];

	return (
		<>
			<ConflictPanelHeader<ConflictPropertySide>
				chosen={chosen}
				info={
					<ConflictInfo
						here={t("diff.conflict.panel.kind.settings.detail")}
						hereLabel={t("diff.conflict.panel.here")}
						howLabel={t("diff.conflict.panel.how")}
						onlyIncoming={t("diff.conflict.panel.how-incoming")}
						onlyMine={t("diff.conflict.panel.how-mine")}
						pending={t("diff.conflict.panel.how-default")}
						why={t("diff.conflict.panel.how-why")}
					/>
				}
				infoLabel={t("diff.conflict.panel.info")}
				onChoose={(side) => {
					setPreview(null);
					onPick(rows, side);
				}}
				onPreview={setPreview}
				title={t("diff.conflict.panel.title", { summary: t("diff.conflict.panel.kind.settings.summary") })}
				versions={versions}
				versionsLabel={t("diff.conflict.panel.versions")}
			/>
			<div className="border-t border-secondary-border">
				<ConflictPropertyRows
					emptyLabel={t("diff.conflict.panel.no-value")}
					onPick={(key, side) =>
						onPick(
							rows.filter((row) => row.key === key),
							side,
						)
					}
					pickLabel={t("diff.conflict.panel.pick-value")}
					preview={preview}
					rows={rows}
				/>
			</div>
		</>
	);
};

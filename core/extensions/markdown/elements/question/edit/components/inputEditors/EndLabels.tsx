import t from "@ext/localization/locale/translate";
import type { Node } from "@tiptap/pm/model";
import { InlineValueInput } from "./InlineValueInput";

interface EndLabelsProps {
	node: Node;
	onChange: (patch: { minLabel?: string | null; maxLabel?: string | null }) => void;
}

export const EndLabels = ({ node, onChange }: EndLabelsProps) => (
	<div className="flex justify-between gap-4 text-sm">
		<InlineValueInput
			label={t("editor.question.scale.min-label")}
			onCommit={(text) => onChange({ minLabel: text.trim() || null })}
			placeholder={t("editor.question.scale.min-label")}
			value={node.attrs.minLabel ?? ""}
		/>
		<InlineValueInput
			className="text-right"
			label={t("editor.question.scale.max-label")}
			onCommit={(text) => onChange({ maxLabel: text.trim() || null })}
			placeholder={t("editor.question.scale.max-label")}
			value={node.attrs.maxLabel ?? ""}
		/>
	</div>
);

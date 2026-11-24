import { SearchSelectTag } from "@ui-kit/SearchSelect";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { RenderTagProps } from "ics-ui-kit/components/tag-input";

export const renderTruncatedTag = ({ tag, index, onClose, onEdit, readonly, isFocused }: RenderTagProps) => (
	<div className="flex min-w-0 max-w-full *:min-w-0 *:max-w-full [&>div>:not(:first-child)]:shrink-0" key={index}>
		<SearchSelectTag isFocused={isFocused} onClose={onClose} onLabelClick={() => onEdit?.()} readonly={readonly}>
			<TextOverflowTooltip className="block" tooltipClassName="break-words">
				{tag}
			</TextOverflowTooltip>
		</SearchSelectTag>
	</div>
);

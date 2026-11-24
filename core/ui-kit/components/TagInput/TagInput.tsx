import { type TagInputProps, TagInput as UiKitTagInput } from "ics-ui-kit/components/tag-input";
import { forwardRef } from "react";

export const TagInput = forwardRef<HTMLDivElement, TagInputProps>((props, ref) => (
	<div className="min-w-0 w-full [&>div>[contenteditable=true]]:min-w-0 [&>div>[contenteditable=true]]:max-w-full [&>div>[contenteditable=true]]:overflow-x-auto [&>div>[contenteditable=true]]:whitespace-nowrap [&>div>[contenteditable=true]]:[scrollbar-width:none]">
		<UiKitTagInput {...props} ref={ref} />
	</div>
));

TagInput.displayName = "TagInput";

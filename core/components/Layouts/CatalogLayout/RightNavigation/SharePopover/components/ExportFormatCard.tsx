import type { ExportFileFormat } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import { Icon } from "@ui-kit/Icon";
import { RadioGroupItem } from "@ui-kit/RadioGroup";

export const ExportFormatCard = ({
	description,
	title,
	value,
	checked,
}: {
	description: string;
	title: string;
	value: ExportFileFormat;
	checked: boolean;
}) => (
	<label
		className="flex cursor-pointer justify-between items-center gap-3 rounded-xl border border-secondary-border bg-secondary-bg p-3 transition-colors data-[checked=true]:border-primary-fg data-[checked=true]:bg-primary-bg hover:bg-secondary-bg-hover"
		data-checked={checked}
		htmlFor={`export-format-${value}`}
	>
		<div className="flex items-center gap-3">
			<Icon className="size-8 shrink-0" icon={`file-${value}`} />
			<span className="min-w-0">
				<span className="block text-sm font-medium">{title}</span>
				<span className="block text-xs text-muted-foreground">{description}</span>
			</span>
		</div>
		<RadioGroupItem aria-label={title} id={`export-format-${value}`} value={value} />
	</label>
);

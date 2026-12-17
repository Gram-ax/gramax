import { Icon } from "@ui-kit/Icon";

type ToolStatusIconsProps = {
	showCheck: boolean;
	isError: boolean;
};

export const ToolStatusIcons = ({ showCheck, isError }: ToolStatusIconsProps) => (
	<>
		{showCheck && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" icon="check" />}
		{isError && <Icon className="h-3.5 w-3.5 shrink-0 text-destructive" icon="alert-circle" />}
	</>
);

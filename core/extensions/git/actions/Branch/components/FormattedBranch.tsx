import { cn } from "@core-ui/utils/cn";
import { Icon } from "@ui-kit/Icon";
import type { ReactNode } from "react";

interface FormattedBranchProps {
	name: ReactNode;
	changeColorOnHover?: boolean;
}

const FormattedBranch = (props: FormattedBranchProps) => {
	const { name, changeColorOnHover = false } = props;

	return (
		<span
			className={cn(
				"bg-[var(--merge-branch-code-bg)] text-[var(--merge-branch-code-text)] font-normal px-0.5 rounded-xs text-xs [&>svg]:mr-0.5",
				changeColorOnHover && "hover:bg-[var(--merge-branch-code-bg-hover)]",
			)}
		>
			<Icon icon="git-branch" size="em" />
			{name}
		</span>
	);
};

export default FormattedBranch;

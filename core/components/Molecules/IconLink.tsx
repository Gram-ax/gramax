import PureLink, { LinkTheme, type PureLinkProps } from "@components/Atoms/PureLink";
import { cn } from "@core-ui/utils/cn";
import { Icon, type IconCode } from "@ui-kit/Icon";

interface IconLinkProps extends PureLinkProps {
	afterIconCode?: string;
	isExternal?: boolean;
	text?: string;
}

const IconLink = (props: IconLinkProps) => {
	const { afterIconCode, isExternal, className, text, ...pureLinkProps } = props;

	return (
		<PureLink
			className={cn("flex items-center leading-none", className)}
			linkTheme={LinkTheme.INHERIT}
			{...pureLinkProps}
		>
			{afterIconCode && <Icon className="w-[1.25em]" icon={afterIconCode as IconCode} size="em" />}
			<span className="pl-[var(--distance-i-span)]">{text}</span>
			<span>{isExternal && <Icon className="link-icon" icon="external-link" size="em" />}</span>
		</PureLink>
	);
};

export default IconLink;

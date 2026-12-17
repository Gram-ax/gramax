import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import ButtonLink from "@components/Molecules/ButtonLink";
import { cn } from "@core-ui/utils/cn";
import { Icon } from "@ui-kit/Icon";

export type SectionProps = {
	title: string;

	isCollapsed?: boolean;
	isLoading?: boolean;
	isNotLoaded?: boolean;
	onHeaderClick?: () => void;
	headerClassName?: string;
	chevron?: boolean;

	right?: React.ReactNode;
	children: React.ReactNode;
};

const Section = (props: SectionProps) => {
	const {
		title,
		isCollapsed,
		chevron = true,
		onHeaderClick,
		right,
		children,
		isLoading,
		isNotLoaded,
		headerClassName,
	} = props;

	return (
		<div className="my-[1.15em]">
			<span
				className={cn(
					"flex items-center justify-center [&>div:first-of-type]:flex-1 [&>div:first-of-type]:uppercase",
					chevron ? "[&>div:first-of-type]:cursor-pointer" : "[&>div:first-of-type]:pointer-events-none",
					headerClassName,
				)}
			>
				{chevron && (
					<Icon className="-ml-4" icon={isCollapsed || isNotLoaded ? "chevron-right" : "chevron-down"} />
				)}
				<ButtonLink
					iconStyle={{ fontSize: "1rem", marginLeft: "-0.4rem", marginRight: "-0.3rem" }}
					onClick={onHeaderClick}
					rightActions={[isLoading && <SpinnerLoader height={12} key={1} lineWidth={1.5} width={12} />]}
					text={title}
				/>
				{right}
			</span>
			<div hidden={isCollapsed}>{children}</div>
		</div>
	);
};

export default Section;

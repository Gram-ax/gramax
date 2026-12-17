import { cn } from "@core-ui/utils/cn";
import { SidebarMenuSubButton } from "@ui-kit/Sidebar";

export type AdminSidebarMenuSubButtonProps = React.ComponentPropsWithoutRef<typeof SidebarMenuSubButton>;

export const AdminSidebarMenuSubButton = (props: AdminSidebarMenuSubButtonProps) => {
	const { className, children, asChild } = props;

	return (
		<SidebarMenuSubButton
			href={asChild ? undefined : "#"}
			{...props}
			className={cn(
				"h-8 !text-secondary-fg hover:!text-primary-fg data-[active=true]:!text-primary-accent [&>svg]:text-muted [&[data-active=true]>svg]:text-primary-fg hover:[&>svg]:text-primary-fg",
				className,
			)}
		>
			{children}
		</SidebarMenuSubButton>
	);
};

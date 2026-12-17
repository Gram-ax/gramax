import { normalizeEmail } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/normalizeEmail";
import type { DraftAccessUser } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareDraftAccess";
import { Avatar, AvatarFallback } from "@ui-kit/Avatar";
import { Icon } from "@ui-kit/Icon";
import { Skeleton } from "@ui-kit/Skeleton";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

const initials = (email: string) =>
	email
		.split("@")[0]
		.split(/[._-]/)
		.map((part) => part[0])
		.join("")
		.slice(0, 2)
		.toUpperCase();

type AccessRowProps = {
	badges?: ReactNode;
	caption?: ReactNode;
	onClick?: () => void;
	roleControl?: ReactNode;
	scrollKey?: string;
};

const AccessRow = ({
	avatar,
	badges,
	caption,
	onClick,
	roleControl,
	scrollKey,
	subtitle,
	title,
}: AccessRowProps & { avatar: ReactNode; subtitle?: string; title: string }) => {
	const content = (
		<>
			<Avatar size="sm">{avatar}</Avatar>
			<div className="min-w-0 flex-1">
				<div className="flex min-w-0 items-center gap-1">
					<TextOverflowTooltip className="block max-w-min text-xs font-normal" triggerTag="p">
						{title}
					</TextOverflowTooltip>
					{badges && <div className="flex shrink-0 items-center gap-1">{badges}</div>}
				</div>
				{subtitle && (
					<TextOverflowTooltip className="block max-w-min text-xs text-muted-foreground" triggerTag="p">
						{subtitle}
					</TextOverflowTooltip>
				)}
				{caption && <p className="text-xs text-muted-foreground">{caption}</p>}
			</div>
			{roleControl && (
				<div className="flex min-w-0 max-w-[55%] shrink items-center justify-end">{roleControl}</div>
			)}
		</>
	);

	return onClick ? (
		<button
			className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-secondary"
			onClick={onClick}
			type="button"
		>
			{content}
		</button>
	) : (
		<div className="-mx-2 flex min-w-0 items-center gap-3 px-2 py-1.5" data-access-row={scrollKey}>
			{content}
		</div>
	);
};

export const AccessUserRow = ({
	user,
	...props
}: AccessRowProps & { user: Pick<DraftAccessUser, "name" | "value"> }) => (
	<AccessRow
		{...props}
		avatar={<AvatarFallback uniqueId={normalizeEmail(user.value)}>{initials(user.value)}</AvatarFallback>}
		subtitle={user.value}
		title={user.name ?? user.value.split("@")[0]}
	/>
);

export const AccessUserRowSkeleton = () => (
	<div className="-mx-2 flex min-w-0 items-center gap-3 px-2 py-1.5" data-testid="access-user-row-skeleton">
		<Skeleton className="size-7 shrink-0 rounded-full" />
		<div className="min-w-0 flex-1 space-y-1">
			<Skeleton className="h-3.5 w-28" />
			<Skeleton className="h-3.5 w-40" />
		</div>
		<Skeleton className="h-5 w-16 shrink-0" />
	</div>
);

export const AccessGroupRow = ({ group, ...props }: AccessRowProps & { group: { id: string; name: string } }) => (
	<AccessRow
		{...props}
		avatar={
			<AvatarFallback uniqueId={group.id}>
				<Icon className="size-4" icon="users-round" />
			</AvatarFallback>
		}
		subtitle={group.name === group.id ? undefined : group.id}
		title={group.name}
	/>
);

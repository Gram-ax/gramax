import Date from "@components/Atoms/Date";
import { cn } from "@core-ui/utils/cn";
import {
	type Unreachable,
	useNotificationCenterStore,
} from "@ext/enterprise/notifications/center/NotificationCenterStore";
import { isActionRequired } from "@ext/enterprise/notifications/center/notificationCenterLogic";
import { headingOf, reasonOf } from "@ext/enterprise/notifications/center/notificationTexts";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { PanelListItemActionsTrigger } from "@ui-kit/FloatingPanel";
import { Indicator } from "@ui-kit/Indicator";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { KeyboardEvent } from "react";
import { useShallow } from "zustand/react/shallow";

const UNREACHABLE_TEXT: Record<Unreachable, TranslationKey> = {
	deleted: "notifications.center.deleted",
	noAccess: "notifications.center.no-access",
};

interface NotificationCardProps {
	item: NotificationItem;
	title?: string;
	onOpen: (item: NotificationItem) => void;
	onExpand?: () => void;
}

const NotificationCard = (props: NotificationCardProps) => {
	const { item, title, onOpen, onExpand } = props;
	const { unreachable, reasonShown, toggleReason, setRead } = useNotificationCenterStore(
		useShallow((s) => ({
			unreachable: s.unreachable[item.id],
			reasonShown: s.reasonShownFor === item.id,
			toggleReason: s.toggleReason,
			setRead: s.setRead,
		})),
	);
	const deleted = unreachable === "deleted" || item.deleted;
	const opens = !onExpand && !deleted;
	const unreachableText = deleted ? t(UNREACHABLE_TEXT.deleted) : unreachable && t(UNREACHABLE_TEXT[unreachable]);

	const open = () => {
		if (onExpand) onExpand();
		else if (!deleted) onOpen(item);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
		event.preventDefault();
		open();
	};

	return (
		// biome-ignore lint/a11y/useSemanticElements: the card holds the button of its menu, and a button cannot hold another one
		<div
			className={cn(
				"group/panel-item relative flex gap-2 rounded-lg px-3 py-2 outline-none transition-colors focus-visible:bg-secondary-bg-hover",
				opens && "hover:bg-secondary-bg-hover",
				opens || onExpand ? "cursor-pointer" : "cursor-default",
				unreachable === "noAccess" && "opacity-60",
			)}
			data-notification-id={item.id}
			onClick={open}
			onKeyDown={onKeyDown}
			role="button"
			tabIndex={0}
		>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				{title && (
					<TextOverflowTooltip className="min-w-0 text-xs font-medium text-secondary-fg">
						{title}
					</TextOverflowTooltip>
				)}
				<span className={cn("text-sm text-primary-fg", item.unread && "font-medium")}>{headingOf(item)}</span>
				<NotificationMeta item={item} />
				{unreachableText && <span className="text-xs text-muted">{unreachableText}</span>}
				{reasonShown && <span className="text-xs text-secondary-fg">{reasonOf(item)}</span>}
			</div>
			{!onExpand && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<PanelListItemActionsTrigger
							aria-label={t("notifications.center.more")}
							className="peer/actions self-center"
							onClick={(e) => e.stopPropagation()}
							onKeyDown={(e) => e.stopPropagation()}
						/>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
						<DropdownMenuItem onSelect={() => toggleReason(item.id)}>
							{t("notifications.center.why")}
						</DropdownMenuItem>
						<DropdownMenuItem onSelect={() => void setRead([item.id], item.unread)}>
							{item.unread ? t("notifications.center.mark-read") : t("notifications.center.mark-unread")}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			{item.unread && (
				<Indicator
					className={cn(
						"absolute right-3 top-3 rounded-full bg-status-error",
						!onExpand &&
							"transition-opacity group-hover/panel-item:opacity-0 group-focus-within/panel-item:opacity-0 peer-data-[state=open]/actions:opacity-0",
					)}
					data-testid="notification-unread"
					size="xs"
				/>
			)}
		</div>
	);
};

const NotificationMeta = ({ item }: { item: NotificationItem }) => (
	<span className="flex min-w-0 items-baseline gap-1 text-xs text-muted">
		{item.actor && (
			<>
				<TextOverflowTooltip className="min-w-0">{item.actor}</TextOverflowTooltip>
				<span>·</span>
			</>
		)}
		<Date className="shrink-0" date={item.createdAt} />
		{isActionRequired(item) && item.dueAt && (
			<span className="shrink-0">
				· {t("notifications.center.due-prefix")} <Date date={item.dueAt} short />
			</span>
		)}
	</span>
);

export default NotificationCard;

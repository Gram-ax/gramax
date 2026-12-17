import Date from "@components/Atoms/Date";
import { cn } from "@core-ui/utils/cn";
import NotificationStatusAction from "@ext/enterprise/notifications/center/components/NotificationStatusAction";
import {
	hasMissingArticleLink,
	needsAttention,
	notificationAccessKey,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { descriptionOf, headingOf } from "@ext/enterprise/notifications/center/logic/notificationTexts";
import {
	type Unreachable,
	useNotificationCenterStore,
} from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { PanelListItemActionsTrigger } from "@ui-kit/FloatingPanel";
import { Indicator } from "@ui-kit/Indicator";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { lastInputWasKeyboard } from "@ui-kit/Tooltip/lastInput";

const UNREACHABLE_TEXT: Record<Unreachable | "noLink", TranslationKey> = {
	noLink: "notifications.center.noLink",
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
	const unreachable = useNotificationCenterStore((state) => state.unreachable);
	const reason = hasMissingArticleLink(item) ? "noLink" : unreachable[notificationAccessKey(item)];
	const attention = needsAttention(item);
	const opens = !onExpand && !reason;
	const articles = item.type === "broadcast" && item.resourceId && !onExpand ? item.publishedArticles : undefined;
	const showArticles = articles && articles.length > 1;
	const heading = headingOf(item);
	const description = descriptionOf(item);

	return (
		<article
			aria-label={heading}
			className={cn(
				"group/panel-item relative flex gap-2 rounded-lg px-3 py-2 transition-colors",
				opens && "hover:bg-secondary-bg-hover",
				reason === "noAccess" && !showArticles && "opacity-60",
			)}
			data-notification-id={item.id}
		>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				{title && (
					<TextOverflowTooltip className="min-w-0 text-xs font-medium text-secondary-fg">
						{title}
					</TextOverflowTooltip>
				)}
				{opens || onExpand ? (
					<button
						className={cn(
							"cursor-pointer text-left text-sm text-primary-fg outline-hidden after:absolute after:inset-0 after:rounded-lg focus-visible:after:shadow-focus",
							attention && "font-medium",
						)}
						onClick={onExpand ?? (() => onOpen(item))}
						type="button"
					>
						{heading}
					</button>
				) : (
					<span className={cn("text-sm text-primary-fg", attention && "font-medium")}>{heading}</span>
				)}
				{item.preview && (
					<div className="min-w-0 overflow-hidden">
						<TextOverflowTooltip className="block w-full min-w-0 text-xs text-secondary-fg">
							{item.preview}
						</TextOverflowTooltip>
					</div>
				)}
				{description && (
					<div className="min-w-0 overflow-hidden">
						<TextOverflowTooltip className="block w-full min-w-0 text-xs text-secondary-fg">
							{description}
						</TextOverflowTooltip>
					</div>
				)}
				<NotificationMeta item={item} />
				{showArticles && (
					<ul className="m-0 flex list-none flex-col items-start p-0">
						{articles.map(({ path, title }) => {
							const denied = unreachable[notificationAccessKey(item, path)];
							return (
								<li className="max-w-full" key={path}>
									<Button
										className="relative h-auto max-w-full justify-start whitespace-normal break-words p-0 text-left text-xs"
										disabled={!!denied}
										onClick={() => onOpen({ ...item, path })}
										type="button"
										variant="link"
									>
										{title || path}
									</Button>
									{denied && (
										<span className="ml-1 text-xs text-muted">{t(UNREACHABLE_TEXT[denied])}</span>
									)}
								</li>
							);
						})}
					</ul>
				)}
				{reason && (!showArticles || reason === "noLink") && (
					<span className="text-xs text-muted">{t(UNREACHABLE_TEXT[reason])}</span>
				)}
			</div>
			{!onExpand && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<PanelListItemActionsTrigger
							aria-label={t("notifications.center.more")}
							className="peer/actions relative self-start"
							onClick={(e) => e.stopPropagation()}
							onKeyDown={(e) => e.stopPropagation()}
						/>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="end"
						onClick={(e) => e.stopPropagation()}
						onCloseAutoFocus={(event) => {
							if (!lastInputWasKeyboard()) event.preventDefault();
						}}
					>
						<NotificationStatusAction item={item} />
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			{attention && (
				<Indicator
					className={cn(
						"pointer-events-none absolute right-3 top-3 rounded-full bg-status-error",
						!onExpand &&
							"transition-opacity group-hover/panel-item:opacity-0 group-focus-within/panel-item:opacity-0 peer-data-[state=open]/actions:opacity-0",
					)}
					data-testid="notification-unread"
					size="xs"
				/>
			)}
		</article>
	);
};

const NotificationMeta = ({ item }: { item: NotificationItem }) => (
	<span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-muted">
		{item.actor && <TextOverflowTooltip className="min-w-0 max-w-full">{item.actor}</TextOverflowTooltip>}
		<Date className="shrink-0" date={item.createdAt} tooltipLabel={t("notifications.center.received-at")} />
	</span>
);

export default NotificationCard;

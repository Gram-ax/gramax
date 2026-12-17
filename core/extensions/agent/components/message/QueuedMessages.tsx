import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useDeferApi } from "@core-ui/hooks/useApi";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import { useActiveSessionId } from "@ext/agent/components/store/AgentStore";
import useChatStore from "@ext/agent/components/store/ChatStore";
import type { QueuedAgentMessageView } from "@ext/agent/core/session";
import t from "@ext/localization/locale/translate";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { MenuItem, MenuItemButton, MenuItemIconButton } from "@ui-kit/MenuItem";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

const QUEUE_OPTS = { method: Method.POST, mime: MimeTypes.json, consumeError: true } as const;

const QueuedMessageList = ({
	sessionId,
	queue,
	onEdit,
}: {
	sessionId: string;
	queue: QueuedAgentMessageView[];
	onEdit: () => void;
}) => {
	const editQueued = useChatStore((s) => s.onEditQueued);
	const openInNewChat = useChatStore((s) => s.onOpenQueuedInNewChat);
	const hydrating = useChatStore((s) => s.hydrating);
	const { call: callPush } = useDeferApi<{ ok: boolean }>({ opts: QUEUE_OPTS });
	const { call: callRemove } = useDeferApi<{ ok: boolean }>({ opts: QUEUE_OPTS });

	return (
		// biome-ignore lint/a11y/useSemanticElements: Keep the queue isolated from styles targeting native lists.
		<div
			aria-label={t("agent.queue.label")}
			className="mx-2 max-h-24 overflow-y-auto rounded-t-xl border border-b-0 border-secondary-border bg-background px-1 py-0.5"
			role="list"
		>
			{queue.map((message) => (
				// biome-ignore lint/a11y/useSemanticElements: Keep the row isolated from styles targeting native list items.
				<div key={message.id} role="listitem">
					<MenuItem className="flex min-w-0 items-center gap-2 px-2 py-0">
						<Tooltip>
							<TooltipTrigger asChild>
								<Icon
									className="size-3.5 shrink-0 text-muted-foreground"
									icon={message.pushed ? "clock" : "list-end"}
								/>
							</TooltipTrigger>
							<TooltipContent>
								{t(message.pushed ? "agent.queue.sent-now" : "agent.queue.label")}
							</TooltipContent>
						</Tooltip>
						<TextOverflowTooltip className="min-w-0 flex-1 text-sm">{message.text}</TextOverflowTooltip>
						{message.attachments.length > 0 && (
							<TextOverflowTooltip className="max-w-[30%] text-xs text-muted-foreground">
								{message.attachments.map((attachment) => attachment.originalFilename).join(", ")}
							</TextOverflowTooltip>
						)}
						<MenuItemButton
							className="shrink-0 gap-1.5 text-muted-foreground"
							disabled={message.pushed}
							onClick={() =>
								void callPush({ url: (api) => api.getAgentMessageQueuePushUrl(sessionId, message.id) })
							}
						>
							<Icon icon="corner-down-right" />
							{t("agent.queue.send-now")}
						</MenuItemButton>
						<Tooltip>
							<TooltipTrigger asChild>
								<MenuItemIconButton
									aria-label={t("agent.queue.remove")}
									className="shrink-0 text-muted-foreground"
									icon="trash-2"
									onClick={() =>
										void callRemove({
											url: (api) => api.getAgentMessageQueueRemoveUrl(sessionId, message.id),
										})
									}
								/>
							</TooltipTrigger>
							<TooltipContent>{t("agent.queue.remove")}</TooltipContent>
						</Tooltip>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<MenuItemIconButton
									aria-label={t("actions")}
									className="shrink-0 text-muted-foreground"
									icon="ellipsis"
								/>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<DropdownMenuItem
									disabled={hydrating}
									onSelect={() => void editQueued(message.id).then((edited) => edited && onEdit())}
								>
									<Icon icon="pencil" />
									{t("edit")}
								</DropdownMenuItem>
								<DropdownMenuItem onSelect={() => openInNewChat(message.id)}>
									<Icon icon="message-square-plus" />
									{t("agent.queue.open-in-new-chat")}
								</DropdownMenuItem>
								<DropdownMenuItem
									onSelect={() => void tryCopyToClipboard(message.text, { showPopover: false })}
								>
									<Icon icon="copy" />
									{t("copy")}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</MenuItem>
				</div>
			))}
		</div>
	);
};

export const QueuedMessages = ({ queue, onEdit }: { queue: QueuedAgentMessageView[]; onEdit: () => void }) => {
	const sessionId = useActiveSessionId();
	if (!sessionId) return null;

	return <QueuedMessageList key={sessionId} onEdit={onEdit} queue={queue} sessionId={sessionId} />;
};

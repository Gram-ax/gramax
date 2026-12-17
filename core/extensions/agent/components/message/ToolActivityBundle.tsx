import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { cn } from "@core-ui/utils/cn";
import { agentConfig } from "@ext/agent/core/agentConfig";
import type UiLanguage from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import { useSetting } from "@ext/settings/logic/hooks";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@ui-kit/Collapsible";
import { Divider } from "@ui-kit/Divider";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { memo, useEffect, useMemo, useState } from "react";
import { useAutoScrollGuard } from "../context/scrollGuardContext";
import type { ChatMessage, ToolCallMessage, ToolResultMessage } from "../types/chat";
import { isPlainObject } from "../utils/agentTimeline";
import { hasToolPayload, hasToolResult, ToolPayloadSection, ToolResultSection } from "./ToolPayloadSection";
import { ToolStatusIcons } from "./ToolStatusIcons";

const buildToolLabels = (language: UiLanguage): Record<string, string> => ({
	list_catalogs: t("agent.tools.list_catalogs", language),
	get_navigation: t("agent.tools.get_navigation", language),
	search_catalogs: t("agent.tools.search_catalogs", language),
	search_files: t("agent.tools.search_files", language),
	read_catalog_item: t("agent.tools.read_catalog_item", language),
	read_agent_skill: t("agent.tools.read_agent_skill", language),
	read_agent_skill_planning: t("agent.tools.read_agent_skill_planning", language),
	read_agent_skill_diagrams: t("agent.tools.read_agent_skill_diagrams", language),
	read_agent_skill_calendar: t("agent.tools.read_agent_skill_calendar", language),
	read_agent_skill_mail: t("agent.tools.read_agent_skill_mail", language),
	read_agent_skill_skills: t("agent.tools.read_agent_skill_skills", language),
	get_files_navigation: t("agent.tools.get_files_navigation", language),
	read_file: t("agent.tools.read_file", language),
	get_catalog_item_headings: t("agent.tools.get_catalog_item_headings", language),
	create_catalog_item: t("agent.tools.create_catalog_item", language),
	write_catalog_item: t("agent.tools.write_catalog_item", language),
	replace_catalog_item: t("agent.tools.replace_catalog_item", language),
	delete_catalog_item: t("agent.tools.delete_catalog_item", language),
	move_catalog_item: t("agent.tools.move_catalog_item", language),
	git_inspect: t("agent.tools.git_inspect", language),
	git_discard: t("agent.tools.git_discard", language),
	git_branch: t("agent.tools.git_branch", language),
	git_restore: t("agent.tools.git_restore", language),
	read_document: t("agent.tools.read_document", language),
	save_chat_attachment: t("agent.tools.save_chat_attachment", language),
	transcribe_audio: t("agent.tools.transcribe_audio", language),
	recognize_image: t("agent.tools.recognize_image", language),
	search_web: t("agent.tools.search_web", language),
	http_request: t("agent.tools.http_request", language),
	mail_request: t("agent.tools.mail_request", language),
	browser_navigate: t("agent.tools.browser_navigate", language),
	browser_read_page: t("agent.tools.browser_read_page", language),
	browser_read_element: t("agent.tools.browser_read_element", language),
	browser_click: t("agent.tools.browser_click", language),
	browser_type: t("agent.tools.browser_type", language),
	browser_scroll: t("agent.tools.browser_scroll", language),
	compact_context: t("agent.tools.compact_context", language),
});

const TOOL_ICONS: Record<string, IconCode> = {
	list_catalogs: "list",
	get_navigation: "folder-open",
	search_catalogs: "search",
	search_files: "folder-search",
	read_catalog_item: "file-text",
	read_agent_skill: "file-text",
	get_files_navigation: "folder-open",
	read_file: "file-code",
	get_catalog_item_headings: "file-text",
	create_catalog_item: "file-plus",
	write_catalog_item: "file-pen",
	replace_catalog_item: "file-pen",
	delete_catalog_item: "file-x",
	move_catalog_item: "folder-input",
	git_inspect: "git-compare",
	git_discard: "undo-2",
	git_branch: "git-branch",
	git_restore: "history",
	read_document: "paperclip",
	save_chat_attachment: "paperclip",
	transcribe_audio: "audio-lines",
	recognize_image: "image",
	search_web: "globe",
	http_request: "globe",
	mail_request: "mail",
	browser_navigate: "globe",
	browser_read_page: "scan-text",
	browser_read_element: "search",
	browser_click: "mouse-pointer-click",
	browser_type: "keyboard",
	browser_scroll: "arrow-down",
	compact_context: "package",
};

const SYSTEM_SKILL_LABEL_KEYS: Record<string, string> = {
	planning: "read_agent_skill_planning",
	diagrams: "read_agent_skill_diagrams",
	calendar: "read_agent_skill_calendar",
	mail: "read_agent_skill_mail",
	skills: "read_agent_skill_skills",
};

const getToolLabelKey = (toolName: string, args: Record<string, unknown> | undefined): string => {
	const itemPath = typeof args?.itemPath === "string" ? args.itemPath : undefined;
	if (toolName === "read_catalog_item" && itemPath?.includes(agentConfig.skillPrefix)) {
		const catalogName = typeof args?.catalogName === "string" ? args.catalogName : undefined;
		if (catalogName === agentConfig.systemPrefix) {
			const skillName = itemPath.split(`${agentConfig.skillPrefix}/`)[1]?.split("/")[0];
			const systemKey = skillName ? SYSTEM_SKILL_LABEL_KEYS[skillName] : undefined;
			if (systemKey) return systemKey;
		}
		return "read_agent_skill";
	}
	return toolName;
};

const getToolLabel = (labels: Record<string, string>, toolName: string, args?: unknown, itemTitle?: string): string => {
	const argsObject = isPlainObject(args) ? args : undefined;
	const labelKey = getToolLabelKey(toolName, argsObject);
	const base = labels[labelKey] ?? toolName.replace(/_/g, " ");
	if (itemTitle && !labelKey.startsWith("read_agent_skill_")) return `${base} «${itemTitle}»`;
	if (!argsObject) return base;
	if (
		(toolName === "search_catalogs" || toolName === "search_files") &&
		typeof argsObject.query === "string" &&
		argsObject.query
	) {
		return `${base} «${argsObject.query}»`;
	}
	return base;
};

const getToolIcon = (toolName: string, args?: unknown): IconCode => {
	const argsObject = isPlainObject(args) ? args : undefined;
	const iconKey = getToolLabelKey(toolName, argsObject);
	return TOOL_ICONS[iconKey] ?? TOOL_ICONS[toolName] ?? "wrench";
};

type ToolPair = {
	call: ToolCallMessage | ToolResultMessage;
	result?: ToolResultMessage;
};

const buildPairs = (messages: ChatMessage[]): ToolPair[] => {
	const pairs: ToolPair[] = [];
	const usedResultIds = new Set<string>();

	for (const message of messages) {
		if (message.kind === "tool_call") {
			const result = messages.find(
				(candidate): candidate is ToolResultMessage =>
					candidate.kind === "tool_result" &&
					candidate.toolCallId === message.toolCallId &&
					!usedResultIds.has(candidate.id),
			);
			if (result) usedResultIds.add(result.id);
			pairs.push({ call: message, result });
		} else if (message.kind === "tool_result" && !usedResultIds.has(message.id)) {
			pairs.push({ call: message });
		}
	}

	return pairs;
};

const SHOW_CHECK_DURATION = 3000;

const ToolPairCard = ({
	pair,
	labels,
	isFinished,
}: {
	pair: ToolPair;
	labels: Record<string, string>;
	isFinished: boolean;
}) => {
	const [open, setOpen] = useState(false);
	useAutoScrollGuard(open);
	const { call, result } = pair;
	const isPending = call.kind === "tool_call" && !result && !isFinished;
	const isError = result?.toolResultIsError === true;

	const [showCheck, setShowCheck] = useState(false);

	useEffect(() => {
		if (!result?.toolResultTs) return;
		const remaining = SHOW_CHECK_DURATION - (Date.now() - result.toolResultTs);
		if (remaining <= 0) return;
		setShowCheck(true);
		const timer = setTimeout(() => setShowCheck(false), remaining);
		return () => clearTimeout(timer);
	}, [result?.toolResultTs]);

	const toolArguments = call.kind === "tool_call" ? call.toolArguments : undefined;
	const toolItemTitle = call.kind === "tool_call" ? call.toolItemTitle : undefined;
	const toolName = call.toolName;
	const label = getToolLabel(labels, toolName, toolArguments, toolItemTitle);
	const toolIcon = getToolIcon(toolName, toolArguments);
	const toolResultContent = result?.toolResultContent;
	const toolResultContentPreview = result?.toolResultContentPreview;
	const isExpandable = useMemo(
		() => hasToolPayload(toolArguments) || hasToolResult(toolResultContent, toolResultContentPreview),
		[toolArguments, toolResultContent, toolResultContentPreview],
	);

	if (!isExpandable) {
		return (
			<div className="flex w-full items-center gap-2 rounded py-0.5 text-left">
				<span className="grid h-4 w-4 shrink-0 place-content-center place-items-center text-muted-foreground">
					<Icon className="h-4 w-4" icon={toolIcon} />
				</span>

				<TextOverflowTooltip
					className={cn(
						"min-w-0 flex-1 truncate text-sm",
						"text-muted-foreground",
						isPending && "animate-pulse motion-reduce:animate-none",
					)}
				>
					{label}
				</TextOverflowTooltip>

				<ToolStatusIcons isError={isError} showCheck={showCheck} />
			</div>
		);
	}

	return (
		<Collapsible onOpenChange={setOpen} open={open}>
			<CollapsibleTrigger asChild>
				<div className="group cursor-pointer flex w-full items-center gap-2 rounded py-0.5 text-left">
					<span className="grid h-4 w-4 shrink-0 place-content-center place-items-center text-muted-foreground [&>*]:[grid-area:1/1]">
						<span
							className={cn(
								"transition-[opacity,scale] duration-150",
								open
									? "scale-75 opacity-0"
									: "scale-100 opacity-100 group-hover:scale-75 group-hover:opacity-0",
							)}
						>
							<Icon className="h-4 w-4" icon={toolIcon} />
						</span>
						<Icon
							className={cn(
								"h-4 w-4 transition-[opacity,scale,rotate] duration-150",
								open
									? "rotate-90 scale-100 opacity-100"
									: "scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100",
							)}
							icon="chevron-right"
						/>
					</span>

					<TextOverflowTooltip
						className={cn(
							"min-w-0 flex-1 truncate text-sm",
							"text-muted-foreground",
							isPending && "animate-pulse motion-reduce:animate-none",
						)}
					>
						{label}
					</TextOverflowTooltip>

					<ToolStatusIcons isError={isError} showCheck={showCheck} />
				</div>
			</CollapsibleTrigger>

			<CollapsibleContent>
				<div className="flex items-stretch gap-2 pt-1">
					<div className="flex w-4 shrink-0 justify-center">
						<Divider className="h-auto self-stretch" orientation="vertical" />
					</div>
					<div className="min-w-0 flex-1 space-y-3">
						<ToolPayloadSection label={t("agent.tools.parameters")} payload={toolArguments} />
						{result && (
							<ToolResultSection
								content={result.toolResultContent}
								contentPreview={result.toolResultContentPreview}
								fullLength={result.toolResultFullLength}
								label={t("agent.tools.result")}
							/>
						)}
					</div>
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
};

const ToolSegment = ({
	pairs,
	labels,
	isFinished,
}: {
	pairs: ToolPair[];
	labels: Record<string, string>;
	isFinished: boolean;
}) => {
	const [open, setOpen] = useState(false);
	useAutoScrollGuard(open);

	if (pairs.length === 1) {
		return <ToolPairCard isFinished={isFinished} labels={labels} pair={pairs[0]} />;
	}

	return (
		<Collapsible onOpenChange={setOpen} open={open}>
			<CollapsibleTrigger asChild className="w-full cursor-pointer">
				<div className="flex w-full items-center gap-1 text-left text-muted-foreground">
					<div className="text-sm">
						{t("agent.tools.tools")} · {pairs.length}
					</div>
					<Icon className={cn("shrink-0 transition-transform", !open && "-rotate-90")} icon="chevron-down" />
				</div>
			</CollapsibleTrigger>
			<CollapsibleContent className="pt-1 space-y-2">
				{pairs.map((pair) => (
					<ToolPairCard isFinished={isFinished} key={pair.call.id} labels={labels} pair={pair} />
				))}
			</CollapsibleContent>
		</Collapsible>
	);
};

type Props = {
	messages: ChatMessage[];
	isFinished?: boolean;
};

export const ToolActivityBundle = memo(({ messages, isFinished = false }: Props) => {
	const pairs = useMemo(() => buildPairs(messages), [messages]);
	const [language] = useSetting("general.language");
	const labels = useMemo(() => buildToolLabels(language), [language]);

	return (
		<div className="w-full min-w-0 space-y-2">
			<ToolSegment isFinished={isFinished} labels={labels} pairs={pairs} />
		</div>
	);
});

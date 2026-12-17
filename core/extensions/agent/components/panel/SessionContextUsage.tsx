import { getExecutingEnvironment } from "@app/resolveModule/env";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { agentLlmConfig } from "@ext/agent/llm/agentLlmConfig";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ProgressCircle } from "@ui-kit/ProgressCircle";
import { type MouseEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { useActiveSessionUsage } from "../store/AgentStore";
import { formatTokenCount } from "../utils/formatUsage";

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 150;

const openModal = () => {
	const id = ModalToOpenService.addModal(ModalToOpen.AgentContextUsageModal, {
		onClose: () => ModalToOpenService.removeModal(id),
	});
};

type Props = {
	// usage is filled only when the first LLM response of the session reports its tokens; until then the ring shows on send.
	sending?: boolean;
};

export const SessionContextUsage = ({ sending }: Props) => {
	const [open, setOpen] = useState(false);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const usage = useActiveSessionUsage();

	const cancelTimer = useCallback(() => {
		if (timerRef.current) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
	}, []);

	const scheduleOpen = useCallback(
		(next: boolean, delay: number) => {
			cancelTimer();
			timerRef.current = setTimeout(() => {
				timerRef.current = null;
				setOpen(next);
			}, delay);
		},
		[cancelTimer],
	);

	useEffect(() => cancelTimer, [cancelTimer]);

	if (!sending && !usage?.contextWindowTokens) return null;

	const contextWindowTokens = usage?.contextWindowTokens || agentLlmConfig.contextWindowTokens;
	const percent = usage?.contextUsagePercent ?? 0;
	const usedPercent = Math.round(percent);
	const leftPercent = Math.round(100 - percent);

	const handleOpenChange = (next: boolean) => {
		cancelTimer();
		setOpen(next);
	};

	const handleTriggerPointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
		if (event.pointerType === "touch") return;
		scheduleOpen(true, OPEN_DELAY_MS);
	};

	const handleContentPointerEnter = (event: PointerEvent<HTMLDivElement>) => {
		if (event.pointerType === "touch") return;
		cancelTimer();
	};

	const handlePointerLeave = (event: PointerEvent<HTMLElement>) => {
		if (event.pointerType === "touch") return;
		scheduleOpen(false, CLOSE_DELAY_MS);
	};

	const handleTriggerClick = (event: MouseEvent<HTMLButtonElement>) => {
		event.preventDefault();
		cancelTimer();
		setOpen(true);
	};

	const handleOpenModal = () => {
		cancelTimer();
		setOpen(false);
		openModal();
	};

	return (
		<Popover onOpenChange={handleOpenChange} open={open}>
			<PopoverTrigger
				aria-label={t("agent.usage.tooltip-title")}
				className="flex size-7 items-center justify-center cursor-pointer [&_svg]:size-4 [&_path]:fill-primary-border"
				onClick={handleTriggerClick}
				onPointerEnter={handleTriggerPointerEnter}
				onPointerLeave={handlePointerLeave}
			>
				<ProgressCircle size="xs" value={percent} />
			</PopoverTrigger>
			<PopoverContent
				className="w-auto px-3 pb-3 pt-2.5"
				collisionPadding={8}
				onCloseAutoFocus={(event) => event.preventDefault()}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onPointerEnter={handleContentPointerEnter}
				onPointerLeave={handlePointerLeave}
				side="bottom"
			>
				<div className="flex flex-col items-start gap-1">
					<span className="text-sm font-medium text-primary-fg">{t("agent.usage.tooltip-title")}</span>
					<div className="flex flex-col">
						<span className="text-secondary-fg text-xs">
							{t("agent.usage.tooltip-percent", { used: usedPercent, left: leftPercent })}
						</span>
						<span className="text-secondary-fg text-xs">
							{t("agent.usage.tooltip-tokens", {
								used: formatTokenCount(usage?.contextTokensUsed ?? 0),
								total: formatTokenCount(contextWindowTokens),
							})}
						</span>
					</div>
					{getExecutingEnvironment() !== "docportal" && (
						<Button
							className="p-0 h-5 text-muted lg:hover:text-primary-fg"
							onClick={handleOpenModal}
							size="xs"
							variant="link"
						>
							{t("agent.usage.tooltip-view-context")}
						</Button>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
};

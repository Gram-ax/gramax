import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

const useClampOverflow = (ref: RefObject<HTMLDivElement>, expanded: boolean) => {
	const [overflows, setOverflows] = useState(false);

	useLayoutEffect(() => {
		const element = ref.current;
		if (!element || expanded) return;
		const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref, expanded]);

	return overflows;
};

export const VoiceMessageText = ({ text }: { text: string }) => {
	const textRef = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);
	const overflows = useClampOverflow(textRef, expanded);

	return (
		<div className="flex min-w-0 flex-col items-start">
			<div
				className={cn(
					"w-full min-w-0 whitespace-pre-line break-words text-sm text-primary-fg",
					!expanded && "line-clamp-3",
				)}
				data-agent-quotable
				ref={textRef}
			>
				{text}
			</div>
			{(overflows || expanded) && (
				<Button
					aria-expanded={expanded}
					className="h-5 p-0"
					onClick={() => setExpanded(!expanded)}
					size="xs"
					variant="link"
				>
					{expanded ? t("agent.dictation.show-less") : t("agent.dictation.show-more")}
				</Button>
			)}
		</div>
	);
};

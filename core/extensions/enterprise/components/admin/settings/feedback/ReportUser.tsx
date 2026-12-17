import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback, useRef, useState } from "react";
import { ReportText } from "./ReportText";

export interface ReportUserProps {
	name: string;
	mail: string;
}

export const ReportUser = ({ name, mail }: ReportUserProps) => {
	const trimmedName = name.trim();
	const trimmedMail = mail.trim();
	const textRef = useRef<HTMLSpanElement>(null);
	const [isClipped, setIsClipped] = useState(false);

	const handleOpenChange = useCallback((open: boolean) => {
		if (!open || !textRef.current) return;
		const element = textRef.current;
		setIsClipped(element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight);
	}, []);

	if (!trimmedName || !trimmedMail || trimmedName.toLowerCase() === trimmedMail.toLowerCase()) {
		return (
			<div className="flex min-w-0 items-center text-left">
				<ReportText>{trimmedMail || trimmedName}</ReportText>
			</div>
		);
	}

	return (
		<div className="flex min-w-0 items-center text-left">
			<Tooltip onOpenChange={handleOpenChange}>
				<TooltipTrigger asChild>
					<span className="max-w-full line-clamp-1" ref={textRef}>
						{trimmedName}
					</span>
				</TooltipTrigger>
				<TooltipContent className="max-w-md whitespace-pre-wrap break-words">
					{isClipped ? (
						<div className="flex flex-col">
							<span>{trimmedName}</span>
							<span>{trimmedMail}</span>
						</div>
					) : (
						trimmedMail
					)}
				</TooltipContent>
			</Tooltip>
		</div>
	);
};

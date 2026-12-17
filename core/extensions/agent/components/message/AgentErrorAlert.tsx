import { cn } from "@core-ui/utils/cn";
import { AgentErrorDetails } from "@ext/agent/components/message/AgentErrorDetails";
import type { AgentErrorText } from "@ext/agent/components/utils/agentErrorMessages";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";

export interface AgentErrorAction {
	label: string;
	onClick: () => void;
	disabled?: boolean;
}

interface AgentErrorAlertProps {
	text: AgentErrorText;
	details?: string;
	status?: "error" | "warning";
	className?: string;
	action?: AgentErrorAction;
}

export const AgentErrorAlert = ({ text, details, status = "error", className, action }: AgentErrorAlertProps) => (
	<Alert className={cn("min-w-0 grid-cols-[auto_1fr_auto]", className)} focus="low" status={status}>
		<AlertIcon icon={status === "warning" ? "triangle-alert" : "alert-circle"} />
		<div className="col-start-2 flex min-w-0 flex-col gap-1.5">
			<AlertTitle>{text.title}</AlertTitle>
			<AlertDescription className="break-words whitespace-pre-line">{text.description}</AlertDescription>
		</div>
		{action && (
			<Button
				className="col-start-3 row-start-1 ml-3 self-center px-2.5"
				disabled={action.disabled}
				onClick={action.onClick}
				size="sm"
				status={status}
				variant="outline"
			>
				{action.label}
			</Button>
		)}
		{details && <AgentErrorDetails details={details} />}
	</Alert>
);

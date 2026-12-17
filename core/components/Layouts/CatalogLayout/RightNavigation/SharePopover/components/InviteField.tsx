import { Input } from "@ui-kit/Input";
import type { KeyboardEvent, ReactNode } from "react";
import { OfflineTooltip } from "./OfflineTooltip";

export const InviteField = ({
	disabled,
	isOffline,
	onKeyDown,
	onQueryChange,
	placeholder,
	query,
	roleControl,
}: {
	disabled: boolean;
	isOffline: boolean;
	onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	onQueryChange: (query: string) => void;
	placeholder: string;
	query: string;
	roleControl: ReactNode;
}) => (
	<div className="flex w-full min-w-0 items-center rounded-lg border border-secondary-border bg-secondary-bg shadow-soft-sm hover:border-primary-border focus-within:border-secondary-border focus-within:shadow-focus">
		<OfflineTooltip disabled={isOffline}>
			<Input
				className="min-w-0 flex-1 !border-0 !bg-transparent !shadow-none focus:!border-0 focus:!bg-transparent focus:!shadow-none"
				data-share-member-search="true"
				disabled={disabled}
				onChange={(event) => onQueryChange(event.target.value)}
				onKeyDown={onKeyDown}
				placeholder={placeholder}
				showClearIcon={true}
				value={query}
			/>
		</OfflineTooltip>
		<div className="flex border-l-1 min-w-0 max-w-[50%] shrink items-center">{roleControl}</div>
	</div>
);

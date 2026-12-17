import type { QuizUser } from "@ext/markdown/elements/answer/types";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

const initials = (name: string) =>
	name
		.split(/\s+/)
		.map((word) => word[0])
		.slice(0, 2)
		.join("")
		.toUpperCase();

export const UserBody = ({ users }: { users: QuizUser[] }) => (
	<div className="flex flex-wrap gap-2">
		{users.map((user) => (
			<span
				className="inline-flex max-w-full items-center gap-2 rounded-full border border-secondary-border py-1 pl-1 pr-3 text-sm"
				key={user.email}
			>
				<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-bg-hover text-xs">
					{initials(user.name || user.email)}
				</span>
				<span className="flex min-w-0 items-baseline gap-1.5">
					<TextOverflowTooltip>{user.name || user.email}</TextOverflowTooltip>
					{user.name && (
						<TextOverflowTooltip className="text-xs text-muted">{user.email}</TextOverflowTooltip>
					)}
				</span>
			</span>
		))}
	</div>
);

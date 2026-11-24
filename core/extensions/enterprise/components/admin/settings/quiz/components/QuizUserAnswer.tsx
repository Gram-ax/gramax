import type { QuizUser } from "@ext/markdown/elements/answer/types";
import {
	AvatarFallback,
	AvatarLabel,
	AvatarLabelAvatar,
	AvatarLabelDescription,
	AvatarLabelTitle,
	getAvatarFallback,
} from "@ui-kit/Avatar";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export const QuizUserAnswer = ({ users }: { users: QuizUser[] }) => (
	<div className="flex flex-col gap-2">
		{users.map((user) => (
			<AvatarLabel key={user.email} size="md">
				<AvatarLabelAvatar>
					<AvatarFallback uniqueId={user.email}>{getAvatarFallback(user.name || user.email)}</AvatarFallback>
				</AvatarLabelAvatar>
				<AvatarLabelTitle>
					<TextOverflowTooltip>{user.name || user.email}</TextOverflowTooltip>
				</AvatarLabelTitle>
				{user.name && (
					<AvatarLabelDescription>
						<TextOverflowTooltip>{user.email}</TextOverflowTooltip>
					</AvatarLabelDescription>
				)}
			</AvatarLabel>
		))}
	</div>
);

import t from "@ext/localization/locale/translate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import type { NotificationChannel } from "./types";

const channels = ["app-and-mail", "mail", "app"] satisfies NotificationChannel[];

type Props = {
	id: string;
	label: string;
	descriptionId?: string;
	value: NotificationChannel;
	onChange: (channel: NotificationChannel) => void;
	disabled?: boolean;
};

export const NotificationChannelSelect = ({ id, label, value, onChange, disabled, descriptionId }: Props) => (
	<Select disabled={disabled} onValueChange={(next) => onChange(next as NotificationChannel)} value={value}>
		<SelectTrigger aria-describedby={descriptionId} aria-label={label} className="w-full" id={id}>
			<SelectValue />
		</SelectTrigger>
		<SelectContent>
			{channels.map((channel) => (
				<SelectItem key={channel} value={channel}>
					{t(`notifications.subscriptions.channel-${channel}`)}
				</SelectItem>
			))}
		</SelectContent>
	</Select>
);

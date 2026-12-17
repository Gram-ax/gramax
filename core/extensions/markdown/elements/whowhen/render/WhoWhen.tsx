import { Icon } from "@ui-kit/Icon";

export default function WhoWhen({ text, isWhen }: { text: string; isWhen: boolean }) {
	return (
		<span className="attr">
			<span className="delimiter">/</span>
			<Icon icon={isWhen ? "clock" : "circle-user"} size="em" />
			<span>{text}</span>
		</span>
	);
}

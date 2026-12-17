import { Button } from "@ui-kit/Button";
import { Icon, type IconCode } from "@ui-kit/Icon";

export default function Cmd({ icon, text }: { icon: string; text: string }) {
	return (
		<Button size="xs" variant="outline">
			{icon ? <Icon icon={icon as IconCode} size="em" /> : null}
			{text && <span>{text}</span>}
		</Button>
	);
}

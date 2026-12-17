import { Icon } from "@ui-kit/Icon";

export default function Module({ id }: { id: string }) {
	return (
		<span className="module">
			<Icon className="mr-1" icon="box" size="em" />
			{id}
		</span>
	);
}

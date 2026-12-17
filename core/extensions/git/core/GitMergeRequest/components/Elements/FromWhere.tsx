import { Icon } from "@ui-kit/Icon";

interface FromWhereProps {
	fromComponent: React.ReactNode;
	whereComponent: React.ReactNode;
}

const FromWhere = (props: FromWhereProps) => {
	const { fromComponent, whereComponent } = props;

	return (
		<div className="flex items-center justify-start gap-[0.33em]">
			{fromComponent}
			<Icon icon="arrow-right" />
			{whereComponent}
		</div>
	);
};

export default FromWhere;

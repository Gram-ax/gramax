import { useCreateCatalog } from "@ext/catalog/actions/logic/useCreateCatalog";

const CreateCatalog = ({ trigger, className }: { trigger: JSX.Element; className?: string }) => {
	const createCatalog = useCreateCatalog();

	return (
		<div className={className} onClick={createCatalog}>
			{trigger}
		</div>
	);
};

export default CreateCatalog;

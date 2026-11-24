import {
	ApiUrlCreatorStoreProvider,
	useApiUrlCreator,
} from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";

export default function Include({ path, children }: { path: string; children: JSX.Element }) {
	const apiUrlCreator = useApiUrlCreator();
	return (
		<ApiUrlCreatorStoreProvider value={apiUrlCreator?.fromNewArticlePath(path)}>
			{children ?? null}
		</ApiUrlCreatorStoreProvider>
	);
}

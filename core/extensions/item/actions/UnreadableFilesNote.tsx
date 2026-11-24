import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { useEffect, useState } from "react";

const UnreadableFilesNote = ({ articlePath }: { articlePath: string }) => {
	const apiUrlCreator = useApiUrlCreator();
	const [check, setCheck] = useState<{ unreadable: string[]; isSection: boolean }>({
		unreadable: [],
		isSection: false,
	});

	useEffect(() => {
		let cancelled = false;
		void FetchService.fetch<{ unreadable: string[]; isSection: boolean }>(
			apiUrlCreator.checkItemFiles(articlePath),
		).then(async (res) => {
			if (res.ok && !cancelled) setCheck(await res.json());
		});
		return () => {
			cancelled = true;
		};
	}, [apiUrlCreator, articlePath]);

	if (!check.unreadable.length) return null;
	return (
		<Alert className="mt-3" status="warning">
			<AlertIcon icon="triangle-alert" />
			<AlertDescription>
				{t(
					check.isSection
						? "article.actions.delete.files-unchecked-section"
						: "article.actions.delete.files-unchecked",
				).replace("{{articles}}", check.unreadable.map((title) => `«${title}»`).join(", "))}
			</AlertDescription>
		</Alert>
	);
};

export default UnreadableFilesNote;

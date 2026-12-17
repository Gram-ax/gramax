import { useTextAnchorMissStore } from "@components/Article/SearchHandler/stores/textAnchorMiss";
import t from "@ext/localization/locale/translate";
import { Alert, AlertButton, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { useEffect } from "react";

export const TextAnchorMissAlert = ({ articlePath }: { articlePath: string }) => {
	const missedPath = useTextAnchorMissStore((state) => state.missedPath);
	const setMissedPath = useTextAnchorMissStore((state) => state.setMissedPath);

	useEffect(() => {
		if (missedPath !== null && missedPath !== articlePath) setMissedPath(null);
	}, [missedPath, articlePath, setMissedPath]);

	if (missedPath !== articlePath) return null;

	return (
		<Alert className="mb-4" focus="high" status="warning">
			<AlertIcon icon="alert-triangle" />
			<AlertTitle>{t("article.anchor-missing")}</AlertTitle>
			<AlertButton onClick={() => setMissedPath(null)}>{t("close")}</AlertButton>
		</Alert>
	);
};

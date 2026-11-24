import resolveModule from "@app/resolveModule/frontend";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";

const ShowLogsButton = () => {
	return (
		<Button className="w-fit" onClick={() => void resolveModule("showLogs")()} variant="outline">
			<Icon icon="folder-open" />
			{t("export-logs.open-folder")}
		</Button>
	);
};

export default ShowLogsButton;

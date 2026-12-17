import { Bar, Wrapper } from "@components/Atoms/ProgressBar";
import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import useUploadProgress from "@ext/static/components/useUploadProgress";
import type { CloudUploadResult } from "@ext/static/logic/CloudUploadResult";
import type { UploadStatus } from "@ext/static/logic/CloudUploadStatus";
import { Button } from "@ui-kit/Button";
import { useState } from "react";

const resolveLabelText = (status: UploadStatus["status"]) => {
	if (status === "error") return t("cloud.upload-modal.status.error");
	if (status === "uploading") return t("cloud.upload-modal.status.publishing");
	return t("cloud.upload-modal.status.building");
};

const UploadCloudProgress = ({ progress }: Pick<UploadStatus, "progress">) => {
	const percent = progress ? Math.round((progress.current / progress.total) * 100) : 0;
	return (
		<Wrapper>
			<Bar data-qa="loader" progress={percent} />
		</Wrapper>
	);
};

interface UploadButtonProps {
	actionText: string;
	onUpload: (result: CloudUploadResult) => void;
}

const UploadButton = ({ actionText, onUpload }: UploadButtonProps) => {
	const [startUploading, setStartUploading] = useState(false);

	const apiUrlCreator = useApiUrlCreator();
	const { status, progress } = useUploadProgress(startUploading);

	const onClick = async () => {
		setStartUploading(true);
		const res = await FetchService.fetch<CloudUploadResult>(apiUrlCreator.uploadStatic());
		setStartUploading(false);
		if (res.ok) onUpload(await res.json());
	};

	if (startUploading)
		return (
			<Button className="relative" disabled variant="outline">
				<SpinnerLoader height={16} lineWidth={1.5} width={16} />
				{resolveLabelText(status)}
				<UploadCloudProgress progress={progress} />
			</Button>
		);

	return (
		<Button onClick={onClick} startIcon="cloud-upload" variant="primary">
			{actionText}
		</Button>
	);
};

export default UploadButton;

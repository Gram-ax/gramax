import { formatBytes, formatSpeed } from "@core-ui/utils/formatBytes";
import t from "@ext/localization/locale/translate";
import type { PublishProgress } from "./PublishProgress";

export type PublishProgressDescription = {
	stage: string;
	/** Across the whole publication: the stages without a volume of their own hold fixed points around the transfer. */
	overallPercent: number;
	sentBytes: number;
	totalBytes: number;
	speed: string;
	/** `sentBytes`, written out; empty while nothing is sent. */
	transferred: string;
	/** `totalBytes`, written out; empty while the total is unknown. */
	total: string;
	/** Approximate remaining time; empty until both a total and a speed are known. */
	eta: string;
	details: string;
};

type PushData = PublishProgress["data"];
type StageDescription = Pick<PublishProgressDescription, "stage" | "speed" | "details">;
type CountKey = "lfs" | "building-pack" | "uploading";

const countOf = (key: CountKey, { objectsHandled, totalObjects }: PushData): string =>
	totalObjects > 0 ? t(`git.publish.progress.details.${key}`, { handled: objectsHandled, total: totalObjects }) : "";

const join = (parts: string[]): string => parts.filter(Boolean).join(", ");

const describeStage = (data: PushData): StageDescription => {
	switch (data.phase) {
		case "lfs":
			return {
				stage: t("git.publish.progress.stage.lfs"),
				speed: formatSpeed(data.uploadSpeedBytes),
				details: countOf("lfs", data),
			};
		case "negotiating":
			return { stage: t("git.publish.progress.stage.negotiating"), speed: "", details: "" };
		case "buildingPack":
			return {
				stage: t("git.publish.progress.stage.building-pack"),
				speed: "",
				details: countOf("building-pack", data),
			};
		case "uploading":
			return {
				stage: t("git.publish.progress.stage.uploading"),
				speed: formatSpeed(data.uploadSpeedBytes),
				details: countOf("uploading", data),
			};
		case "remoteMessages":
			return { stage: t("git.publish.progress.stage.remote-messages"), speed: "", details: "" };
	}
};

const TRANSFER_START = 10;
const TRANSFER_END = 90;

const shareOf = (done: number, total: number): number => (total > 0 ? Math.min(1, done / total) : 0);

const overallPercentOf = (data: PushData): number => {
	switch (data.phase) {
		case "negotiating":
			return 5;
		case "buildingPack":
			return 5 + Math.round(5 * shareOf(data.objectsHandled, data.totalObjects));
		case "lfs":
		case "uploading":
			return (
				TRANSFER_START + Math.round((TRANSFER_END - TRANSFER_START) * shareOf(data.sentBytes, data.totalBytes))
			);
		case "remoteMessages":
			return 95;
	}
};

const etaOf = ({ sentBytes, totalBytes, uploadSpeedBytes }: PushData): string =>
	totalBytes > sentBytes && uploadSpeedBytes > 0
		? t("git.publish.progress.eta", { seconds: Math.ceil((totalBytes - sentBytes) / uploadSpeedBytes) })
		: "";

const describePublishProgress = ({ data }: PublishProgress): PublishProgressDescription => ({
	...describeStage(data),
	overallPercent: overallPercentOf(data),
	sentBytes: data.sentBytes,
	totalBytes: data.totalBytes,
	transferred: data.sentBytes > 0 ? formatBytes(data.sentBytes, 1) : "",
	total: data.totalBytes > 0 ? formatBytes(data.totalBytes, 1) : "",
	eta: etaOf(data),
});

export const hasVolumeToSend = ({ sentBytes, totalBytes }: PublishProgressDescription): boolean =>
	totalBytes > 0 && sentBytes < totalBytes;

export const sentShare = ({ sentBytes, totalBytes }: PublishProgressDescription): number =>
	totalBytes > 0 ? Math.min(100, (sentBytes / totalBytes) * 100) : 0;

export const publishVolume = ({ sentBytes, totalBytes }: PublishProgressDescription): string =>
	totalBytes > 0 ? `${formatBytes(sentBytes)} / ${formatBytes(totalBytes)}` : "";

export const publishStageTooltip = (
	progress: PublishProgressDescription,
	{ standalone }: { standalone: boolean } = { standalone: false },
): string => {
	const told = standalone ? join([progress.details, publishVolume(progress), progress.speed]) : progress.details;
	return told ? `${progress.stage}\n${told}` : progress.stage;
};

export default describePublishProgress;

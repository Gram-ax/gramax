import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import describePublishProgress, {
	hasVolumeToSend,
	publishStageTooltip,
	publishVolume,
	sentShare,
} from "./describePublishProgress";
import type { PublishProgress } from "./PublishProgress";

type PushData = PublishProgress["data"];

const MB = 1024 * 1024;
const TOTAL = 1_095_216_660;

const push = (phase: PushData["phase"], data: Partial<PushData> = {}): PublishProgress => ({
	type: "push",
	data: {
		id: 7,
		phase,
		objectsHandled: 0,
		totalObjects: 0,
		bytes: 0,
		uploadSpeedBytes: 0,
		sentBytes: 0,
		totalBytes: 0,
		...data,
	},
});

const lfsMidFile = push("lfs", {
	objectsHandled: 1,
	totalObjects: 3,
	bytes: 120 * MB,
	sentBytes: 120 * MB,
	totalBytes: TOTAL,
	uploadSpeedBytes: 8_808_038,
});
const packing = push("buildingPack", {
	objectsHandled: 120,
	totalObjects: 340,
	sentBytes: 1000 * MB,
	totalBytes: TOTAL,
});
const uploading = push("uploading", {
	objectsHandled: 80,
	totalObjects: 340,
	bytes: 6_501_171,
	sentBytes: 1006 * MB,
	totalBytes: TOTAL,
	uploadSpeedBytes: 1_887_437,
});
const answered = push("remoteMessages", { sentBytes: TOTAL, totalBytes: TOTAL });

const volumeOf = (progress: PublishProgress): string => publishVolume(describePublishProgress(progress));
const hintOf = (progress: PublishProgress): string => publishStageTooltip(describePublishProgress(progress));
const navigationOf = (progress: PublishProgress): string =>
	publishStageTooltip(describePublishProgress(progress), { standalone: true });

describe("describePublishProgress", () => {
	const originalLanguage = getCachedSetting("general.language");

	beforeEach(() => cachedSettingsStore.getState().set("general.language", UiLanguage.ru));
	afterEach(() => cachedSettingsStore.getState().set("general.language", originalLanguage));

	describe("description", () => {
		it.each([
			["lfs", "Загрузка файлов LFS"],
			["negotiating", "Согласование с хранилищем"],
			["buildingPack", "Подготовка изменений"],
			["uploading", "Передача изменений"],
			["remoteMessages", "Ответ хранилища"],
		] as const)("names %s", (phase, stage) => {
			expect(describePublishProgress(push(phase)).stage).toBe(stage);
		});

		it("carries the bytes of the whole push, the speed, and the objects of the stage apart", () => {
			expect(describePublishProgress(lfsMidFile)).toMatchObject({
				stage: "Загрузка файлов LFS",
				sentBytes: 120 * MB,
				totalBytes: TOTAL,
				speed: "8.40 МБ/с",
				details: "Отправлено 1 из 3 LFS-объектов",
			});
			expect(describePublishProgress(uploading)).toMatchObject({
				stage: "Передача изменений",
				sentBytes: 1006 * MB,
				totalBytes: TOTAL,
				speed: "1.80 МБ/с",
				details: "Отправлено 80 объектов из 340",
			});
		});

		it.each(["negotiating", "buildingPack", "remoteMessages"] as const)(
			"has no speed while %s, whatever the event carries",
			(phase) => {
				expect(describePublishProgress(push(phase, { uploadSpeedBytes: 1536 })).speed).toBe("");
			},
		);

		it.each([
			["lfs knows no total of them", push("lfs", { sentBytes: 5 * MB, totalBytes: TOTAL })],
			["buildingPack knows no total of them", push("buildingPack", { totalBytes: TOTAL })],
			["uploading knows no total of them", push("uploading", { totalBytes: TOTAL })],
			["negotiating", push("negotiating", { objectsHandled: 2, totalObjects: 2 })],
			["remoteMessages", push("remoteMessages", { objectsHandled: 2, totalObjects: 2 })],
		])("counts no objects while %s", (_name, progress) => {
			expect(describePublishProgress(progress).details).toBe("");
		});
	});

	describe("volume over the bar", () => {
		it("tells the sent and the total bytes of the whole push", () => {
			expect(volumeOf(lfsMidFile)).toBe("120 МБ / 1.02 ГБ");
			expect(volumeOf(push("lfs", { totalObjects: 3, totalBytes: TOTAL }))).toBe("0 Б / 1.02 ГБ");
			expect(volumeOf(answered)).toBe("1.02 ГБ / 1.02 ГБ");
		});

		it("says nothing about a volume the push does not know", () => {
			expect(volumeOf(push("negotiating"))).toBe("");
			expect(volumeOf(push("uploading", { objectsHandled: 80, totalObjects: 340, sentBytes: 5 * MB }))).toBe("");
		});
	});

	describe("tooltip of the question mark", () => {
		it.each([
			["lfs", lfsMidFile, "Загрузка файлов LFS\nОтправлено 1 из 3 LFS-объектов"],
			["negotiating", push("negotiating", { totalBytes: TOTAL }), "Согласование с хранилищем"],
			["buildingPack", packing, "Подготовка изменений\nПодготовлено 120 объектов из 340"],
			["uploading", uploading, "Передача изменений\nОтправлено 80 объектов из 340"],
			["remoteMessages", answered, "Ответ хранилища"],
		])("tells the stage and its objects, not what the line shows, at %s", (_phase, progress, text) => {
			expect(hintOf(progress)).toBe(text);
		});
	});

	describe("tooltip of the navigation button", () => {
		it.each([
			["lfs", lfsMidFile, "Загрузка файлов LFS\nОтправлено 1 из 3 LFS-объектов, 120 МБ / 1.02 ГБ, 8.40 МБ/с"],
			["buildingPack", packing, "Подготовка изменений\nПодготовлено 120 объектов из 340, 1000 МБ / 1.02 ГБ"],
			["uploading", uploading, "Передача изменений\nОтправлено 80 объектов из 340, 1006 МБ / 1.02 ГБ, 1.80 МБ/с"],
			["remoteMessages", answered, "Ответ хранилища\n1.02 ГБ / 1.02 ГБ"],
		])(
			"tells the stage, then its objects, the volume and the speed in one phrase at %s",
			(_phase, progress, text) => {
				expect(navigationOf(progress)).toBe(text);
			},
		);

		it("leaves out what is not known", () => {
			expect(navigationOf(push("negotiating"))).toBe("Согласование с хранилищем");
			expect(navigationOf(push("uploading", { objectsHandled: 80, totalObjects: 340 }))).toBe(
				"Передача изменений\nОтправлено 80 объектов из 340",
			);
			expect(navigationOf(push("uploading", { sentBytes: 18 * MB, totalBytes: 48 * MB }))).toBe(
				"Передача изменений\n18 МБ / 48 МБ",
			);
		});

		it("is written in the interface language", () => {
			cachedSettingsStore.getState().set("general.language", UiLanguage.en);

			expect(navigationOf(lfsMidFile)).toBe(
				"Uploading LFS files\nSent 1 of 3 LFS objects, 120 MB / 1.02 GB, 8.40 MB/s",
			);
		});
	});

	describe("bar", () => {
		it("fills by the bytes of the whole push, not by the objects of the stage", () => {
			const progress = push("lfs", {
				objectsHandled: 3,
				totalObjects: 4,
				sentBytes: 12 * MB,
				totalBytes: 48 * MB,
			});

			expect(sentShare(describePublishProgress(progress))).toBe(25);
		});

		it("is full once all is sent", () => {
			expect(sentShare(describePublishProgress(answered))).toBe(100);
		});

		it("stays empty while the volume is unknown, and never runs past its end", () => {
			expect(sentShare(describePublishProgress(push("uploading", { sentBytes: 5 * MB })))).toBe(0);
			expect(
				sentShare(describePublishProgress(push("uploading", { sentBytes: 50 * MB, totalBytes: 48 * MB }))),
			).toBe(100);
		});
	});

	describe("volume to send", () => {
		it.each([
			["nothing sent of a known volume", push("lfs", { totalBytes: TOTAL }), true],
			["a part sent", lfsMidFile, true],
			["all sent", answered, false],
			["an unknown volume", push("uploading", { sentBytes: 5 * MB }), false],
		])("is there with %s: %p", (_name, progress, expected) => {
			expect(hasVolumeToSend(describePublishProgress(progress))).toBe(expected);
		});
	});

	describe("overall percent", () => {
		it("holds fixed points for the stages that send nothing", () => {
			expect(describePublishProgress(push("negotiating")).overallPercent).toBe(5);
			expect(describePublishProgress(answered).overallPercent).toBe(95);
		});

		it("moves through preparation by the packed objects", () => {
			expect(
				describePublishProgress(push("buildingPack", { objectsHandled: 0, totalObjects: 10 })).overallPercent,
			).toBe(5);
			expect(
				describePublishProgress(push("buildingPack", { objectsHandled: 10, totalObjects: 10 })).overallPercent,
			).toBe(10);
		});

		it("follows the sent share of the whole volume through LFS and the pack", () => {
			const half = TOTAL / 2;
			expect(describePublishProgress(push("lfs", { sentBytes: half, totalBytes: TOTAL })).overallPercent).toBe(
				50,
			);
			expect(
				describePublishProgress(push("uploading", { sentBytes: half, totalBytes: TOTAL })).overallPercent,
			).toBe(50);
			expect(
				describePublishProgress(push("uploading", { sentBytes: TOTAL, totalBytes: TOTAL })).overallPercent,
			).toBe(90);
		});
	});

	describe("remaining time", () => {
		it("is told from the remaining volume and the speed, with or without LFS", () => {
			const pack = push("uploading", { sentBytes: 2 * MB, totalBytes: 12 * MB, uploadSpeedBytes: 2 * MB });
			expect(describePublishProgress(pack).eta).toBe("≈ 5 с");
		});

		it("is empty without a speed or once everything is sent", () => {
			expect(describePublishProgress(packing).eta).toBe("");
			expect(describePublishProgress(answered).eta).toBe("");
		});
	});
});

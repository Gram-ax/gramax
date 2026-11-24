import type { OperationHandle } from "@core/Operations/Operation";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { type PublishProgress, reportPublishProgress } from "./PublishProgress";

const handle = (): OperationHandle<PublishProgress> & { report: jest.Mock } => ({
	id: "op-1",
	signal: new AbortController().signal,
	report: jest.fn(),
	setStatus: jest.fn(),
	setCancellable: jest.fn(),
});

const push = (phase: PublishProgress["data"]["phase"]): RemoteProgress => ({
	type: "push",
	data: {
		id: 7,
		phase,
		objectsHandled: 0,
		totalObjects: 1,
		bytes: 0,
		uploadSpeedBytes: 0,
		sentBytes: 5,
		totalBytes: 10,
	},
});

const packUpload = (loaded: number, total: number): RemoteProgress => ({
	type: "packUpload",
	data: { id: 7, loaded, total, uploadSpeedBytes: 99 },
});

const volume = (operation: ReturnType<typeof handle>) =>
	operation.report.mock.calls.map(([progress]: [PublishProgress]) => [
		progress.data.phase,
		progress.data.sentBytes,
		progress.data.totalBytes,
		progress.data.uploadSpeedBytes,
	]);

describe("reportPublishProgress", () => {
	it.each([push("lfs"), push("negotiating"), push("uploading"), push("remoteMessages")])(
		"reports the push at $data.phase to the operation",
		(progress) => {
			const operation = handle();

			reportPublishProgress(operation)(progress);

			expect(operation.report).toHaveBeenCalledWith(progress);
		},
	);

	it("closes cancellation once the storage answers, and not before", () => {
		const operation = handle();
		const report = reportPublishProgress(operation);

		report(push("uploading"));
		expect(operation.setCancellable).not.toHaveBeenCalled();

		report(push("remoteMessages"));
		expect(operation.setCancellable).toHaveBeenCalledWith(false);
	});

	it("closes cancellation once libgit2 has written the whole pack", () => {
		const operation = handle();
		const report = reportPublishProgress(operation);
		const written = push("uploading");
		if (written.type === "push") written.data.objectsHandled = written.data.totalObjects;

		report(written);

		expect(operation.setCancellable).toHaveBeenCalledWith(false);
	});

	it("closes cancellation once the web transport sends the pack, which nothing stops midway", () => {
		const operation = handle();
		const report = reportPublishProgress(operation);
		report(push("uploading"));
		expect(operation.setCancellable).not.toHaveBeenCalled();

		report(packUpload(1, 10));

		expect(operation.setCancellable).toHaveBeenCalledWith(false);
	});

	it("keeps cancellation open while LFS objects go", () => {
		const operation = handle();

		reportPublishProgress(operation)(push("lfs"));

		expect(operation.setCancellable).not.toHaveBeenCalled();
	});

	it.each<RemoteProgress>([
		{ type: "sideband", data: { id: 7, remoteText: "remote: hello" } },
		{ type: "download", data: { id: 7, bytes: 1, downloadSpeedBytes: 1 } },
		{
			type: "lfs",
			data: {
				totalBytes: 10,
				totalObjects: 1,
				bytesHandled: 5,
				objectsHandled: 0,
				nextObjectSize: 10,
				downloadSpeedBytes: 0,
			},
		},
		{ type: "finish", data: { isCancelled: false } },
	])("keeps $type away from the operation", (progress) => {
		const operation = handle();

		reportPublishProgress(operation)(progress);

		expect(operation.report).not.toHaveBeenCalled();
	});

	it("adds the pack the web transport has sent to the last push of uploading", () => {
		const operation = handle();
		const report = reportPublishProgress(operation);

		report(push("uploading"));
		report(packUpload(3, 8));
		report(packUpload(8, 8));
		// libgit2's last transfer report comes after the request: the pack stays counted.
		report(push("uploading"));
		report(push("remoteMessages"));

		expect(volume(operation)).toEqual([
			["uploading", 5, 10, 0],
			["uploading", 8, 13, 99],
			["uploading", 13, 13, 99],
			["uploading", 13, 13, 99],
			["remoteMessages", 5, 10, 0],
		]);
	});
});

/** @jest-environment node */
import ApplicationCache from "@app/cache/ApplicationCache";
import Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import OperationRegistry from "@core/Operations/OperationRegistry";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type StorageData from "@ext/storage/models/StorageData";

const WORKSPACE = "/ws";
const subject = cloneSubject(WORKSPACE, "docs");

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const entry = (props: CatalogProps = {}) => ({ name: "docs", props }) as BaseCatalog;

describe("RepositoryProvider.tryInitEntryCloningStatus", () => {
	let operations: OperationRegistry;
	let rp: RepositoryProvider;

	beforeEach(() => {
		operations = new OperationRegistry();
		rp = new RepositoryProvider(null, operations, new ApplicationCache());
	});

	test.each(["clone", "recover"] as const)("marks an entry whose %s is going as cloning", (kind) => {
		let finish: () => void;
		operations.start({ kind, subject }, () => new Promise<void>((resolve) => (finish = resolve)));
		const docs = entry();

		rp.tryInitEntryCloningStatus(WORKSPACE, docs, jest.fn());

		expect(docs.props.isCloning).toBe(true);
		expect(rp.findGoingClone(subject)).toMatchObject({ kind, status: "running" });
		finish();
	});

	test("leaves an entry of another catalog and of another workspace alone", () => {
		operations.start({ kind: "clone", subject }, () => new Promise<void>(() => undefined));
		const other = { name: "api", props: {} } as BaseCatalog;
		const elsewhere = entry();

		rp.tryInitEntryCloningStatus(WORKSPACE, other, jest.fn());
		rp.tryInitEntryCloningStatus("/other-ws", elsewhere, jest.fn());

		expect(other.props).toEqual({});
		expect(elsewhere.props).toEqual({});
	});

	test("tells the entry's owner when its clone is over, so a read taken meanwhile can be made again", async () => {
		let finish: () => void;
		operations.start({ kind: "clone", subject }, () => new Promise<void>((resolve) => (finish = resolve)));
		const onCloneDone = jest.fn();

		rp.tryInitEntryCloningStatus(WORKSPACE, entry(), onCloneDone);
		expect(onCloneDone).not.toHaveBeenCalled();
		finish();
		await flush();

		expect(onCloneDone).toHaveBeenCalledTimes(1);
	});

	test("asks for no call when there is no clone to wait for", () => {
		const onCloneDone = jest.fn();

		rp.tryInitEntryCloningStatus(WORKSPACE, entry(), onCloneDone);

		expect(onCloneDone).not.toHaveBeenCalled();
	});

	test("forgets what the last clone of the catalog ended with, and marks nothing", async () => {
		for (const work of [() => Promise.resolve(), () => Promise.reject(new Error("no network"))]) {
			operations.start({ kind: "clone", subject, keepOutcome: true }, work);
			await flush();
			expect(operations.find("clone", subject)).not.toBeNull();
			const docs = entry();

			rp.tryInitEntryCloningStatus(WORKSPACE, docs, jest.fn());

			expect(docs.props).toEqual({});
			expect(operations.find("clone", subject)).toBeNull();
		}
	});
});

describe("RepositoryProvider starts a clone and a recovery", () => {
	const data = { source: { sourceType: SourceType.gitLab }, group: "g", name: "docs" } as never as StorageData;
	const fs = {
		fp: { default: () => ({ rootPath: new Path(WORKSPACE) }), exists: async () => false, readdir: async () => [] },
	} as never as FileStructure;
	let operations: OperationRegistry;
	let rp: RepositoryProvider;
	let finish: () => void;
	const held = () => new Promise<void>((resolve) => (finish = resolve));
	const repo = { absolutePath: new Path(`${WORKSPACE}/docs`), recover: held } as never as BrokenRepository;

	const starts = {
		clone: () => rp.clone(fs, new Path("docs"), subject, data),
		recover: () => rp.recover(repo, subject, data),
	};

	beforeAll(() => XxHash.init());

	beforeEach(() => {
		operations = new OperationRegistry();
		rp = new RepositoryProvider(null, operations, new ApplicationCache());
		jest.spyOn(GitStorage, "clone").mockImplementation(held);
	});

	afterEach(() => jest.restoreAllMocks());

	test.each(["clone", "recover"] as const)(
		"the %s is an operation, in place of the outcome kept before, by the time the call returns",
		async (kind) => {
			const previous = operations.start({ kind, subject, keepOutcome: true }, async () => undefined);
			await flush();
			expect(operations.find(kind, subject)).toMatchObject({ id: previous.id, status: "done" });

			const going = starts[kind]();

			const started = operations.find(kind, subject);
			expect(started.id).not.toBe(previous.id);
			expect(["queued", "running"]).toContain(started.status);
			await flush();
			finish();
			await expect(going).resolves.toEqual({ status: "done" });
		},
	);

	test.each(["clone", "recover"] as const)(
		"a second %s of the catalog is refused at the call: no promise is left to reject",
		async (kind) => {
			const going = starts[kind]();
			await flush();

			expect(() => starts[kind]()).toThrow("is already going");

			finish();
			await going;
		},
	);
});

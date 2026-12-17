/** @jest-environment node */
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import rustCall from "@app/resolveModule/rustcall";
import type Context from "@core/Context/Context";
import IoError from "@core/FileProvider/DiskFileProvider/DFPIOError";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { MAX_FILE_SIZE } from "@core/Resource/assertMaxFileSize";
import ResourceManager from "@core/Resource/ResourceManager";
import type { InAppMedia } from "@ext/media/logic/createInAppMedia";
import { PortalVideoFiles } from "@ext/media/logic/PortalVideoFiles";
import { ticketSource, type VideoSource } from "@ext/media/model/VideoSource";
import { createMediaStream, type MediaStream } from "@ext/media/stream";
import { createConfiguredObjectStore } from "@ext/media/stream/node/fsObjectStore";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import getFile from "./getFile";
import getUrl from "./getUrl";
import prepareFile from "./prepareFile";

jest.mock("@app/resolveModule/rustcall", () => {
	const actual = jest.requireActual("@app/resolveModule/rustcall");
	return {
		...actual,
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: jest.fn(actual.default),
	};
});

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

type GetUrlArgs = Parameters<typeof getUrl.do>[0];

const VIDEO = Uint8Array.from({ length: 300 }, (_, i) => i % 199);
// The SHA-256 of VIDEO: the portal's store checks what it keeps.
const OID = "983fc38ac8e8cee34c66005f50ebc23398b81af8d10a4824640f2502b449c487";
const POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize ${VIDEO.length}\n`;
const BATCH_URL = "https://gitlab.example/gx/test/docs.git/info/lfs/objects/batch";
const HREF = "https://gitlab.example/lfs/obj";

class Reader extends User {
	override get type() {
		return "enterprise" as const;
	}
}

/** The git host the portal reads LFS from: answers the portal's token only, and `Range` on the object. */
const lfsHost = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
	const request = new Request(input, init);
	if (request.url === BATCH_URL) {
		if (request.headers.get("authorization") !== `Basic ${btoa("oauth2:portal-token")}`)
			return new Response(null, { status: 401 });
		return Response.json({ objects: [{ oid: OID, size: VIDEO.length, actions: { download: { href: HREF } } }] });
	}
	const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(request.headers.get("range") ?? "") ?? [];
	if (request.url !== HREF || !start) return new Response(null, { status: 404 });
	const last = Math.min(Number(end), VIDEO.length - 1);
	return new Response(VIDEO.slice(Number(start), last + 1), {
		status: 206,
		headers: { "Content-Range": `bytes ${start}-${last}/${VIDEO.length}` },
	});
};

/** A portal with the catalog `docs`, whose article `docs/video.md` shows `./clip.mp4` and `./clip.mov`, LFS pointers on disk. */
let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "video-get-url-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const portal = async (
	token = "portal-token",
	storageUrl = "https://gitlab.example/gx/test/docs.git",
	stat: { size: number; content: string | Uint8Array } = { size: POINTER.length, content: POINTER },
	storeBytes = 10_000,
) => {
	const articlePath = new Path("docs/video.md");
	const resourceManager = new ResourceManager(null, articlePath.parentDirectoryPath);
	resourceManager.set(new Path("./clip.mp4"));
	resourceManager.set(new Path("./clip.mov"));
	const article = {
		type: ItemType.article,
		props: {},
		ref: { path: articlePath },
		neededPermission: new Permission([]),
		getContent: async () => "",
		beginParse: () => () => {},
		isParseStale: () => false,
		parsedContent: {
			isNull: async () => false,
			read: async (reader: (content: object) => unknown) =>
				reader({ parsedContext: { getResourceManager: () => resourceManager } }),
		},
	};
	const docs = {
		name: "docs",
		basePath: new Path("docs"),
		props: {},
		perms: new Permission([]),
		findItemByItemPath: (path: Path) => (path.value === articlePath.value ? article : undefined),
		repo: {
			storage: {
				getUrl: async () => storageUrl,
				getSourceName: async () => "gitlab.example",
				getType: async () => "GitLab",
			},
		},
	};
	const fp = {
		exists: async (path: Path) => path.value === "docs/clip.mp4" || path.value === "docs/clip.mov",
		getStat: async () => ({ size: stat.size }),
		readAsBinary: async () => Buffer.from(stat.content),
	};
	// The object as the portal's git pulls it, into its own LFS storage.
	const gitCopy = join(dir, "git-lfs-object");
	await writeFile(gitCopy, VIDEO);
	const lfsObjectFile = jest.fn(async () => ({ oid: OID, size: VIDEO.length, path: gitCopy }));
	Object.assign(docs.repo, { path: new Path("docs"), gvc: { lfsObjectFile } });
	const store = await createConfiguredObjectStore(
		{ cacheDir: join(dir, "store"), cacheMaxBytes: storeBytes },
		(error) => {
			throw error;
		},
	);
	const log = jest.fn();
	const portalVideoFiles = new PortalVideoFiles(store, {
		maxBytes: storeBytes,
		maxDownloads: 1,
		log,
		detached: (work) => work(),
	});
	const media: MediaStream = await createMediaStream({
		host: {},
		config: {
			ticketTtlSeconds: 600,
			windowBytes: 100,
			windowCacheBytes: 1000,
			streamsPerTicket: 4,
			streamsPerClient: 8,
			trustedProxyHops: 0,
			cacheMaxBytes: 1000,
			maxDownloads: 1,
		},
		fetch: lfsHost,
	});
	const app = {
		parser: {},
		parserContextFactory: {},
		portalMedia: media,
		portalVideoFiles,
		conf: { basePath: new Path("/portal") },
		rp: { getSourceData: () => ({ domain: "gitlab.example", token, gitServerUsername: "autopull" }) },
		wm: {
			current: () => ({
				getCatalog: async (name: string) => (name === "docs" ? docs : undefined),
				getBaseCatalogByPath: () => undefined,
				getFileProvider: () => fp,
			}),
		},
	};
	for (const command of [getUrl, getFile, prepareFile]) Reflect.set(command, "_app", app);

	const args = (user: User, src: string) => ({
		ctx: { user } as Context,
		src: new Path(src),
		articlePath,
		catalogName: "docs",
		providerType: undefined as GetUrlArgs["providerType"],
	});
	const ask = (user: User, src = "./clip.mp4") => getUrl.do(args(user, src));
	const prepare = (user: User, src = "./clip.mp4") => prepareFile.do(args(user, src));
	const read = (user: User, src = "./clip.mp4") =>
		getFile.do({ ...args(user, src), download: false, signal: new AbortController().signal });
	return { media, ask, prepare, read, gitCopy, lfsObjectFile, log };
};

const commandUrl = (command: string, src = "./clip.mp4") =>
	`/portal/api/article/video/${command}?catalogName=docs&src=${encodeURIComponent(src)}&articlePath=docs%2Fvideo.md`;
const pulledFile = (src = "./clip.mp4") =>
	expect.objectContaining({
		kind: "ticket",
		url: commandUrl("getFile", src),
		statusUrl: commandUrl("prepareFile", src),
		prepareOnPlay: true,
	});

const untilPrepared = async (prepare: () => Promise<{ state: string }>) => {
	for (let attempt = 0; attempt < 100; attempt++) {
		const status = await prepare();
		if (status.state !== "preparing") return status;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error("the object was never prepared");
};

const reader = () => {
	const user = new Reader();
	user.addCatalogPermission("docs", readPermission);
	return user;
};

describe("article/video/getUrl on the portal", () => {
	it("names a reader who signed in to the portal in the ticket, and no one for an anonymous reader", async () => {
		const { ask } = await portal();
		const signedIn = new Reader(true, { id: "reader-id", mail: "reader@example.com", name: "Reader" });
		signedIn.addCatalogPermission("docs", readPermission);
		const viewerOf = (source: VideoSource) => {
			if (source.kind !== "ticket") throw new Error(`no ticket: ${source.kind}`);
			const [payload] = source.url.slice("/portal/-/media/v/".length).split(".");
			return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))[6];
		};
		expect(viewerOf(await ask(signedIn))).toEqual(expect.any(String));
		expect(viewerOf(await ask(reader()))).toBeNull();
	});

	it("refuses a reader without access to the catalog, before any ticket", async () => {
		const { ask } = await portal();
		expect(await ask(new Reader())).toEqual({ kind: "denied" });
	});

	it("refuses a file of the catalog that the article does not show", async () => {
		const { ask } = await portal();
		expect(await ask(reader(), "./other.mp4")).toEqual({ kind: "denied" });
		expect(await ask(reader(), "../../secrets/clip.mp4")).toEqual({ kind: "denied" });
	});

	it("has the portal's git pull a file whose LFS batch the host refuses, and plays it by ranges from the portal's store", async () => {
		const { ask, prepare, read, gitCopy } = await portal("");
		expect(await ask(reader())).toEqual(pulledFile());

		expect(await untilPrepared(() => prepare(reader()))).toEqual({ state: "ready" });
		expect(existsSync(gitCopy)).toBe(false);
		expect(await ask(reader())).toEqual({ kind: "file", url: commandUrl("getFile") });
		const answer = await read(reader());
		if (!answer || !("file" in answer)) throw new Error("no file from the store");
		expect(answer.file.size).toBe(VIDEO.length);
	});

	it("has the portal's git pull a file of a catalog cloned over SSH, which the module cannot stream", async () => {
		const { ask, prepare } = await portal("portal-token", "git@gitlab.example:gx/test/docs.git");
		expect(await ask(reader())).toEqual(pulledFile());
		expect(await untilPrepared(() => prepare(reader()))).toEqual({ state: "ready" });
	});

	it("keeps git's own copy of a format the module does not stream, which the eager pull fetches anyway", async () => {
		const { ask, prepare, gitCopy } = await portal();
		expect(await ask(reader(), "./clip.mov")).toEqual(pulledFile("./clip.mov"));
		expect(await untilPrepared(() => prepare(reader(), "./clip.mov"))).toEqual({ state: "ready" });
		expect(existsSync(gitCopy)).toBe(true);
	});

	it("pulls nothing the module streams, and serves no file for it", async () => {
		const { prepare, read, lfsObjectFile } = await portal();
		expect(await prepare(reader())).toEqual({ state: "error", code: "refused" });
		expect(await read(reader())).toBeUndefined();
		expect(lfsObjectFile).not.toHaveBeenCalled();
	});

	it("tells the player the file is unavailable when the portal's git could not pull it", async () => {
		const { ask, prepare, lfsObjectFile } = await portal("");
		lfsObjectFile.mockResolvedValue(null);
		await ask(reader());
		expect(await untilPrepared(() => prepare(reader()))).toEqual({ state: "error", code: "refused" });
	});

	it("pulls nothing larger than the portal's store, and says so before any pull", async () => {
		const { ask, prepare, lfsObjectFile } = await portal("", undefined, undefined, VIDEO.length - 1);
		expect(await ask(reader())).toEqual({ kind: "unavailable" });
		expect(await prepare(reader())).toEqual({ state: "error", code: "refused" });
		expect(lfsObjectFile).not.toHaveBeenCalled();
	});

	it("serves no git-tree file larger than the portal reads into memory", async () => {
		const huge = { size: 300 * 1024 * 1024, content: "not an LFS pointer" };
		const { ask, read } = await portal("portal-token", undefined, huge);
		expect(await ask(reader())).toEqual({ kind: "unavailable" });
		expect(await read(reader())).toBeUndefined();
	});
});

/** The catalog's video is a plain file of the workspace: not in LFS, or its object already pulled. */
const withVideoOn = (fp: object) => {
	const app = Reflect.get(getUrl, "_app");
	Object.assign(fp, {
		exists: async (path: Path) => path.value === "docs/clip.mp4",
		getStat: async () => ({ size: VIDEO.length * 1000 }),
		readAsBinary: async () => Buffer.from(VIDEO),
	});
	Reflect.set(getUrl, "_app", {
		...app,
		wm: { current: () => ({ ...app.wm.current(), getFileProvider: () => fp }) },
	});
};

describe("article/video/getUrl in the web app", () => {
	beforeEach(() => jest.mocked(getExecutingEnvironment).mockReturnValue("web"));
	afterEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
		jest.mocked(rustCall).mockImplementation(jest.requireActual("@app/resolveModule/rustcall").default);
	});

	const editor = async (size: number) => {
		const pointer = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize ${size}\n`;
		const ssh = "git@gitlab.example:gx/test/docs.git";
		const { ask } = await portal("portal-token", ssh, { size: pointer.length, content: pointer });
		Reflect.set(getUrl, "_app", { ...Reflect.get(getUrl, "_app"), portalMedia: undefined });
		return ask;
	};

	it("reads a video it cannot stream whole while its git can hold it", async () => {
		expect(await (await editor(MAX_FILE_SIZE))(reader())).toEqual({ kind: "download" });
	});

	it("does not read whole a video past the limit its git holds in memory", async () => {
		expect(await (await editor(MAX_FILE_SIZE + 1))(reader())).toEqual({ kind: "unavailable" });
	});

	it("asks the GES Cloud organization for a ticket of a catalog its git proxy serves", async () => {
		const { ask } = await portal("user-token", "https://acme.gramax.test/acme/docs/catalog.git");
		const app = Reflect.get(getUrl, "_app");
		Reflect.set(getUrl, "_app", {
			...app,
			portalMedia: undefined,
			settings: { resolveServices: () => ({}) },
			wm: {
				current: () => ({
					...app.wm.current(),
					config: async () => ({ enterpriseCloud: { url: "https://acme.gramax.test" } }),
					yaml: () => ({ get: () => undefined }),
				}),
			},
		});
		const fetchTicket = jest.spyOn(global, "fetch").mockResolvedValue(Response.json({ url: "v/t", expiresAt: 1 }));

		try {
			expect(await ask(reader())).toEqual(ticketSource("https://acme.gramax.test/-/media/v/t", 1, false));
			expect(fetchTicket).toHaveBeenCalledWith("https://acme.gramax.test/-/media/ticket", expect.anything());
		} finally {
			fetchTicket.mockRestore();
		}
	});

	/** The wasm worker answers each `fs.stored_file` with the next of `answers`; every other call goes through. */
	const storedFile = (...answers: (() => Promise<File>)[]) => {
		const { default: actual } = jest.requireActual("@app/resolveModule/rustcall");
		jest.mocked(rustCall).mockImplementation((command, args) =>
			command === "fs.stored_file" ? answers.shift()() : actual(command, args),
		);
	};

	const locked = async (): Promise<File> => {
		throw new IoError({ name: "IO (stored_file)", code: "Locked", message: "NoModificationAllowedError" });
	};

	const editorWithFile = async () => {
		const ask = await editor(MAX_FILE_SIZE);
		withVideoOn(new DiskFileProvider(new Path("/mnt/workspace")));
		return ask;
	};

	it("gives the player an object URL of the very File the wasm worker posted, its bytes never read", async () => {
		const file = new File([VIDEO], "clip.mp4", { type: "video/mp4" });
		const arrayBuffer = jest.spyOn(file, "arrayBuffer");
		storedFile(async () => file);
		const ask = await editorWithFile();

		const createObjectURL = jest.fn((_: Blob) => "blob:app/clip");
		Object.assign(URL, { createObjectURL });

		expect(await ask(reader())).toEqual({ kind: "file", url: "blob:app/clip" });
		expect(createObjectURL.mock.calls[0][0]).toBe(file);
		expect(arrayBuffer).not.toHaveBeenCalled();
		expect(jest.mocked(rustCall)).toHaveBeenCalledWith("fs.stored_file", {
			scope: { kind: "disk", root: "/mnt/workspace" },
			path: "/mnt/workspace/docs/clip.mp4",
		});
	});

	it("asks again for a file the wasm file system holds locked for a moment", async () => {
		const file = new File([VIDEO], "clip.mp4", { type: "video/mp4" });
		storedFile(locked, async () => file);
		Object.assign(URL, { createObjectURL: () => "blob:app/clip" });
		const ask = await editorWithFile();

		expect(await ask(reader())).toEqual({ kind: "file", url: "blob:app/clip" });
	});

	it("answers unavailable, not a whole read, once a file stays locked or cannot be opened", async () => {
		storedFile(locked, locked, locked);
		expect(await (await editorWithFile())(reader())).toEqual({ kind: "unavailable" });

		storedFile(async () => {
			throw new IoError({ name: "IO (stored_file)", code: "Other", message: "NotFoundError" });
		});
		expect(await (await editorWithFile())(reader())).toEqual({ kind: "unavailable" });
	});
});

describe("article/video/getUrl in the desktop", () => {
	beforeEach(() => jest.mocked(getExecutingEnvironment).mockReturnValue("tauri"));
	afterEach(() => jest.mocked(getExecutingEnvironment).mockReturnValue("docportal"));

	/** The portal's catalog opened in the desktop, whose git reads LFS with the user's own token. */
	const desktop = async () => {
		const { ask } = await portal("user-token");
		const app = Reflect.get(getUrl, "_app");
		const lfsObjectFile = jest.fn(async () => ({ oid: OID, size: VIDEO.length, path: "/objects/clip" }));
		const docs = await app.wm.current().getCatalog("docs");
		docs.repo.path = new Path("docs");
		docs.repo.gvc = { lfsObjectFile };
		const stream = jest.fn<Promise<VideoSource>, Parameters<InAppMedia["stream"]>>(async () =>
			ticketSource("gx-media://localhost/v/t", 1, false),
		);
		const file = jest.fn<VideoSource, Parameters<InAppMedia["file"]>>(() => ({
			kind: "file" as const,
			url: "gx-media://localhost/f/id",
		}));
		const getInAppMedia = jest.fn(async () => ({ stream, file }));
		Reflect.set(getUrl, "_app", { ...app, portalMedia: undefined, getInAppMedia });
		return { ask, stream, file, lfsObjectFile, getInAppMedia };
	};

	it("starts the media module for a video, not with the app", async () => {
		const { ask, getInAppMedia } = await desktop();
		withVideoOn(new DiskFileProvider(new Path("/data/workspace")));
		expect(getInAppMedia).not.toHaveBeenCalled();

		await ask(reader());

		expect(getInAppMedia).toHaveBeenCalledTimes(1);
	});

	it("downloads a video whole when the media module fails to start", async () => {
		const { ask } = await desktop();
		const app = Reflect.get(getUrl, "_app");
		Reflect.set(getUrl, "_app", { ...app, getInAppMedia: async () => undefined });
		withVideoOn(new DiskFileProvider(new Path("/data/workspace")));

		expect(await ask(reader())).toEqual({ kind: "download" });
	});

	it("reads a video file on its own disk by ranges through the app's media module, not whole", async () => {
		const { ask, file } = await desktop();
		withVideoOn(new DiskFileProvider(new Path("/data/workspace")));

		expect(await ask(reader())).toEqual({ kind: "file", url: "gx-media://localhost/f/id" });
		const [{ path, mime, size }] = file.mock.calls[0];
		expect({ path, mime }).toEqual({ path: "/data/workspace/docs/clip.mp4", mime: "video/mp4" });
		expect(await size()).toBe(VIDEO.length * 1000);
	});

	it("reads a video file of a git tree whole, once the reader plays it", async () => {
		const { ask, file } = await desktop();
		withVideoOn({});

		expect(await ask(reader())).toEqual({ kind: "download" });
		expect(file).not.toHaveBeenCalled();
	});

	it("streams by the app's own media module, from the LFS its git reads, with the same credentials", async () => {
		const { ask, stream } = await desktop();

		expect(await ask(reader())).toEqual(ticketSource("gx-media://localhost/v/t", 1, false));
		expect(stream).toHaveBeenCalledWith(
			{
				batchUrl: BATCH_URL,
				headers: {
					Authorization: `Basic ${btoa("oauth2:user-token")}`,
					"x-private-token": "user-token",
					"x-git-username": "autopull",
				},
			},
			{ oid: OID, size: VIDEO.length, mime: "video/mp4" },
			expect.any(Function),
		);
	});

	it("hands the module git's own copy of the object for a host without Range", async () => {
		const { ask, stream, lfsObjectFile } = await desktop();
		await ask(reader());

		const localFile = stream.mock.calls[0][2];
		expect(await localFile()).toEqual({ oid: OID, size: VIDEO.length, path: "/objects/clip" });
		expect(lfsObjectFile).toHaveBeenCalledWith(
			expect.objectContaining({ token: "user-token" }),
			new Path("clip.mp4"),
			undefined,
		);
	});
});

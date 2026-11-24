import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import JSZip from "jszip";
import upload from "./upload";

/** The zips the cloud got; `mock` lets the factory below reach it. */
const mockUploads: Buffer[] = [];

jest.mock("@ext/static/logic/VersionedCloudApi", () => ({
	// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
	__esModule: true,
	default: class {
		getServerState = async () => ({ reachable: true });
		getTemplateHtml = async () => ({
			htmlTemplate:
				'<html lang="<!--html-lang-->"><head><!--base-tag--><title><!--title-content--></title><!--data.js--><script><!--app-config--></script><script><!--app-data--></script><!--app-styles--></head><body><div id="root"><!--app-body--></div></body></html>',
			baseUrl: "https://cloud.test",
		});
		uploadStatic = async (_catalogName: string, buffer: Buffer) => {
			mockUploads.push(buffer);
		};
		uploadCatalogLink = async () => undefined;
	},
}));

// Pages render with the editor's router, which a test has not got; the files the cloud gets are the subject.
jest.mock("../../../../apps/cli/src/logic/StaticRenderer", () => ({
	// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
	__esModule: true,
	STATIC_WORKSPACE_PATH: "/",
	default: class {
		render = async () => [];
	},
}));

describe("Publishing a catalog with a video to the cloud", () => {
	const root = mkdtempSync(join(tmpdir(), "gx-cloud-upload-"));
	let app: Application;

	beforeAll(async () => {
		const catalogs = {
			docs: {
				".doc-root.yaml": "title: Docs\n",
				"guide.md":
					'---\ntitle: Guide\n---\n\n<video path="./clip.mp4" title="Clip" />\n\n<video path="./gone.mp4" />\n\n![Picture](./img.png)\n\n[Recording](./recording.mp4)\n',
				"img.png": "picture",
				"clip.mp4": "video",
				"recording.mp4": "attachment",
			},
			shared: {
				".doc-root.yaml": "title: Shared\n",
				"attached.md": "---\ntitle: Attached\n---\n\n[Demo](./demo.mp4)\n",
				"shown.md": '---\ntitle: Shown\n---\n\n<video path="./demo.mp4" />\n',
				"demo.mp4": "video",
			},
		};
		for (const [catalog, files] of Object.entries(catalogs)) {
			mkdirSync(join(root, catalog));
			for (const [name, content] of Object.entries(files)) writeFileSync(join(root, catalog, name), content);
		}

		delete global.app;
		delete global.commands;
		delete global.config;
		process.env.ROOT_PATH = root;
		app = await getApp();
		app.conf.services.cloud.url = "https://cloud.test";
		Reflect.set(upload, "_app", app);
		Reflect.set(upload, "_commands", { workspace: { assets: { getCustomStyle: { do: async () => undefined } } } });
	});

	afterAll(() => {
		delete global.app;
		delete global.commands;
		delete global.config;
		rmSync(root, { recursive: true, force: true });
	});

	it("leaves the video block's file out of the site and tells the author, and keeps a video attached by a link", async () => {
		const ctx = await app.contextFactory.fromWeb({ language: "" });
		const result = await upload.do({ ctx, catalogName: "docs" });

		expect(result).toEqual({ videosOmitted: true });
		expect(mockUploads).toHaveLength(1);
		const files = Object.keys((await JSZip.loadAsync(mockUploads[0])).files);
		expect(files).toContain("docs/img.png");
		expect(files.filter((file) => file.endsWith(".mp4"))).toEqual(["docs/recording.mp4"]);
	});

	it("keeps a file one article attaches by a link and another shows as a video, once", async () => {
		const ctx = await app.contextFactory.fromWeb({ language: "" });
		const result = await upload.do({ ctx, catalogName: "shared" });

		expect(result).toEqual({ videosOmitted: false });
		const files = Object.keys((await JSZip.loadAsync(mockUploads.at(-1))).files);
		expect(files.filter((file) => file.endsWith(".mp4"))).toEqual(["shared/demo.mp4"]);
	});
});

/** @jest-environment node */
import { MAX_FILE_SIZE } from "@core/Resource/assertMaxFileSize";
import setResource from "./setResource";

const id = "12345678-1234-1234-1234-123456789abc";
test("writes images larger than the former embedded-resource limit", async () => {
	const addResource = jest.fn().mockResolvedValue("picture.png");
	Reflect.set(setResource, "_app", {
		wm: {
			getWorkspaceConfig: () => ({ config: { inner: () => ({}) } }),
			getWorkspaceAssets: () => ({ widgets: { addResource } }),
		},
	});
	const data = Buffer.alloc(2 * 1024 * 1024);
	expect(await setResource.do({ workspacePath: "workspace", id, name: "picture.png", force: false, data })).toBe(
		`./${id}/picture.png`,
	);
	expect(addResource).toHaveBeenCalledWith(id, "picture.png", data);
});

test("keeps the common file-size check before writing a file", async () => {
	const getWorkspaceAssets = jest.fn();
	Reflect.set(setResource, "_app", { wm: { getWorkspaceAssets } });
	await expect(
		setResource.do({
			workspacePath: "workspace",
			id,
			name: "picture.png",
			force: false,
			data: { length: MAX_FILE_SIZE + 1 } as Buffer,
		}),
	).rejects.toThrow();
	expect(getWorkspaceAssets).not.toHaveBeenCalled();
});

test("answers a forced overwrite of the widget's own file with the src the document refers to it by", async () => {
	const setResourceFile = jest.fn().mockResolvedValue(undefined);
	const addResource = jest.fn();
	Reflect.set(setResource, "_app", {
		wm: {
			getWorkspaceConfig: () => ({
				config: { inner: () => ({ enterpriseCloud: { url: "https://cloud.example" } }) },
			}),
			getWorkspaceAssets: () => ({ widgets: { setResource: setResourceFile, addResource } }),
		},
	});
	const data = Buffer.from([1]);
	const src = `./${id}/picture.png`;
	expect(await setResource.do({ workspacePath: "workspace", id, name: src, force: true, data })).toBe(src);
	expect(setResourceFile).toHaveBeenCalledWith(id, "picture.png", data);
	expect(addResource).not.toHaveBeenCalled();
});

test.each([
	{ workspacePath: "workspace", force: false },
	{ workspacePath: "", force: true },
])("rejects classic GES resource writes before opening workspace assets (%j)", async ({ workspacePath, force }) => {
	const getWorkspaceAssets = jest.fn();
	const getWorkspaceConfig = jest.fn(() => ({
		config: { inner: () => ({ enterprise: { gesUrl: "https://ges.example" } }) },
	}));
	Reflect.set(setResource, "_app", {
		wm: { getWorkspaceConfig, getWorkspaceAssets, maybeCurrent: () => ({ path: () => "workspace" }) },
	});
	await expect(
		setResource.do({ workspacePath, id, name: `./${id}/picture.png`, force, data: Buffer.from([1]) }),
	).rejects.toThrow("widget-resources-disabled");
	expect(getWorkspaceConfig).toHaveBeenCalledWith("workspace");
	expect(getWorkspaceAssets).not.toHaveBeenCalled();
});

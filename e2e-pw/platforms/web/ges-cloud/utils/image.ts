import { createHash } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { readRepository } from "./gitlab";

const LFS_POINTER = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:(?<oid>[0-9a-f]{64})\nsize \d+\n$/;

export const articleImages = (page: Page) => page.getByTestId("image");

export const expectImageDisplayed = async (page: Page) => {
	// A saved image without a description has an empty `alt`, which makes it presentational.
	const picture = articleImages(page).getByRole("presentation");
	await expect(picture).toBeVisible();
	await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
};

/**
 * Checks that a file of the project went out to LFS: a mask for its extension, its pointer in git and, in the LFS
 * storage, the bytes the pointer names. Returns those bytes.
 */
export const expectInLfs = async (projectPath: string, path: string): Promise<Buffer> => {
	const { readFile, readLfsObject } = await readRepository(projectPath);
	const extension = path.slice(path.lastIndexOf(".") + 1);

	expect(await readFile(".gitattributes")).toContain(`*.${extension} filter=lfs`);
	const pointer = await readFile(path);
	expect(pointer).toMatch(LFS_POINTER);
	const stored = await readLfsObject(path);
	expect(createHash("sha256").update(stored).digest("hex")).toBe(LFS_POINTER.exec(pointer).groups.oid);
	return stored;
};

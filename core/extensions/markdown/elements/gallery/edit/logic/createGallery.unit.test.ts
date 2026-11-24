import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { saveGalleryImages } from "@ext/markdown/elements/gallery/edit/logic/createGallery";
import saveImageFile from "@ext/markdown/elements/image/edit/logic/saveImageFile";

jest.mock("@ext/markdown/elements/image/edit/logic/saveImageFile", () => jest.fn());

const taken = new Set<string>();
let inFlight = 0;
let maxInFlight = 0;

(saveImageFile as jest.Mock).mockImplementation(async () => {
	inFlight++;
	maxInFlight = Math.max(maxInFlight, inFlight);
	let name = "./article.png";
	for (let index = 1; taken.has(name); index++) name = `./article-${index}.png`;
	await new Promise((resolve) => setTimeout(resolve, 5));
	taken.add(name);
	inFlight--;
	return { src: name };
});

const file = (name: string) => new File(["x"], name, { type: "image/png" });

describe("saveGalleryImages", () => {
	test("saves files one by one so each gets its own resource name", async () => {
		const content = await saveGalleryImages(
			[file("a.png"), file("b.png"), file("c.png")],
			"article",
			{} as ResourceServiceType,
		);

		expect(maxInFlight).toBe(1);
		expect(content.map((node) => node.attrs.src)).toEqual(["./article.png", "./article-1.png", "./article-2.png"]);
	});
});

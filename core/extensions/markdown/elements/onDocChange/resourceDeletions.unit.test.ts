import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { Schema } from "@tiptap/pm/model";
import { deleteNodeFiles, deletionsSettled, restoreAfterDeletions } from "./resourceDeletions";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*" },
		text: {},
		image: { group: "block", attrs: { src: {} } },
	},
});

describe("Deleted files", () => {
	test("one node standing in several places deletes its file once", async () => {
		const image = schema.nodes.image.create({ src: "./img.png" });
		const deleteResource = jest.fn(async () => undefined);
		const resourceService = { deleteResource } as unknown as ResourceServiceType;

		deleteNodeFiles([image, image, image], resourceService);
		await deletionsSettled();

		expect(deleteResource).toHaveBeenCalledTimes(1);
	});

	test("a redo deletes a file only once the undo before it brought the file back", async () => {
		const image = schema.nodes.image.create({ src: "./img.png" });
		const order: string[] = [];
		let bringBack: () => void;
		const restored = new Promise<void>((resolve) => (bringBack = resolve));
		const deleteResource = jest.fn(async () => void order.push("delete"));
		const resourceService = { deleteResource } as unknown as ResourceServiceType;

		void restoreAfterDeletions(() => restored.then(() => void order.push("restore")));
		await Promise.resolve();
		deleteNodeFiles([image], resourceService);
		bringBack();
		await deletionsSettled();

		expect(order).toEqual(["restore", "delete"]);
	});
});

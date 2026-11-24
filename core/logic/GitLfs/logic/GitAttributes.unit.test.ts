import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitAttributes from "./GitAttributes";

describe("GitAttributes", () => {
	let mockFp: jest.Mocked<FileProvider>;
	let rootPath: Path;

	beforeEach(() => {
		mockFp = {
			exists: jest.fn(),
			read: jest.fn(),
			write: jest.fn(),
		} as unknown as jest.Mocked<FileProvider>;

		rootPath = new Path("/test/repo");
	});

	describe("parse", () => {
		it("should return empty attributes if file does not exist", async () => {
			mockFp.exists.mockResolvedValue(false);

			const result = await GitAttributes.parse(mockFp, rootPath);

			expect(result.serialize()).toBe("");
		});

		it("should read .gitattributes from the given root dir, not the repo root", async () => {
			// catalog whose .doc-root.yaml lives in a subdirectory of the git repo
			const docRootDir = new Path("/test/repo/docs");
			mockFp.exists.mockResolvedValue(false);

			await GitAttributes.parse(mockFp, docRootDir);

			expect(mockFp.exists).toHaveBeenCalledWith(new Path("/test/repo/docs/.gitattributes"));
		});

		it("should save .gitattributes next to the given root dir", async () => {
			const docRootDir = new Path("/test/repo/docs");
			mockFp.exists.mockResolvedValue(false);

			const result = await GitAttributes.parse(mockFp, docRootDir);
			result.setAttr("*.png", "filter=lfs");
			await result.save();

			expect(mockFp.write).toHaveBeenCalledWith(new Path("/test/repo/docs/.gitattributes"), expect.any(String));
		});

		it("should parse existing file with attributes", async () => {
			const gitAttributesContent =
				"*.pdf filter=lfs diff=lfs merge=lfs -text\n*.jpg filter=lfs\n#*.png filter=lfs\n";
			mockFp.exists.mockResolvedValue(true);
			mockFp.read.mockResolvedValue(gitAttributesContent);

			const result = await GitAttributes.parse(mockFp, rootPath);

			expect(result.serialize()).toBe(
				"*.pdf filter=lfs diff=lfs merge=lfs -text\n*.jpg filter=lfs\n# *.png filter=lfs\n",
			);
			expect(result.findPatternsByAttr("filter=lfs")).toEqual(["*.pdf", "*.jpg"]);
		});
	});

	describe("setAttr", () => {
		it("should add a new pattern with attribute", () => {
			const attrs = new GitAttributes(new Map(), mockFp, new Path("/test/.gitattributes"));

			attrs.setAttr("*.pdf", "filter=lfs");

			expect(attrs.serialize()).toBe("*.pdf filter=lfs\n");
		});

		it("should add attribute to existing pattern", () => {
			const attrs = new GitAttributes(
				new Map([["*.pdf", { attributes: ["filter=lfs"], disabled: false }]]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			attrs.setAttr("*.pdf", "diff=lfs");

			expect(attrs.serialize()).toBe("*.pdf filter=lfs diff=lfs\n");
		});

		it("should not duplicate existing attribute", () => {
			const attrs = new GitAttributes(
				new Map([["*.pdf", { attributes: ["filter=lfs"], disabled: false }]]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			attrs.setAttr("*.pdf", "filter=lfs");

			expect(attrs.serialize()).toBe("*.pdf filter=lfs\n");
		});
	});

	describe("removeAttr", () => {
		it("should remove attribute from pattern", () => {
			const attrs = new GitAttributes(
				new Map([["*.pdf", { attributes: ["filter=lfs", "diff=lfs"], disabled: false }]]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			attrs.removeAttr("*.pdf", "filter=lfs");

			expect(attrs.serialize()).toBe("*.pdf diff=lfs\n");
		});

		it("should not fail if attribute does not exist", () => {
			const attrs = new GitAttributes(
				new Map([["*.pdf", { attributes: ["filter=lfs"], disabled: false }]]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			expect(() => attrs.removeAttr("*.pdf", "nonexistent")).not.toThrow();

			expect(attrs.serialize()).toBe("*.pdf filter=lfs\n");
		});

		it("should not fail if pattern does not exist", () => {
			const attrs = new GitAttributes(new Map(), mockFp, new Path("/test/.gitattributes"));

			expect(() => attrs.removeAttr("*.nonexistent", "filter=lfs")).not.toThrow();
		});
	});

	describe("setAttrMany", () => {
		it("should add attributes only to specified patterns", () => {
			const attrs = new GitAttributes(
				new Map([
					["*.pdf", { attributes: ["filter=lfs"], disabled: false }],
					["*.jpg", { attributes: ["diff=lfs"], disabled: false }],
					["*.png", { attributes: ["merge=lfs"], disabled: false }],
				]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			attrs.setAttrMany(["*.pdf", "*.png"], "text");

			expect(attrs.serialize()).toBe("*.pdf filter=lfs text\n*.jpg diff=lfs\n*.png merge=lfs text\n");
		});

		it("should remove attributes from patterns not in the list", () => {
			const attrs = new GitAttributes(
				new Map([
					["*.pdf", { attributes: ["filter=lfs"], disabled: false }],
					["*.jpg", { attributes: ["filter=lfs"], disabled: false }],
				]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			attrs.setAttrMany(["*.pdf"], "filter=lfs");

			expect(attrs.findPatternsByAttr("filter=lfs")).toEqual(["*.pdf"]);
		});
	});

	describe("save", () => {
		it("should remove patterns without attributes when saving", async () => {
			const attrs = new GitAttributes(
				new Map([
					["*.pdf", { attributes: ["filter=lfs"], disabled: false }],
					["*.jpg", { attributes: [], disabled: false }],
					["*.png", { attributes: ["filter=lfs"], disabled: true }],
				]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			// Вызываем метод, который устанавливает _dirty = true
			attrs.setAttr("*.test", "test");

			await attrs.save();

			// Check that write was called
			expect(mockFp.write).toHaveBeenCalledWith(new Path("/test/.gitattributes"), expect.any(String));
			const actualContent = mockFp.write.mock.calls[0][1];
			expect(actualContent).toContain("*.pdf filter=lfs");
			expect(actualContent).toContain("# *.png filter=lfs");
			expect(actualContent).toContain("*.test test");
			// Check that *.jpg is not saved (empty attributes)
			expect(actualContent).not.toContain("*.jpg");
		});

		it("should not save if no changes", async () => {
			const attrs = new GitAttributes(
				new Map([["*.pdf", { attributes: ["filter=lfs"], disabled: false }]]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			await attrs.save();

			expect(mockFp.write).not.toHaveBeenCalled();
		});
	});

	describe("findPatternsByAttr", () => {
		it("should find patterns by attribute", () => {
			const attrs = new GitAttributes(
				new Map([
					["*.pdf", { attributes: ["filter=lfs", "diff=lfs"], disabled: false }],
					["*.jpg", { attributes: ["filter=lfs"], disabled: false }],
					["*.png", { attributes: ["merge=lfs"], disabled: true }],
				]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			const patterns = attrs.findPatternsByAttr("filter=lfs");

			expect(patterns).toEqual(["*.pdf", "*.jpg"]);
		});

		it("should not return disabled patterns", () => {
			const attrs = new GitAttributes(
				new Map([
					["*.pdf", { attributes: ["filter=lfs"], disabled: false }],
					["*.png", { attributes: ["filter=lfs"], disabled: true }],
				]),
				mockFp,
				new Path("/test/.gitattributes"),
			);

			const patterns = attrs.findPatternsByAttr("filter=lfs");

			expect(patterns).toEqual(["*.pdf"]);
		});
	});

	describe("filterFor", () => {
		const parse = async (raw: string) => {
			mockFp.exists.mockResolvedValue(true);
			mockFp.read.mockResolvedValue(raw);
			return GitAttributes.parse(mockFp, rootPath);
		};

		it("gives the filter of the last matching line", async () => {
			const attributes = await parse("*.mp4 filter=lfs diff=lfs\nmedia/*.mp4 filter=other\n");

			expect(attributes.filterFor("clip.mp4")).toBe("lfs");
			expect(attributes.filterFor("media/clip.mp4")).toBe("other");
		});

		it("reads -filter and !filter as an unset filter", async () => {
			const attributes = await parse("*.mp4 filter=lfs\nbig/*.mp4 -filter\nraw/*.mp4 !filter\n");

			expect(attributes.filterFor("big/clip.mp4")).toBe("");
			expect(attributes.filterFor("raw/clip.mp4")).toBe("");
		});

		it("is null when no line names a filter for the path", async () => {
			const attributes = await parse("*.png filter=lfs\n*.mp4 -text\n# *.mp4 filter=lfs\n");

			expect(attributes.filterFor("clip.mp4")).toBeNull();
		});
	});
});

/** @jest-environment node */
import Path from "./Path";

describe("Path правильно", () => {
	describe("выдает", () => {
		const testPaths = [
			new Path("folder/file.extention0"),
			new Path("/folder/file.extention0"),
			new Path("./folder/file.extention1"),
			new Path("../folder/file.extention2"),
			new Path(".../folder/file.extention3"),
			new Path("rootFolder/folder1/folder2"),
			new Path("docs/bi/3.Subsystems Architecture/eCompass_Export"),
			new Path("/docs/bi/3.Subsystems Architecture/eCompass_Export"),
			new Path("./docs/bi/3.Subsystems Architecture/eCompass_Export"),
			new Path("../docs/bi/3.Subsystems Architecture/eCompass_Export"),
			new Path(".../docs/bi/3.Subsystems Architecture/eCompass_Export"),
		];

		describe("имя", () => {
			const names = [
				"file",
				"file",
				"file",
				"file",
				"file",
				"folder2",
				"eCompass_Export",
				"eCompass_Export",
				"eCompass_Export",
				"eCompass_Export",
				"eCompass_Export",
				"1.name",
				"1.name",
				"1.name",
				"1.name",
				"1.name",
				"1.name",
				"1. name",
				"1 .name",
				"1 .name",
				"1 .name",
				"1 .name",
				"1 .name",
			];

			[
				...testPaths,
				...[
					new Path("1.name.md"),
					new Path("docs/bi/3.Subsystems Architecture/1.name.md"),
					new Path("/docs/bi/3.Subsystems Architecture/1.name.md"),
					new Path("./docs/bi/3.Subsystems Architecture/1.name.md"),
					new Path("../docs/bi/3.Subsystems Architecture/1.name.md"),
					new Path(".../docs/bi/3.Subsystems Architecture/1.name.md"),
					new Path("1. name.md"),
					new Path("docs/bi/3.Subsystems Architecture/1 .name.md"),
					new Path("/docs/bi/3.Subsystems Architecture/1 .name.md"),
					new Path("./docs/bi/3.Subsystems Architecture/1 .name.md"),
					new Path("../docs/bi/3.Subsystems Architecture/1 .name.md"),
					new Path(".../docs/bi/3.Subsystems Architecture/1 .name.md"),
				],
			].forEach((path, idx) => {
				test(`для ${path} => ${names[idx]}`, () => {
					expect(path.name).toEqual(names[idx]);
				});
			});
		});

		describe("родительскую директорию", () => {
			const testParentDirectoryPaths = [
				new Path("folder"),
				new Path("/folder"),
				new Path("./folder"),
				new Path("../folder"),
				new Path(".../folder"),
				new Path("rootFolder/folder1"),
				new Path("docs/bi/3.Subsystems Architecture"),
				new Path("/docs/bi/3.Subsystems Architecture"),
				new Path("./docs/bi/3.Subsystems Architecture"),
				new Path("../docs/bi/3.Subsystems Architecture"),
				new Path(".../docs/bi/3.Subsystems Architecture"),
			];

			testPaths.forEach((path, idx) => {
				test(`для ${path} => ${testParentDirectoryPaths[idx]}`, () => {
					expect(path.parentDirectoryPath).toEqual(testParentDirectoryPaths[idx]);
				});
			});
		});

		describe("путь без расширения", () => {
			const testPaths = [
				new Path("folder"),
				new Path("folder.md"),
				new Path("./folder.md"),
				new Path("./folder"),
				new Path("../folder.md"),
				new Path("../folder"),
				new Path(".../folder.md"),
				new Path(".../folder"),
				new Path("rootFolder/folder1.md"),
				new Path("rootFolder/folder1"),
			];

			const testStripExtension = [
				"folder",
				"folder",
				"./folder",
				"./folder",
				"../folder",
				"../folder",
				".../folder",
				".../folder",
				"rootFolder/folder1",
				"rootFolder/folder1",
			];

			testPaths.forEach((path, idx) => {
				test(`с ${idx} точками в начале`, () => {
					expect(path.stripExtension).toEqual(testStripExtension[idx]);
				});
			});
		});

		describe("путь без точек и расширения", () => {
			const testPaths = [
				new Path("folder.md"),
				new Path("./folder.md"),
				new Path("../folder.md"),
				new Path(".../folder.md"),
				new Path("rootFolder/folder1.md"),
			];

			const testStripExtension = ["folder", "/folder", "/folder", "/folder", "rootFolder/folder1"];

			testPaths.forEach((path, idx) => {
				test(`с ${idx} точками в начале`, () => {
					expect(path.stripDotsAndExtension).toEqual(testStripExtension[idx]);
				});
			});
		});

		describe("расширение", () => {
			const extensions = [
				"extention0",
				"extention0",
				"extention1",
				"extention2",
				"extention3",
				null,
				null,
				null,
				null,
				null,
				null,
			];

			testPaths.forEach((path, idx) => {
				test(`для ${path} => ${extensions[idx]}`, () => {
					expect(path.extension).toEqual(extensions[idx]);
				});
			});
		});

		describe("расширение особых имен", () => {
			const cases: [string, string][] = [
				[".gitignore", null],
				[".env", null],
				["folder/.gitignore", null],
				["./.env", null],
				[".env.local", "local"],
				[".doc-root.yaml", "yaml"],
				["a/b/.hidden.txt", "txt"],
				["archive.tar.gz", "gz"],
				["img.PNG", "PNG"],
				["image.svg+xml", "svg+xml"],
				["readme", null],
				["readme.", null],
				[".", null],
				["..", null],
				["", null],
				["3.Subsystems Architecture/eCompass_Export", null],
			];

			cases.forEach(([value, extension]) => {
				test(`для '${value}' => ${extension}`, () => {
					expect(new Path(value).extension).toEqual(extension);
				});
			});
		});

		describe("путь без расширения у dotfile", () => {
			test("оставляет имя целиком", () => {
				expect(new Path(".gitignore").stripExtension).toBe(".gitignore");
				expect(new Path("folder/.env").stripExtension).toBe("folder/.env");
			});

			test("все еще срезает расширение после первой точки", () => {
				expect(new Path(".env.local").stripExtension).toBe(".env");
			});
		});

		describe("все расширения", () => {
			const path = [
				new Path("rootFolder/folder/file.comment.yaml"),
				new Path("/rootFolder/folder/file.comment.yaml"),
				new Path("./rootFolder/folder/file.comment.yaml"),
				new Path("../rootFolder/folder/file.comment.yaml"),
				new Path(".../rootFolder/folder/file.comment.yaml"),
			];
			const res = ["comment", "yaml"];

			path.forEach((path) => {
				test(`для ${path} => ${res}`, () => {
					expect(path.allExtensions).toEqual(res);
				});
			});
		});

		describe("путь до корневой папки", () => {
			const rootDirectoryPaths = [
				new Path("folder"),
				new Path("/folder"),
				new Path("./folder"),
				new Path("../folder"),
				new Path(".../folder"),
				new Path("rootFolder"),
				new Path("docs"),
				new Path("/docs"),
				new Path("./docs"),
				new Path("../docs"),
				new Path(".../docs"),
			];

			testPaths.forEach((path, idx) => {
				test(`для ${path} => ${rootDirectoryPaths[idx]}`, () => {
					expect(path.rootDirectory).toEqual(rootDirectoryPaths[idx]);
				});
			});
		});

		describe("путь относительно", () => {
			const testPath = new Path("rootFolder/folder1/forlder2/folder3/file");

			test(`rootFolder`, () => {
				const rootPath = new Path("rootFolder");
				expect(rootPath.getRelativePath(testPath)).toEqual(
					new Path("./../rootFolder/folder1/forlder2/folder3/file"),
				);
			});

			test(`rootFolder/folder1`, () => {
				const rootPath = new Path("rootFolder/folder1");
				expect(rootPath.getRelativePath(testPath)).toEqual(new Path("./../folder1/forlder2/folder3/file"));
			});

			test(`rootFolder/folder1/forlder2`, () => {
				const rootPath = new Path("rootFolder/folder1/forlder2");
				expect(rootPath.getRelativePath(testPath)).toEqual(new Path("./../forlder2/folder3/file"));
			});

			test(`rootFolder/folder1/file.ext`, () => {
				const rootPath = new Path("rootFolder/folder1/file.ext");
				expect(rootPath.getRelativePath(testPath)).toEqual(new Path("./forlder2/folder3/file"));
			});
		});
	});

	describe("соединяет", () => {
		describe("joins without a Windows process environment", () => {
			const simulateWindowsWebview = () => {
				Reflect.set(window, "process", { env: { OS: "windows" } });
			};

			beforeEach(() => {
				jest.replaceProperty(process, "env", { ...process.env, OS: undefined });
			});

			afterEach(() => {
				Reflect.deleteProperty(window, "process");
				jest.restoreAllMocks();
			});

			test.each(["//server/share/Documents/Gramax/default", "\\\\server\\share\\Documents\\Gramax\\default"])(
				"keeps the network root when choosing a sibling of %s",
				(defaultPath) => {
					simulateWindowsWebview();
					const workspacePath = new Path(defaultPath).parentDirectoryPath.join(new Path("workspace"));
					expect(workspacePath.value).toBe("//server/share/Documents/Gramax/workspace");
				},
			);

			test("keeps the share when resolving parent segments", () => {
				simulateWindowsWebview();
				expect(Path.join("//server/share/folder", "../../article.md")).toBe("//server/share/article.md");
			});

			test("keeps a joined path rooted at the local slash in the Windows webview", () => {
				simulateWindowsWebview();
				expect(Path.join("/", "catalog/article.md")).toBe("/catalog/article.md");
			});

			test("normalizes a double slash as a POSIX root outside the Windows webview", () => {
				expect(Path.join("//mnt/share/folder", "../../article.md")).toBe("/mnt/article.md");
			});

			test.each(["//server/../folder", "//../folder"])(
				"does not treat dot segments in %s as a network root",
				(base) => {
					simulateWindowsWebview();
					expect(Path.join(base, "article.md")).toBe("/folder/article.md");
				},
			);
		});

		const rootPaths = [
			new Path("rootFolder"),
			new Path("/rootFolder"),
			new Path("./rootFolder"),
			new Path("../rootFolder"),
			new Path("rootFolder/folder1/folder2"),
			new Path("rootFolder/folder.1/folder2"),
			new Path("rootFolder/folder 1/folder2"),
			new Path("rootFolder/1.folder 1/folder2"),
			new Path("/rootFolder/folder1/folder2"),
			new Path("./rootFolder/folder1/folder2"),
			new Path("../rootFolder/folder1/folder2"),
		];

		describe("обычный путь", () => {
			const joinPath = new Path("folder/file.ext");

			const resultPaths = [
				new Path("rootFolder/folder/file.ext"),
				new Path("/rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("../rootFolder/folder/file.ext"),
				new Path("rootFolder/folder1/folder2/folder/file.ext"),
				new Path("rootFolder/folder.1/folder2/folder/file.ext"),
				new Path("rootFolder/folder 1/folder2/folder/file.ext"),
				new Path("rootFolder/1.folder 1/folder2/folder/file.ext"),
				new Path("/rootFolder/folder1/folder2/folder/file.ext"),
				new Path("rootFolder/folder1/folder2/folder/file.ext"),
				new Path("../rootFolder/folder1/folder2/folder/file.ext"),
			];

			rootPaths.forEach((p, idx) => {
				describe(`'${p.value}' и ${joinPath} => ${resultPaths[idx]}`, () => {
					test(`обычный 'join'`, () => {
						expect(p.join(joinPath)).toEqual(resultPaths[idx]);
					});
					test(`статический 'join'`, () => {
						expect(Path.join(p.value, joinPath.value)).toEqual(resultPaths[idx].value);
					});
				});
			});
		});

		describe("путь с точкой", () => {
			const joinPath = new Path("./folder/file.ext");

			const resultPaths = [
				new Path("rootFolder/folder/file.ext"),
				new Path("/rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("../rootFolder/folder/file.ext"),
				new Path("rootFolder/folder1/folder2/folder/file.ext"),
				new Path("rootFolder/folder.1/folder2/folder/file.ext"),
				new Path("rootFolder/folder 1/folder2/folder/file.ext"),
				new Path("rootFolder/1.folder 1/folder2/folder/file.ext"),
				new Path("/rootFolder/folder1/folder2/folder/file.ext"),
				new Path("rootFolder/folder1/folder2/folder/file.ext"),
				new Path("../rootFolder/folder1/folder2/folder/file.ext"),
			];

			rootPaths.forEach((p, idx) => {
				describe(`'${p.value}' и ${joinPath} => ${resultPaths[idx]}`, () => {
					test(`обычный 'join'`, () => {
						expect(p.join(joinPath)).toEqual(resultPaths[idx]);
					});
					test(`статический 'join'`, () => {
						expect(Path.join(p.value, joinPath.value)).toEqual(resultPaths[idx].value);
					});
				});
			});
		});

		describe("путь с двоеточием", () => {
			const joinPath = new Path("../folder/file.ext");

			const resultPaths = [
				new Path("folder/file.ext"),
				new Path("/folder/file.ext"),
				new Path("folder/file.ext"),
				new Path("../folder/file.ext"),
				new Path("rootFolder/folder1/folder/file.ext"),
				new Path("rootFolder/folder.1/folder/file.ext"),
				new Path("rootFolder/folder 1/folder/file.ext"),
				new Path("rootFolder/1.folder 1/folder/file.ext"),
				new Path("/rootFolder/folder1/folder/file.ext"),
				new Path("rootFolder/folder1/folder/file.ext"),
				new Path("../rootFolder/folder1/folder/file.ext"),
			];

			rootPaths.forEach((p, idx) => {
				describe(`'${p.value}' и ${joinPath} => ${resultPaths[idx]}`, () => {
					test(`обычный 'join'`, () => {
						expect(p.join(joinPath)).toEqual(resultPaths[idx]);
					});
					test(`статический 'join'`, () => {
						expect(Path.join(p.value, joinPath.value)).toEqual(resultPaths[idx].value);
					});
				});
			});
		});

		describe("путь с троеточием", () => {
			const joinPath = new Path(".../folder/file.ext");

			const resultPaths = [
				new Path("rootFolder/folder/file.ext"),
				new Path("/rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("../rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("/rootFolder/folder/file.ext"),
				new Path("rootFolder/folder/file.ext"),
				new Path("../rootFolder/folder/file.ext"),
			];

			rootPaths.forEach((p, idx) => {
				describe(`'${p.value}' и ${joinPath} => ${resultPaths[idx]}`, () => {
					test(`обычный 'join'`, () => {
						expect(p.join(joinPath)).toEqual(resultPaths[idx]);
					});
					test(`статический 'join'`, () => {
						expect(Path.join(p.value, joinPath.value)).toEqual(resultPaths[idx].value);
					});
				});
			});
		});

		const rootPath = new Path("/docs/bi/3.Subsystems Architecture/eCompass_Export");
		const joinPath = new Path(".../bi/6.DWH/eCompass_Export/Products/_index.md");

		const resultPath = new Path("/docs/bi/6.DWH/eCompass_Export/Products/_index.md");

		describe("/docs/bi/3.Subsystems Architecture/eCompass_Export and .../bi/6.DWH/eCompass_Export/Products/_index.md => docs/bi/6.DWH/eCompass_Export/Products/_index.md", () => {
			test("обычный 'join'", () => {
				expect(rootPath.join(joinPath)).toEqual(resultPath);
			});
			test("статический 'join'", () => {
				expect(Path.join(rootPath.value, joinPath.value)).toEqual(resultPath.value);
			});
		});
	});

	describe("сравнивает", () => {
		describe("пути в текущей директории", () => {
			const path = new Path("rootFolder/folder/file.ext");

			test(`с точкой в начале`, () => {
				const p = new Path("./rootFolder/folder/file.ext");
				expect(p.compare(path)).toEqual(true);
			});

			test(`с слешем в начале`, () => {
				const p = new Path("/rootFolder/folder/file.ext");
				expect(p.compare(path)).toEqual(true);
			});

			test(`без ничего в начале`, () => {
				const p = new Path("rootFolder/folder/file.ext");
				expect(p.compare(path)).toEqual(true);
			});
		});

		test("пути до родительской директории", () => {
			const path = new Path("../rootFolder/folder/file.ext");
			const comparePaths = new Path("../rootFolder/folder/file.ext");
			expect(comparePaths.compare(path)).toEqual(true);
		});

		test("пути до корневой директории", () => {
			const path = new Path(".../rootFolder/folder/file.ext");
			const comparePaths = new Path(".../rootFolder/folder/file.ext");
			expect(comparePaths.compare(path)).toEqual(true);
		});

		test.each([
			["к другому файлу", "rootFolder/folder/other.ext"],
			["в другом регистре", "RootFolder/folder/file.ext"],
			["без расширения", "rootFolder/folder/file"],
			["к родительской папке", "rootFolder/folder"],
			["из родительской директории", "../rootFolder/folder/file.ext"],
		])("отличает от пути %s", (_, other) => {
			expect(new Path("rootFolder/folder/file.ext").compare(new Path(other))).toEqual(false);
		});
	});
	describe("отрезает путь", () => {
		test("без лишних символов", () => {
			expect(new Path("rootFolder").subDirectory(new Path("rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
		});
		test("со слешами", () => {
			expect(new Path("rootFolder").subDirectory(new Path("/rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
			expect(new Path("/rootFolder").subDirectory(new Path("rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
			expect(new Path("/rootFolder").subDirectory(new Path("/rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
		});
		test("с точкой и слешем", () => {
			expect(new Path("rootFolder").subDirectory(new Path("./rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
			expect(new Path("./rootFolder").subDirectory(new Path("rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
			expect(new Path("./rootFolder").subDirectory(new Path("./rootFolder/folder/file.ext"))).toEqual(
				new Path("folder/file.ext"),
			);
		});
		test("возвращает null для соседней директории с общим префиксом имени", () => {
			// "rootFolder" is a sibling of "root", not a child — a shared name prefix
			// must not be treated as containment.
			expect(new Path("root").subDirectory(new Path("rootFolder/file.ext"))).toBeNull();
			expect(new Path("ws/cat").subDirectory(new Path("ws/cat-evil/secret.md"))).toBeNull();
		});
		test("возвращает пустой путь для совпадающих путей", () => {
			expect(new Path("root").subDirectory(new Path("root"))).toEqual(new Path(""));
		});
		test("возвращает весь путь, когда базовый путь пустой", () => {
			expect(new Path("").subDirectory(new Path("a/b"))).toEqual(new Path("a/b"));
		});
	});

	describe("получает новое имя", () => {
		describe("с родительской директорией", () => {
			describe("без слеша", () => {
				test("без расширения", () => {
					expect(new Path("rootFolder/folder/file").getNewName("newFile").value).toBe(
						"rootFolder/folder/newFile",
					);
				});
				test("с расширением", () => {
					expect(new Path("rootFolder/folder/file.ext").getNewName("newFile").value).toBe(
						"rootFolder/folder/newFile.ext",
					);
				});
			});
			describe("с слешем", () => {
				test("без расширения", () => {
					expect(new Path("/rootFolder/folder/file").getNewName("newFile").value).toBe(
						"/rootFolder/folder/newFile",
					);
				});
				test("с расширением", () => {
					expect(new Path("/rootFolder/folder/file.ext").getNewName("newFile").value).toBe(
						"/rootFolder/folder/newFile.ext",
					);
				});
			});
		});
		describe("без родительской директории", () => {
			describe("без слеша", () => {
				test("без расширения", () => {
					expect(new Path("file").getNewName("newFile").value).toBe("newFile");
				});
				test("с расширением", () => {
					expect(new Path("file.ext").getNewName("newFile").value).toBe("newFile.ext");
				});
			});
			describe("с слешем", () => {
				test("без расширения", () => {
					expect(new Path("/file").getNewName("newFile").value).toBe("/newFile");
				});
				test("с расширением", () => {
					expect(new Path("/file.ext").getNewName("newFile").value).toBe("/newFile.ext");
				});
			});
		});
	});
});

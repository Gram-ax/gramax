import { pickCanvasPackages, pickMsgpackrPackages, pickSharpPackages } from "./copyRuntimeFiles";

describe("pickSharpPackages", () => {
	const scope = [
		"colour",
		"sharp-linux-x64",
		"sharp-linux-arm64",
		"sharp-linuxmusl-x64",
		"sharp-libvips-linux-x64",
		"sharp-libvips-linuxmusl-x64",
		"sharp-darwin-arm64",
		"sharp-libvips-darwin-arm64",
	];

	test("keeps the glibc package and its libvips for the platform", () => {
		expect(pickSharpPackages(scope, "linux", "x64")).toEqual(["sharp-linux-x64", "sharp-libvips-linux-x64"]);
	});

	test("takes the macOS pair on a developer machine", () => {
		expect(pickSharpPackages(scope, "darwin", "arm64")).toEqual([
			"sharp-darwin-arm64",
			"sharp-libvips-darwin-arm64",
		]);
	});

	test("finds nothing for a platform sharp does not ship", () => {
		expect(pickSharpPackages(scope, "freebsd", "x64")).toEqual([]);
	});
});

describe("pickCanvasPackages", () => {
	const scope = [
		"canvas",
		"canvas-linux-x64-gnu",
		"canvas-linux-x64-musl",
		"canvas-linux-arm64-gnu",
		"canvas-darwin-arm64",
	];

	test("keeps the loader and the glibc binary of the platform", () => {
		expect(pickCanvasPackages(scope, "linux", "x64")).toEqual(["canvas", "canvas-linux-x64-gnu"]);
	});

	test("takes the macOS binary on a developer machine", () => {
		expect(pickCanvasPackages(scope, "darwin", "arm64")).toEqual(["canvas", "canvas-darwin-arm64"]);
	});
});

describe("pickMsgpackrPackages", () => {
	const scope = ["msgpackr-extract-linux-x64", "msgpackr-extract-linux-arm64", "msgpackr-extract-darwin-arm64"];

	test("keeps the binary of the platform", () => {
		expect(pickMsgpackrPackages(scope, "linux", "x64")).toEqual(["msgpackr-extract-linux-x64"]);
		expect(pickMsgpackrPackages(scope, "darwin", "arm64")).toEqual(["msgpackr-extract-darwin-arm64"]);
	});

	test("finds nothing for a platform it does not ship", () => {
		expect(pickMsgpackrPackages(scope, "win32", "x64")).toEqual([]);
	});
});

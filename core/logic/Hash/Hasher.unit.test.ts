import { XxHash } from "./Hasher";

describe("XxHash", () => {
	beforeAll(async () => await XxHash.init());

	test("пропускает пустые значения", () => {
		const hasher = XxHash.hasher();
		hasher.hash("a");
		hasher.hash(undefined);
		hasher.hash(null);
		hasher.hash("");

		expect(hasher.finalize()).toBe(XxHash.single("a"));
	});

	test("хеширует значения объекта и массива по порядку, заходя во вложенные", () => {
		expect(XxHash.single({ a: "x", b: { c: ["y", "z"] } })).toBe(XxHash.single("xyz"));
	});

	test("хеширует число, bigint и boolean как их строку", () => {
		expect(XxHash.single(42)).toBe(XxHash.single("42"));
		expect(XxHash.single(BigInt(10))).toBe(XxHash.single("10"));
		expect(XxHash.single(true)).toBe(XxHash.single("true"));
	});

	test("хеширует байты как есть, а не как объект", () => {
		expect(XxHash.single(Uint8Array.from([104, 105]))).toBe(XxHash.single("hi"));
	});
});

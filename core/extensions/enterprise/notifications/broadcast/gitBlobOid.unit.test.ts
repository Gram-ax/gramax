/** @jest-environment node */
import { gitBlobOid } from "@ext/enterprise/notifications/broadcast/gitBlobOid";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

describe("gitBlobOid", () => {
	test("matches git hash-object", async () => {
		await expect(gitBlobOid(bytes("hello\n"))).resolves.toBe("ce013625030ba8dba906f756967f9e9ca394464a");
		await expect(gitBlobOid(bytes("Тарифы\n"))).resolves.toBe("945a1ee70d9b97fcfb4d2a38340b97f19329b45e");
	});

	test("an empty file has the empty blob OID", async () => {
		await expect(gitBlobOid(new ArrayBuffer(0))).resolves.toBe("e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
	});
});

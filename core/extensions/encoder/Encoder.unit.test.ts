import { Buffer } from "buffer";
import crypto from "crypto";
import { Encoder, type TicketEncoding } from "./Encoder";

const encodings: TicketEncoding[] = ["base64", "hex"];

const parts = (ticket: string) => ticket.split(":");
const reencode = (part: string, encoding: TicketEncoding, edit: (bytes: Buffer) => Buffer): string =>
	edit(Buffer.from(part, encoding)).toString(encoding);
const flipFirstByte = (part: string, encoding: TicketEncoding) =>
	reencode(part, encoding, (bytes) => {
		bytes[0] ^= 0x01;
		return bytes;
	});

describe("Encoder", () => {
	const datas = ["data1", "data2", "data3"];
	const accessToken = "testToken";
	const wrongAccessToken = "wrongTestToken";
	const encoder = new Encoder();

	afterEach(() => jest.restoreAllMocks());

	test("encodes in a browser when crypto-browserify randomBytes is unavailable", () => {
		jest.spyOn(crypto, "randomBytes").mockImplementation(() => {
			throw new Error("crypto-browserify cannot see Web Crypto");
		});

		const ticket = encoder.encode(datas, accessToken);

		expect(encoder.decode(accessToken, ticket)).toEqual(datas);
	});

	describe.each(encodings)("%s ticket", (encoding) => {
		test("decodes back to the encoded data", () => {
			const ticket = encoder.encode(datas, accessToken, encoding);

			expect(encoder.decode(accessToken, ticket, encoding)).toEqual(datas);
		});

		test("carries a fresh 12-byte iv and a 16-byte tag", () => {
			const [iv, , tag] = parts(encoder.encode(datas, accessToken, encoding));

			expect(Buffer.from(iv, encoding)).toHaveLength(12);
			expect(Buffer.from(tag, encoding)).toHaveLength(16);
			expect(parts(encoder.encode(datas, accessToken, encoding))[0]).not.toEqual(iv);
		});

		test("decodes to null with a wrong key", () => {
			const ticket = encoder.encode(datas, accessToken, encoding);

			expect(encoder.decode(wrongAccessToken, ticket, encoding)).toBe(null);
		});

		test("decodes to null when malformed", () => {
			expect(encoder.decode(accessToken, "wrongTestTicket", encoding)).toBe(null);
			expect(encoder.decode(accessToken, "", encoding)).toBe(null);
			expect(encoder.decode(accessToken, null, encoding)).toBe(null);
			expect(
				encoder.decode(
					accessToken,
					`${parts(encoder.encode(datas, accessToken, encoding)).join(":")}:x`,
					encoding,
				),
			).toBe(null);
		});

		test("decodes to null when the iv, the ciphertext or the tag is tampered", () => {
			const [iv, encrypted, tag] = parts(encoder.encode(datas, accessToken, encoding));
			const tampered = [
				[flipFirstByte(iv, encoding), encrypted, tag],
				[iv, flipFirstByte(encrypted, encoding), tag],
				[iv, encrypted, flipFirstByte(tag, encoding)],
			];

			for (const ticket of tampered) expect(encoder.decode(accessToken, ticket.join(":"), encoding)).toBe(null);
		});

		// Node accepts aes-256-gcm tags of 4, 8 and 12 bytes unless authTagLength is pinned, which
		// would let a forger brute-force 2^32 instead of 2^128.
		test("decodes to null when the tag is truncated to a forgeable length", () => {
			const [iv, encrypted, tag] = parts(encoder.encode(datas, accessToken, encoding));

			for (const length of [4, 8, 12, 15]) {
				const short = reencode(tag, encoding, (bytes) => bytes.subarray(0, length));
				expect(encoder.decode(accessToken, [iv, encrypted, short].join(":"), encoding)).toBe(null);
			}
		});

		test("decodes to null when the iv is not 12 bytes", () => {
			const [, encrypted, tag] = parts(encoder.encode(datas, accessToken, encoding));

			for (const length of [8, 16]) {
				const iv = Buffer.alloc(length, 1).toString(encoding);
				expect(encoder.decode(accessToken, [iv, encrypted, tag].join(":"), encoding)).toBe(null);
			}
		});
	});

	// Buffer.from is lenient, so without a canonical check one ticket has unboundedly many spellings.
	describe("base64 ticket spelling", () => {
		test("decodes to null when a part is not written canonically", () => {
			const [iv, encrypted, tag] = parts(encoder.encode(datas, accessToken, "base64"));

			for (const ticket of [
				[iv, `${encrypted}\n`, tag],
				[iv, encrypted.replace(/=+$/, ""), tag],
				[` ${iv}`, encrypted, tag],
			]) {
				expect(encoder.decode(accessToken, ticket.join(":"), "base64")).toBe(null);
			}
		});
	});

	describe("legacy aes-256-cbc ticket", () => {
		const legacy: Record<TicketEncoding, string> = {
			base64: "cTY5OEdVN1VIRVNwZmdKRg==:9EhdI4SCdojIPiqA0b1xi128xf0g8co5Ju/P6La9toM=",
			hex: "416c6850794a57447952564163706a6f:56e778a9265d25a7550091b62f42748afc2d0953dbadf7051c32027d7b09b619",
		};

		test.each(encodings)("%s: decode reads it", (encoding) => {
			expect(encoder.decode(accessToken, legacy[encoding], encoding)).toEqual(datas);
		});

		test.each(encodings)("%s: decode rejects it when legacy tickets are disabled", (encoding) => {
			expect(encoder.decode(accessToken, legacy[encoding], encoding, false)).toBe(null);
		});

		// The downgrade an attacker would actually try: strip the tag off a gcm ticket so it has the
		// two parts the CBC decoder expects. The 12-byte nonce must not be read as a 16-byte cbc iv.
		test.each(encodings)("%s: decode rejects a gcm ticket with its tag stripped", (encoding) => {
			const [iv, encrypted] = parts(encoder.encode(datas, accessToken, encoding));

			expect(encoder.decode(accessToken, [iv, encrypted].join(":"), encoding)).toBe(null);
		});

		// Unauthenticated cbc catches a wrong key only by its padding, so about one call in 256
		// returns bytes instead of null. What it must never do is return the real data.
		test.each(encodings)("%s: decode never returns the data for a wrong key", (encoding) => {
			for (let attempt = 0; attempt < 512; attempt++) {
				expect(encoder.decode(wrongAccessToken, legacy[encoding], encoding)).not.toEqual(datas);
			}
		});
	});
});

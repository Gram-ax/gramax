import { answerByteRange, attachmentHeaders } from "@core/Api/byteRange";

const answer = (header: string | undefined, size = 1000) => answerByteRange("video/mp4", header, size);

describe("answerByteRange", () => {
	it.each([
		["bytes=0-99", { start: 0, end: 99 }],
		["bytes=100-", { start: 100, end: 999 }],
		["bytes=900-5000", { start: 900, end: 999 }],
		["bytes=-100", { start: 900, end: 999 }],
		["bytes=-5000", { start: 0, end: 999 }],
	])("answers %s with 206 and the range", (header, span) => {
		expect(answer(header)).toEqual({
			status: 206,
			headers: {
				"Content-Type": "video/mp4",
				"X-Content-Type-Options": "nosniff",
				"Accept-Ranges": "bytes",
				"Content-Range": `bytes ${span.start}-${span.end}/1000`,
				"Content-Length": String(span.end - span.start + 1),
			},
			span,
		});
	});

	it("answers a request without a range with 200 and the whole body", () => {
		const { status, headers, span } = answer(undefined);
		expect([status, span]).toEqual([200, { start: 0, end: 999 }]);
		expect(headers["Content-Length"]).toBe("1000");
		expect(headers["Accept-Ranges"]).toBe("bytes");
	});

	it.each([["bytes=-"], ["items=0-1"], ["bytes=0-1,5-6"], ["bytes=5-2"], ["bytes=0-1, 5-6"]])(
		"ignores %s, which it cannot parse or does not serve, and answers with 200 and the whole body",
		(header) => {
			const { status, headers, span } = answer(header);
			expect([status, span]).toEqual([200, { start: 0, end: 999 }]);
			expect(headers["Content-Length"]).toBe("1000");
			expect(headers["Content-Range"]).toBeUndefined();
		},
	);

	it.each([["bytes=-0"], ["bytes=1000-"], ["bytes=99999999999999999999-"]])(
		"refuses %s, which no byte of the body satisfies, with 416",
		(header) => {
			const { status, headers, span } = answer(header);
			expect([status, span]).toEqual([416, null]);
			expect(headers["Content-Range"]).toBe("bytes */1000");
		},
	);

	it.each([
		[undefined, { start: 0, end: 99 }],
		["bytes=0-1,5-6", { start: 0, end: 99 }],
		["bytes=500-", { start: 500, end: 599 }],
		["bytes=950-", { start: 950, end: 999 }],
	])("with a window, answers %s with 206 and that many bytes at most", (header, span) => {
		const { status, headers } = answerByteRange("video/mp4", header, 1000, 100);
		expect(status).toBe(206);
		expect(headers["Content-Range"]).toBe(`bytes ${span.start}-${span.end}/1000`);
	});

	it("answers for an empty body: 200 without a range, 416 with one", () => {
		expect(answer(undefined, 0)).toMatchObject({ status: 200, span: null, headers: { "Content-Length": "0" } });
		expect(answer("bytes=0-", 0)).toMatchObject({ status: 416, span: null });
		expect(answer("bytes=-10", 0)).toMatchObject({ status: 416, span: null });
	});
});

describe("attachmentHeaders", () => {
	it("encodes a name per RFC 5987, the characters encodeURIComponent leaves bare too", () => {
		expect(attachmentHeaders({ mime: "video/mp4", path: "/x", attachment: "it's (1)* 50%.mp4" })).toEqual({
			"Content-Disposition": "attachment; filename*=UTF-8''it%27s%20%281%29%2A%2050%25.mp4",
		});
	});
});

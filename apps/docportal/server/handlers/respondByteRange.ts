import {
	answerByteRange,
	attachmentHeaders,
	type ByteRangeBody,
	type ByteRangeBusy,
	busyHeaders,
} from "@core/Api/byteRange";
import byteRangeBodySize from "@core/Api/byteRangeBodySize";

// A `BunFile` slice is not a stream: Bun reads from disk only the bytes it sends.
const bytesOf = (body: ByteRangeBody, start: number, end: number) => {
	if ("path" in body) return Bun.file(body.path).slice(start, end);
	if ("file" in body) return body.file.slice(start, end);
	return body.content.subarray(start, end);
};

const respondByteRange = async (req: Request, body: ByteRangeBody | ByteRangeBusy): Promise<Response> => {
	if ("retryAfterSeconds" in body) return new Response(null, { status: 503, headers: busyHeaders(body) });
	const size = await byteRangeBodySize(body);
	if (size === null) return new Response(null, { status: 404 });
	const answer = answerByteRange(body.mime, req.headers.get("Range"), size);
	const { status, span } = answer;
	const headers = { ...answer.headers, ...attachmentHeaders(body) };
	if (!span) return new Response(null, { status, headers });

	return new Response(bytesOf(body, span.start, span.end + 1), { status, headers });
};

export default respondByteRange;

import { stat } from "node:fs/promises";
import type { ByteRangeBody } from "@core/Api/byteRange";

// Apart from `byteRange.ts`, which the desktop's webview loads too: this one reads the server's disk.
// `null` for a file removed since the command found it.
const byteRangeBodySize = async (body: ByteRangeBody): Promise<number | null> => {
	if ("content" in body) return body.content.byteLength;
	if ("file" in body) return body.file.size;
	return stat(body.path).then(
		({ size }) => size,
		(error: NodeJS.ErrnoException) => {
			if (error.code === "ENOENT") return null;
			throw error;
		},
	);
};

export default byteRangeBodySize;

import rustCall from "@app/resolveModule/rustcall";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { createInAppMedia, type InAppMedia } from "@ext/media/logic/createInAppMedia";
import { isMediaFailure, type MediaLog } from "@ext/media/stream";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { mediaUrl, serveMediaProtocol } from "./mediaProtocol";

const CONNECT_TIMEOUT_MS = 10_000;

const log: MediaLog = (event, attrs) =>
	addEvent(event, isMediaFailure(event) ? Level.Important : Level.Internal, attrs);

// The object's own path is the root the read may not leave.
const readFileRange = async (path: string, start: number, end: number) =>
	new Uint8Array(
		await rustCall<ArrayBuffer>("fs.read_file_range", {
			scope: { kind: "disk", root: path },
			path,
			offset: start,
			length: end - start + 1,
		}),
	);

/** The desktop's media module: LFS through the app's HTTP client, the player through `gx-media://`. */
const startInAppMedia = (): Promise<InAppMedia> =>
	createInAppMedia({
		fetch: (input, init) => tauriFetch(input, { ...init, maxRedirections: 0, connectTimeout: CONNECT_TIMEOUT_MS }),
		readFileRange,
		urlOf: mediaUrl,
		serve: serveMediaProtocol,
		log,
	});

export default startInAppMedia;

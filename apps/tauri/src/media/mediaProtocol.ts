import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";

const SCHEME = "gx-media";

type ProtocolRequest = { id: number; method: string; url: string; headers: [string, string][] };

type Handle = (request: Request) => Promise<Response>;

export const mediaUrl = (path: string): string => `${convertFileSrc("", SCHEME)}${path}`;

const respond = (id: number, status: number, headers: [string, string][], body: ArrayBuffer) =>
	invoke("plugin:plugin-gramax-core|media_respond", new Uint8Array(body), {
		headers: { "x-media-response": encodeURIComponent(JSON.stringify({ id, status, headers })) },
	});

// The protocol takes a whole body, so it is read here in full; the module answers a window at most.
const relay = async ({ id, method, url, headers }: ProtocolRequest, handle: Handle) => {
	const response = await handle(new Request(url, { method, headers }));
	await respond(id, response.status, Array.from(response.headers.entries()), await response.arrayBuffer());
};

// The player waits for its answer without a timeout, so a request that could not be relayed is answered too.
const answer = (request: ProtocolRequest, handle: Handle) =>
	traced("media-answer", { level: Level.Internal, omitArgs: true, omitResult: true }, () =>
		relay(request, handle).catch(async (error: unknown) => {
			addEvent("failed", Level.Important, { error: String(error) });
			await respond(request.id, 502, [], new ArrayBuffer(0)).catch((refused: unknown) =>
				addEvent("answer-refused", Level.Important, { error: String(refused) }),
			);
		}),
	);

/** Answers the player's `gx-media://` requests with `handle`; Rust only carries them (`plugin-gramax-core/src/media.rs`). */
export const serveMediaProtocol = async (handle: Handle): Promise<void> => {
	const channel = new Channel<ProtocolRequest>();
	channel.onmessage = (request) => void answer(request, handle);
	await invoke("plugin:plugin-gramax-core|media_listen", { channel });
};

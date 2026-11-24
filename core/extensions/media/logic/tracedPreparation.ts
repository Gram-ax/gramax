import { Level, traced } from "@ext/loggers/opentelemetry";
import type { Detached } from "@ext/media/stream";

const tracedPreparation: Detached = (work) =>
	traced("media-prepare", { level: Level.Internal, omitArgs: true, omitResult: true }, work);

export default tracedPreparation;

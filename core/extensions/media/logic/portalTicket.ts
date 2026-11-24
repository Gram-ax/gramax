import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { type CatalogRemote, gitLfsRemote } from "@ext/media/logic/lfsRemote";
import { ticketSource, type VideoSource } from "@ext/media/model/VideoSource";
import type { MediaObject, MediaStream } from "@ext/media/stream";

export interface PortalTicketRequest {
	media: MediaStream;
	remote: CatalogRemote;
	source: GitSourceData | null;
	object: MediaObject;
	mediaPath: string;
	reader?: string;
}

export const issuePortalTicket = async ({
	media,
	remote,
	source,
	object,
	mediaPath,
	reader,
}: PortalTicketRequest): Promise<VideoSource | null> => {
	if (!source?.token) addEvent("anonymous-lfs", Level.Internal, { host: remote.host });
	const issued = await media.issue({ remote: gitLfsRemote(remote, source), viewer: reader }, object);
	if (issued.kind === "refused") {
		addEvent("ticket-refused", Level.Internal, { host: remote.host, repo: remote.repo, status: issued.status });
		// `null`: the host refuses the module what the portal's git may still read, or it ignores Range.
		return issued.status === 501 ? null : { kind: "unavailable" };
	}
	return ticketSource(`${mediaPath}/v/${issued.ticket}`, issued.expiresAt, issued.hostMode === "full");
};

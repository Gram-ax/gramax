import type { ShareNotification } from "@ext/enterprise/EnterpriseService";
import { GesError, type GesErrorCode } from "@ext/enterprise/errors/GesError";
import { useRef } from "react";

const DEFINITIVE_REFUSAL_CODES: ReadonlySet<GesErrorCode> = new Set([
	"catalog-access-conflict",
	"unauthorized",
	"not-found",
	"invalid",
	"workspace-editor-required",
	"group-archive-refused",
	"workspace-layout-changed",
]);

/** Tracks one in-flight share notification eventId so transport retries reuse it while definitive 4xx refusals reset it. */
export const usePendingShareNotification = () => {
	const pending = useRef<{ key: string; eventId: string }>();

	const next = (key: string): ShareNotification => {
		const retry = pending.current?.key === key;
		const eventId = retry ? pending.current.eventId : crypto.randomUUID();
		pending.current = { key, eventId };
		return { eventId, ...(retry && { retry }) };
	};

	const clear = () => {
		pending.current = undefined;
	};

	const onError = (error: unknown) => {
		if (error instanceof GesError && DEFINITIVE_REFUSAL_CODES.has(error.code)) clear();
	};

	return { next, clear, onError };
};

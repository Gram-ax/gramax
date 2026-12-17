type CertificateApproval = {
	host: string;
	answer: (approved: boolean) => void;
};

const pending = new Map<string, CertificateApproval>();
const listeners = new Set<() => void>();

export const subscribeToCertificateApproval = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const getCertificateApproval = (sessionId: string | null) =>
	sessionId ? (pending.get(sessionId) ?? null) : null;

const publish = () => {
	for (const listener of listeners) listener();
};

export const askForCertificateApproval = (sessionId: string, host: string, signal?: AbortSignal): Promise<boolean> => {
	signal?.throwIfAborted();
	// A turn executes its tool calls in order. Do not replace an outstanding decision.
	if (pending.has(sessionId)) return Promise.resolve(false);
	return new Promise((resolve, reject) => {
		const clear = () => {
			pending.delete(sessionId);
			signal?.removeEventListener("abort", abort);
			publish();
		};
		const abort = () => {
			clear();
			reject(signal?.reason);
		};
		const answer = (approved: boolean) => {
			if (pending.get(sessionId)?.answer !== answer) return;
			clear();
			resolve(approved);
		};
		pending.set(sessionId, { host, answer });
		signal?.addEventListener("abort", abort, { once: true });
		publish();
	});
};

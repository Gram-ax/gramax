const SESSION_ID_KEY = "gramax:diagnostics-session-id";
// Crockford base32 without the letters that read like digits; the code is read out to support.
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const SESSION_ID_LENGTH = 8;

const generate = (): string =>
	Array.from(
		crypto.getRandomValues(new Uint8Array(SESSION_ID_LENGTH)),
		(byte) => ALPHABET[byte % ALPHABET.length],
	).join("");

let inMemory: string | undefined;

/** One id ties a Bugsnag report to an uploaded archive, so it outlives a reload. Private mode keeps it for the run. */
export const getDiagnosticsSessionId = (): string => {
	try {
		const stored = localStorage.getItem(SESSION_ID_KEY);
		if (stored) return stored;
		const created = inMemory ?? generate();
		localStorage.setItem(SESSION_ID_KEY, created);
		return created;
	} catch {
		inMemory ??= generate();
		return inMemory;
	}
};

export default getDiagnosticsSessionId;

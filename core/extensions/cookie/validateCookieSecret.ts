const GENERATE_HINT = "Generate one with `openssl rand -hex 32`";

export const validateCookieSecret = (secret: string): void => {
	if (!secret) {
		throw new Error(`COOKIE_SECRET is not set. ${GENERATE_HINT} and pass it to the container as COOKIE_SECRET.`);
	}
	if (secret.length < 32 || /\s/.test(secret)) {
		throw new Error(
			`COOKIE_SECRET is too weak: it must be at least 32 random characters without whitespace. ${GENERATE_HINT}.`,
		);
	}
};

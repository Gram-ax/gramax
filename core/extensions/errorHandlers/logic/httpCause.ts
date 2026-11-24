/**
 * Headers are not read: `Authorization` is a secret and the details get pasted into issues.
 * The url is kept whole, so never build a cause from a url with a secret in its query.
 */
export const httpCause = (method: string, res: { url?: string; status: number; statusText?: string }): Error => {
	// Split like `LibGit2Error`: the details block shows the name as `Fn:`, the message as `Message:`.
	const error = new Error(`${res.status}${res.statusText ? ` ${res.statusText}` : ""}`);
	error.name = `${method} ${res.url || "<unknown url>"}`;
	return error;
};

export default httpCause;

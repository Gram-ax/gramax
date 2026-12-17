const encoder = new TextEncoder();

/** What `git hash-object` gives for the content: the version of an article is the OID of its blob. */
export const gitBlobOid = async (content: ArrayBuffer | Uint8Array): Promise<string> => {
	const header = encoder.encode(`blob ${content.byteLength}\0`);
	const object = new Uint8Array(header.byteLength + content.byteLength);
	object.set(header);
	object.set(new Uint8Array(content), header.byteLength);
	const digest = await crypto.subtle.digest("SHA-1", object);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

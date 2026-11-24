const fileHash = async (content: Buffer): Promise<string> =>
	Buffer.from(await globalThis.crypto.subtle.digest("SHA-1", content)).toString("hex");

export default fileHash;

import type { AgentFileHandler } from "../parser/agentFileHandler";

export async function documentRevision(content: string, handles?: AgentFileHandler): Promise<string> {
	const canonical = handles
		? content.replace(/@resources\/r\d+\b/g, (address) => {
				const target = handles.find(address);
				return target?.kind === "resource"
					? JSON.stringify([target.catalogName, target.articleItemPath, target.resourceName])
					: address;
			})
		: content;
	const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
	return Buffer.from(digest).toString("hex");
}

export function firstBodyLine(markdown: string): number {
	if (!/^---[ \t]*\r?\n/.test(markdown)) return 1;
	const frontmatter = /^---[ \t]*\r?\n[\s\S]*?^---[ \t]*(?:\r?\n|$)/m.exec(markdown)?.[0] ?? "";
	return frontmatter.split("\n").length + Number(!!frontmatter && !frontmatter.endsWith("\n"));
}

export class DocumentRevisionStore {
	private readonly _read = new Map<string, string>();
	private readonly _target = new Map<string, string>();

	static catalogItemKey(catalogName: string, path: string): string {
		return JSON.stringify(["catalog", catalogName, path]);
	}

	static documentKey(address: string): string {
		return JSON.stringify(["document", address.trim()]);
	}

	recordRead(key: string, revision: string): void {
		this._read.set(key, revision);
		this._target.set(key, revision);
	}

	recordWrite(key: string, revision: string): void {
		this._target.set(key, revision);
	}

	lastRead(key: string): string | undefined {
		return this._read.get(key);
	}

	lastTarget(key: string): string | undefined {
		return this._target.get(key);
	}
}

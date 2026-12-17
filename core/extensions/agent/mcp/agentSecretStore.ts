import type { AppConfig } from "@app/config/AppConfig";
import resolveModule from "@app/resolveModule/backend";
import type Cookie from "@ext/cookie/Cookie";
import { normalizeSecretUrl } from "./secretUrl";

const SECRETS_KEY = "agent_secrets";

const normalizeSecretPayload = (secret: AgentSecret): AgentSecret => {
	if (secret.url === undefined) return secret;
	const url = normalizeSecretUrl(secret.url);
	if (!url) {
		const { url: _ignored, ...rest } = secret;
		return rest;
	}
	return { ...secret, url };
};

export type AgentSecret = {
	type: "token" | "login";
	login?: string;
	password?: string;
	token?: string;
	url?: string;
};

export class AgentSecretStore {
	private _secrets: Record<string, AgentSecret> = {};
	private readonly _storage: Cookie;

	constructor(config: AppConfig) {
		const ResolveCookie = resolveModule("Cookie");
		this._storage = new ResolveCookie(config.tokens.cookie, null, null);
	}

	async load(): Promise<void> {
		try {
			const data = this._storage.get(SECRETS_KEY);
			const parsed: Record<string, AgentSecret> = data ? JSON.parse(data) : {};
			this._secrets = Object.fromEntries(
				Object.entries(parsed).map(([key, secret]) => [key, normalizeSecretPayload(secret)]),
			);
		} catch {
			this._secrets = {};
		}
	}

	list(includeValues = false): Record<string, AgentSecret> {
		if (includeValues) return this._secrets;
		return Object.fromEntries(Object.entries(this._secrets).map(([key, secret]) => [key, { type: secret.type }]));
	}

	refs(includeValues = false, includeUrl = true): Record<string, string | undefined> {
		const out: Record<string, string | undefined> = {};
		for (const [name, secret] of Object.entries(this._secrets)) {
			if (secret.login !== undefined) out[`${name}.login`] = includeValues ? secret.login : undefined;
			if (secret.password !== undefined) out[`${name}.password`] = includeValues ? secret.password : undefined;
			if (secret.token !== undefined) out[`${name}.token`] = includeValues ? secret.token : undefined;
			if (includeUrl && secret.url !== undefined) {
				const url = normalizeSecretUrl(secret.url);
				if (url) out[`${name}.url`] = includeValues ? url : undefined;
			}
		}
		return out;
	}

	get(key: string): AgentSecret | undefined {
		return this._secrets[key];
	}

	resolve(text: string): { text: string; missing: string[] } {
		const refs = this.refs(true);
		const missing = new Set<string>();
		const resolved = text.replace(/\$(\$?)\{([^}]+)\}/g, (match, escape: string, name: string) => {
			if (escape === "$") return `\${${name}}`;
			const value = refs[name];
			if (value === undefined) {
				missing.add(name);
				return match;
			}
			return JSON.stringify(value).slice(1, -1);
		});
		return { text: resolved, missing: [...missing] };
	}

	unresolve(text: string): string {
		let result = text;
		for (const [name, value] of Object.entries(this.refs(true, false)).sort(
			([, a], [, b]) => b.length - a.length,
		)) {
			if (!value) continue;
			result = result.split(JSON.stringify(value).slice(1, -1)).join(`\${${name}}`);
		}
		return result;
	}

	async set(key: string, secret: AgentSecret): Promise<void> {
		this._secrets[key] = normalizeSecretPayload(secret);
		await this._save();
	}

	async delete(key: string): Promise<void> {
		await this.deleteMany([key]);
	}

	async deleteMany(keys: string[]): Promise<void> {
		if (!keys.length) return;
		for (const key of keys) delete this._secrets[key];
		await this._save();
	}

	async update(oldKey: string, newKey: string, secret: AgentSecret): Promise<void> {
		const normalized = normalizeSecretPayload(secret);
		if (oldKey === newKey) {
			this._secrets[newKey] = normalized;
		} else {
			const rebuilt: Record<string, AgentSecret> = {};
			for (const [key, value] of Object.entries(this._secrets)) {
				rebuilt[key === oldKey ? newKey : key] = key === oldKey ? normalized : value;
			}
			if (!(oldKey in this._secrets)) rebuilt[newKey] = normalized;
			this._secrets = rebuilt;
		}
		await this._save();
	}

	private async _save(): Promise<void> {
		this._storage.set(SECRETS_KEY, JSON.stringify(this._secrets));
	}
}

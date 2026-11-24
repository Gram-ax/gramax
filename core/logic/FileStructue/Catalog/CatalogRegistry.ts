import Path from "@core/FileProvider/Path/Path";
import type { CatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import { getScopeSeparator } from "@ext/versioning/addScopeToPath";
import assert from "assert";

export type CatalogRegistration = {
	path: Path;
	name: string;
	/** Laid over the doc-root props, never written back to it. */
	props?: CatalogProps;
	behavior?: CatalogBehavior;
};

export type ReservedCatalogName = { name: string; error: string };

/** `error` is asked each time the error is shown, so it follows the current language. */
type Reservation = { name: string; error: () => string };

export type ResolvedCatalogRegistration = {
	name: string;
	props: CatalogProps;
	behavior: CatalogBehavior;
};

export default class CatalogRegistry {
	private _registrations = new Map<string, CatalogRegistration>();
	private _reserved = new Map<string, Reservation>();

	register(registration: CatalogRegistration): Path {
		const key = folderKey(registration.path);
		for (const [path, other] of this._registrations)
			assert(
				path === key || other.name.toLowerCase() !== registration.name.toLowerCase(),
				`'${registration.name}' is registered at '${path}'`,
			);

		const path = new Path(key);
		this._registrations.set(key, { ...registration, path });
		return path;
	}

	unregister(path: Path): void {
		this._registrations.delete(folderKey(path));
	}

	reserve(name: string, error: () => string): void {
		this._reserved.set(name.toLowerCase(), { name, error });
	}

	unreserve(name: string): void {
		this._reserved.delete(name.toLowerCase());
	}

	get folders(): Path[] {
		return Array.from(this._registrations.values(), (registration) => registration.path);
	}

	get reservedNames(): ReservedCatalogName[] {
		return Array.from(this._reserved.values(), ({ name, error }) => ({ name, error: error() }));
	}

	reservedNameError(name: string): string | undefined {
		return this._reserved.get(name.toLowerCase())?.error();
	}

	folderHolding(path: Path): Path | undefined {
		let folder: Path | undefined;
		for (const { path: registered } of this._registrations.values()) {
			if (registered.subDirectory(path) === null) continue;
			if (!folder || registered.removeExtraSymbols.value.length > folder.removeExtraSymbols.value.length)
				folder = registered;
		}
		return folder;
	}

	/** Case-insensitive, as folders are on macOS and Windows. */
	nameAt(folder: Path): string | undefined {
		const lower = folder.removeExtraSymbols.value.toLowerCase();
		for (const [path, registration] of this._registrations)
			if (path.toLowerCase() === lower) return registration.name;
	}

	pathOf(name: string): Path | undefined {
		const lower = name.toLowerCase();
		for (const registration of this._registrations.values())
			if (registration.name.toLowerCase() === lower) return registration.path;
	}

	/** A scoped read of a registered folder, `<folder>:<scope>`, is named `<name>:<scope>`. */
	resolve(path: Path): ResolvedCatalogRegistration | undefined {
		const value = path.removeExtraSymbols.value;
		const exact = this._registrations.get(value);
		if (exact) return this._resolved(exact, "");

		const lastSlash = value.lastIndexOf("/");
		const scopeAt = value.indexOf(getScopeSeparator(), lastSlash + 1);
		if (scopeAt <= lastSlash + 1) return;

		const scoped = this._registrations.get(value.slice(0, scopeAt));
		if (scoped) return this._resolved(scoped, value.slice(scopeAt));
	}

	private _resolved(registration: CatalogRegistration, scope: string): ResolvedCatalogRegistration {
		return {
			name: registration.name + scope,
			props: registration.props ?? {},
			behavior: registration.behavior ?? {},
		};
	}
}

/** Refuses a folder outside the workspace: `.`, `..`, absolute and traversing paths. */
export const normalizeCatalogFolder = (path: Path): Path => new Path(folderKey(path));

const folderKey = (path: Path): string => {
	const isAbsolute = /^([a-zA-Z]:)?\//.test(path.value);
	const key = path.removeExtraSymbols.value.replace(/\/+$/, "");
	const isInside = !!key && key.split("/").every((segment) => !!segment && segment !== "." && segment !== "..");
	assert(!isAbsolute && isInside, `'${path.value}' is not a folder inside the workspace`);
	return key;
};

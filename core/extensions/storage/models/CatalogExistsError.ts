import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { StorageError } from "@ext/storage/models/StorageError";

export default class CatalogExistsError extends DefaultError {
	constructor(storage: string, name: string) {
		// English record for logs; `CatalogExistsError.tsx` builds the reader's sentence from the same values.
		super(`Catalog '${name}' already exists in storage '${storage}'`, undefined, { storage, name });
	}

	get props(): DefaultError["props"] & { errorCode: string } {
		return { ...this._props, errorCode: StorageError.CatalogExists };
	}
}

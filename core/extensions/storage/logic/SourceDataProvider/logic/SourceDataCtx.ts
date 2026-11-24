import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { ToSpan } from "@ext/loggers/opentelemetry";
import { InvalidSourceData } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import type SourceData from "../model/SourceData";

export type OnSourceAvailabilityChanged = (sourceData: SourceData, isValid: boolean) => void;

export type IsGitServerUnderMaintenance = () => Promise<boolean>;

export type ProxiedSourceDataCtx<T extends SourceData = SourceData> = {
	[K in keyof T]: T[K];
} & SourceDataCtx<T>;

const isNetworkFailure = (error?: Error): boolean => {
	const code = getGitErrorCode(error);
	return code === GitErrorCode.NetworkConntectionError || code === GitErrorCode.NetworkTimeoutError;
};

const toGitServerMaintenanceError = (error?: Error): GitError => {
	const gitError = error instanceof GitError ? error : undefined;
	return new GitError(
		GitErrorCode.GitServerMaintenanceError,
		(gitError?.cause as Error) ?? error,
		{},
		gitError?.props.caller,
	);
};

export default class SourceDataCtx<T extends SourceData = SourceData> implements ToSpan {
	constructor(
		private readonly _sourceData: T,
		private readonly _authServiceUrl: string,
		/** None for the server's own credentials, which no one signs in or out of. */
		private readonly _onAvailabilityChanged: OnSourceAvailabilityChanged | null,
		private readonly _isGitServerUnderMaintenance: IsGitServerUnderMaintenance | null,
	) {}

	static init<T extends SourceData = SourceData>(
		sourceData: SourceData,
		authServiceUrl: string,
		onAvailabilityChanged: OnSourceAvailabilityChanged | null,
		isGitServerUnderMaintenance: IsGitServerUnderMaintenance | null,
	): ProxiedSourceDataCtx<T> {
		const inner = new SourceDataCtx(
			sourceData,
			authServiceUrl,
			onAvailabilityChanged,
			isGitServerUnderMaintenance,
		) as unknown as ProxiedSourceDataCtx<T>;

		return new Proxy(inner, {
			get: (target, prop) => {
				if (prop in target) {
					return target[prop as keyof typeof target];
				}
				if (prop in target._sourceData) {
					return target._sourceData[prop as keyof T];
				}
				return undefined;
			},
			set: (target, prop, value) => {
				if (prop in target) return false;
				target._sourceData[prop as keyof T] = value as T[keyof T];
				return true;
			},
			has: (target, prop) => {
				return prop in target || prop in target._sourceData;
			},
		});
	}

	get isValid(): boolean {
		return !(this._sourceData.isInvalid ?? false);
	}

	set isValid(value: boolean) {
		this._sourceData.isInvalid = !value;
	}

	get raw(): T {
		return this._sourceData;
	}

	async assertValid(originalError?: Error) {
		// Not reaching the server says nothing about the token, and the check would hang on the same network.
		if (isNetworkFailure(originalError)) throw originalError;
		if (getGitErrorCode(originalError) === GitErrorCode.HttpError && (await this._isGitServerUnderMaintenance?.()))
			throw toGitServerMaintenanceError(originalError);

		const api = makeSourceApi(this.raw, this._authServiceUrl);
		if (!api) throw originalError;

		const isValid = await api.isCredentialsValid();
		if (this.isValid !== isValid) this._onAvailabilityChanged?.(this.raw, isValid);

		if (!isValid)
			throw new InvalidSourceData(
				getStorageNameByData(this.raw),
				new Error(`${this.raw.sourceType} credentials rejected: isCredentialsValid() returned false`),
			);
		if (originalError) throw originalError;
	}

	toSpan() {
		if ("toSpan" in this._sourceData && typeof this._sourceData.toSpan === "function") {
			return this._sourceData.toSpan();
		}
		const data = { ...this._sourceData };
		if ("token" in data) data.token = "<redacted>";
		if ("accessToken" in data) data.accessToken = "<redacted>";
		if ("refreshToken" in data) data.refreshToken = "<redacted>";
		return data;
	}
}

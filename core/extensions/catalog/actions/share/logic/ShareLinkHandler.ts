import { Encoder } from "@ext/encoder/Encoder";
import t from "@ext/localization/locale/translate";
import type ShareData from "../model/ShareData";

export default class ShareLinkHandler {
	private _accessToken = "reviewToken";
	private _encoder: Encoder;
	constructor() {
		this._encoder = new Encoder();
	}

	createShareLinkTicket(data: ShareData): string {
		return this._encoder.encode(this._stringifyData(data), this._accessToken, "hex");
	}

	getShareLink(ticket: string): ShareData {
		const data = this._encoder.decode(this._accessToken, ticket, "hex");
		return this._parseData(data);
	}

	private _stringifyData(data: ShareData): string[] {
		return [JSON.stringify(data)];
	}

	private _parseData(data: string[]): ShareData {
		if (!data) throw new Error(t("share.error.incorrect-ticket"));
		try {
			return JSON.parse(data[0]);
		} catch {
			// A legacy ticket read with the wrong key survives its padding check about once in 256
			// and yields bytes that are not json at all.
			throw new Error(t("share.error.incorrect-ticket"));
		}
	}
}

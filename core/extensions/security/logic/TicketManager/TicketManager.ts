import type { EnterpriseConfig } from "@app/config/AppConfig";
import { Encoder } from "@ext/encoder/Encoder";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { Level, trace } from "@ext/loggers/opentelemetry";
import TokenValidationError from "@ext/publicApi/TokenValidationError";
import TicketUser from "@ext/security/logic/TicketManager/TicketUser";
import type IPermission from "../Permission/IPermission";
import Permission from "../Permission/Permission";

export class TicketManager {
	private _encoder: Encoder;
	constructor(private _shareAccessToken: string) {
		this._encoder = new Encoder();
	}

	@trace({ level: Level.Important, omitArgs: true })
	checkShareTicket(ticket: string) {
		const st = this._checkShareTicket(ticket);
		if (!st) return null;

		const user = new TicketUser();
		const values = st.permission.getValues();
		if (values?.length) {
			const newValues = values.filter((v) => !v.includes("@"));
			st.permission = new Permission(newValues);
		}
		user.addCatalogPermission(st.catalogName, st.permission);

		return user;
	}

	@trace({ level: Level.Important, omitArgs: true })
	checkUserTicket(ticket: string, enterpriseConfig: EnterpriseConfig) {
		return this._checkUserTicket(ticket, enterpriseConfig);
	}

	@trace({ level: Level.Important, omitResult: true })
	getShareTicket(catalogName: string, permission: IPermission, date: Date): string {
		if (!this._shareAccessToken)
			throw new DefaultError(t("share-access-token-not-installed"), null, {
				titleTemplate: { key: "share-access-token-not-installed-title", values: {} },
			});
		return this._encoder.encode(
			this._generateCatalogSharedDatas(catalogName, permission, date),
			this._shareAccessToken,
		);
	}

	@trace({ level: Level.Important, omitArgs: true, omitResult: true })
	getUserToken(user: EnterpriseUser, expiresAt: Date): string {
		if (!this._shareAccessToken)
			throw new DefaultError(t("share-access-token-not-installed"), null, {
				titleTemplate: { key: "share-access-token-not-installed-title", values: {} },
			});
		return this._encoder.encode(this._generateUserSharedDatas(user, expiresAt), this._shareAccessToken);
	}

	private _checkShareTicket(ticket: string): { catalogName: string; permission: IPermission } {
		const datas = this._encoder.decode(this._shareAccessToken, ticket, "base64", false);
		if (!datas) return null;
		const parseDatas = this._parseCatalogSharedDatas(datas);
		if (!parseDatas) return null;
		const intTimeExpired = parseDatas.date.valueOf();
		if (intTimeExpired && Date.now() < intTimeExpired) {
			return { catalogName: parseDatas.catalogName, permission: parseDatas.permission };
		}
		return;
	}

	private async _checkUserTicket(ticket: string, enterpriseConfig: EnterpriseConfig): Promise<EnterpriseUser> {
		const datas = this._encoder.decode(this._shareAccessToken, ticket);
		const { token, date } = this._parseUserSharedDatas(datas);

		if (new Date(date).valueOf() < Date.now()) throw new TokenValidationError("Token has expired");

		const user = new EnterpriseUser(true, null, null, null, null, enterpriseConfig, token);
		return await user.updatePermissions();
	}

	private _generateUserSharedDatas(user: EnterpriseUser, expiresAt: Date): string[] {
		return [user.token, expiresAt.toJSON()];
	}

	private _parseUserSharedDatas(datas: string[]) {
		if (datas?.length !== 2) throw new TokenValidationError("Invalid token");
		const [token, date] = datas;
		return { token, date };
	}

	private _generateCatalogSharedDatas(catalogName: string, permissions: IPermission, date: Date): string[] {
		return [catalogName, permissions?.toString(), date.toJSON()];
	}
	private _parseCatalogSharedDatas(datas: string[]): { catalogName: string; permission: IPermission; date: Date } {
		if (datas.length !== 3) return null;
		return { catalogName: datas[0], permission: new Permission(datas[1]), date: new Date(datas[2]) };
	}
}

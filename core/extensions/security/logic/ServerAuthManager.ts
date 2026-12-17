import type Query from "@core/Api/Query";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import EnterpriseUser, { type EnterpriseInfo } from "@ext/enterprise/EnterpriseUser";
import { GesError } from "@ext/enterprise/errors/GesError";
import type EnterpriseUserJSONData from "@ext/enterprise/types/EnterpriseUserJSONData";
import AuthManager from "@ext/security/logic/AuthManager";
import TicketUser from "@ext/security/logic/TicketManager/TicketUser";
import type UserJSONData from "@ext/security/logic/User/UserJSONData";
import type ApiRequest from "../../../logic/Api/ApiRequest";
import type ApiResponse from "../../../logic/Api/ApiResponse";
import type Cookie from "../../cookie/Cookie";
import TokenValidationError from "../../publicApi/TokenValidationError";
import type { AuthProvider } from "./AuthProviders/AuthProvider";
import type { TicketManager } from "./TicketManager/TicketManager";
import User from "./User/User";

const QUERY_TICKET = "t";

export default class ServerAuthManager extends AuthManager {
	protected _usersEnterprisePermissionInfo: Record<string, EnterpriseInfo> = {};

	constructor(
		private _em: EnterpriseManager,
		private _ap: AuthProvider,
		private _ticketManager: TicketManager,
	) {
		super();
	}

	async login(req: ApiRequest, res: ApiResponse) {
		return await this._ap.login(req, res);
	}

	async logout(cookie: Cookie, req?: ApiRequest, res?: ApiResponse) {
		this._removeCachedEnterpriseInfo(cookie);
		cookie.remove(this._COOKIE_USER);
		// A logout command (enterprise/logout) has no HTTP response to redirect: its caller reloads the page itself.
		if (!res) return;
		return await this._ap.logout(req, res);
	}

	async assert(req: ApiRequest, res: ApiResponse, cookie: Cookie, onSuccess: (user: User) => Promise<void>) {
		return await this._ap.assertEndpoint(req, res, cookie, async (cookie: Cookie, user: User) => {
			this.setUser(cookie, user);
			await onSuccess(user);
		});
	}

	async mailSendOTP(req: ApiRequest, res: ApiResponse) {
		return await this._ap.mailSendOTP(req, res);
	}

	async mailLoginOTP(req: ApiRequest, res: ApiResponse) {
		return await this._ap.mailLoginOTP(req, res);
	}

	async getUser(cookie: Cookie, query: Query, headers: ApiRequest["headers"]): Promise<User> {
		if (query?.[QUERY_TICKET]) {
			const shareTicket = decodeURIComponent(query[QUERY_TICKET]);
			const ticketUser = this._ticketManager.checkShareTicket(shareTicket);
			if (ticketUser) {
				this.setUser(cookie, ticketUser);
				return ticketUser;
			}
		}

		const user = await this._getUser(cookie, query?.checkCatalogAccess === "1");

		if (!this._em.getConfig().gesUrl) return user;

		const authorizationToken = this._extractAuthorizationToken(headers);
		if (authorizationToken) {
			const userTicket = decodeURIComponent(authorizationToken);
			const ticketUser = await this._ticketManager.checkUserTicket(userTicket, this._em.getConfig());
			if (!ticketUser) throw new TokenValidationError("Invalid token");
			return ticketUser;
		}

		return user;
	}

	private async _getUser(cookie: Cookie, refreshPermissions: boolean): Promise<User> {
		const userData = cookie.get(this._COOKIE_USER);
		if (!userData) return this._getAnonymousUser(refreshPermissions);

		const json: UserJSONData = JSON.parse(userData);
		switch (json.type) {
			case "enterprise": {
				return await this._getEnterpriseUser(cookie, json as EnterpriseUserJSONData, refreshPermissions);
			}
			case "ticket": {
				return TicketUser.initInJSON(json);
			}
			default: {
				return User.initInJSON(json);
			}
		}
	}

	private async _getAnonymousUser(refreshPermissions = false): Promise<User> {
		if (!this._em.getConfig().gesUrl) {
			return new User();
		}

		const user = new EnterpriseUser(false, null, null, null, null, this._em.getConfig());
		await this._updateEnterpriseUser(user, refreshPermissions);
		return user;
	}

	protected async _getEnterpriseUser(
		cookie: Cookie,
		json: EnterpriseUserJSONData,
		refreshPermissions: boolean,
	): Promise<User> {
		const user = EnterpriseUser.initInJSON(json, this._em.getConfig());
		if (this._sessionExpired(user)) return await this._invalidateEnterpriseUser(cookie, user);

		try {
			await this._updateEnterpriseUser(user, refreshPermissions);
		} catch (error) {
			if (error instanceof GesError && error.code === "unauthorized") {
				return await this._invalidateEnterpriseUser(cookie, user);
			}
			throw error;
		}

		if (this._sessionExpired(user)) return await this._invalidateEnterpriseUser(cookie, user);
		return user;
	}

	protected async _updateEnterpriseUser(user: EnterpriseUser, refreshPermissions = false): Promise<void> {
		const info = refreshPermissions ? undefined : this._getUsersEnterpriseInfo(user);
		if (info) user.setEnterpriseInfo(info);

		const updatedUser = await user.updatePermissions(refreshPermissions, { throwOnUnauthorized: true });
		if (refreshPermissions && user.lastPermissionsFailure) throw user.lastPermissionsFailure;
		if (!updatedUser) return;

		this._setUsersEnterpriseInfo(updatedUser);
	}

	private _setUsersEnterpriseInfo(user: EnterpriseUser): void {
		this._usersEnterprisePermissionInfo[user?.info?.mail ?? ""] = user.getEnterpriseInfo();
	}

	invalidateEnterpriseInfo(): void {
		this._usersEnterprisePermissionInfo = {};
	}

	protected _getUsersEnterpriseInfo(user: EnterpriseUser): EnterpriseInfo {
		return this._usersEnterprisePermissionInfo[user?.info?.mail ?? ""];
	}

	private _sessionExpired(user: EnterpriseUser): boolean {
		return user.expiresAt !== undefined && user.expiresAt <= Date.now();
	}

	private async _invalidateEnterpriseUser(cookie: Cookie, user: EnterpriseUser): Promise<User> {
		delete this._usersEnterprisePermissionInfo[user.info?.mail ?? ""];
		cookie.remove(this._COOKIE_USER);
		const anonymousUser = await this._getAnonymousUser();
		if (anonymousUser instanceof EnterpriseUser) anonymousUser.markSessionExpired();
		return anonymousUser;
	}

	private _removeCachedEnterpriseInfo(cookie: Cookie): void {
		const userData = cookie.get(this._COOKIE_USER);
		if (!userData) return;

		try {
			const user = JSON.parse(userData) as UserJSONData;
			if (user.type === "enterprise") delete this._usersEnterprisePermissionInfo[user.info?.mail ?? ""];
		} catch {}
	}

	private _extractAuthorizationToken(headers: ApiRequest["headers"]): string {
		const authorizationHeader = headers?.authorization;
		if (!authorizationHeader) return "";
		if (!authorizationHeader.startsWith("Bearer ")) throw new TokenValidationError("Invalid authorization header");
		return authorizationHeader.slice(7);
	}
}

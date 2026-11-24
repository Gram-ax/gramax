import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import type Path from "@core/FileProvider/Path/Path";
import type Cookie from "@ext/cookie/Cookie";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { AuthProvider } from "@ext/security/logic/AuthProviders/AuthProvider";
import Permission from "@ext/security/logic/Permission/Permission";
import StrictPermissionMap from "@ext/security/logic/PermissionMap/StrictPermissionMap";
import type User from "@ext/security/logic/User/User";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import type { UserRepositoryProvider } from "@ext/security/logic/UserRepository";
import type { Workspace } from "@ext/workspace/Workspace";

class EnterpriseAuth implements UserRepositoryProvider, AuthProvider {
	private _basePath: string;
	constructor(
		basePath: Path,
		private _em: EnterpriseManager,
		private _getCurrentWorkspace: () => Workspace,
	) {
		this._basePath = basePath.value ? `/${basePath.value}` : "";
	}

	getUser(): Promise<UserInfo> {
		return;
	}

	login(req: ApiRequest, res: ApiResponse): Promise<void> | void {
		const gesUrl = this._em.getConfig().gesUrl;
		const redirect = encodeURIComponent(`${apiUtils.getDomain(req)}${this._basePath}/api/auth/assert`);
		res.redirect(`${gesUrl}/sso/login?from=${req.query.from}&redirect=${redirect}`);
	}

	logout(_, res: ApiResponse): Promise<void> | void {
		res.redirect("/");
	}

	async assertEndpoint(
		req: ApiRequest,
		res: ApiResponse,
		cookie: Cookie,
		setUser: (cookie: Cookie, user: User) => Promise<void>,
	): Promise<void> {
		const queryFrom = req.query.from;
		const from = Array.isArray(queryFrom) ? queryFrom[0] : queryFrom;
		const otc = req.query.oneTimeCode as string;
		const ei = new EnterpriseApi(this._em.getConfig().gesUrl);
		const { data: token } = await ei.getToken(otc);
		const baseFrom = `${this._basePath ? `${apiUtils.getDomain(req)}/${this._basePath}` : ""}/`;

		if (!token) {
			res.redirect(from || baseFrom);
			return;
		}
		let userData: Awaited<ReturnType<EnterpriseApi["getUser"]>>;
		try {
			userData = await ei.getUser(token);
		} catch {
			res.redirect(from || baseFrom);
			return;
		}

		if (!userData) {
			res.redirect(from || baseFrom);
			return;
		}

		const workspacePath = this._getCurrentWorkspace().path();
		const user = new EnterpriseUser(
			true,
			userData.info,
			null,
			new StrictPermissionMap({ [workspacePath]: new Permission(userData.workspacePermissions) }),
			new StrictPermissionMap({}),
			this._em.getConfig(),
			token,
			userData.expiresAt,
		);

		await setUser(cookie, user);
		res.redirect(from || baseFrom);
	}

	async mailSendOTP(req: ApiRequest, res: ApiResponse): Promise<void> {
		const email = req.body.email as string;
		if (!email) {
			apiUtils.sendError(res, new DefaultError("Email is required"), 400);
			return;
		}

		const { status, timeLeft } = await new EnterpriseApi(this._em.getConfig().gesUrl).mailSendOTP(email);

		if (status === 200) {
			res.statusCode = 200;
			res.send({ message: "Email sent" });
			return;
		}

		if (status === 403) {
			apiUtils.sendError(res, new DefaultError("Forbidden"), 403);
			return;
		}

		if (status === 429) {
			res.statusCode = 429;
			res.send({ message: "Too many requests", timeLeft });
			return;
		}

		apiUtils.sendError(res, new DefaultError("Internal server error"), status);
	}

	async mailLoginOTP(req: ApiRequest, res: ApiResponse): Promise<void> {
		const email = req.body.email as string;
		const otp = req.body.otp as string;

		if (!email || !otp) {
			apiUtils.sendError(res, new DefaultError("Email and OTP are required"), 400);
			return;
		}

		const json = await new EnterpriseApi(this._em.getConfig().gesUrl).mailLoginOTP(email, otp);
		const oneTimeCode = json?.oneTimeCode;

		if (!oneTimeCode) {
			apiUtils.sendError(res, new DefaultError("Invalid OTP"), 401);
			return;
		}

		apiUtils.sendPlainText(
			res,
			`${apiUtils.getDomain(req)}${this._basePath}/api/auth/assert?oneTimeCode=${oneTimeCode}`,
		);
	}
}

export default EnterpriseAuth;

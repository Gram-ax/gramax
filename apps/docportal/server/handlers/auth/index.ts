import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import { TokenValidationMiddleware } from "@core/Api/middleware/TokenValidationMiddleware";
import runMiddlewares from "../../logic/runMiddlewares";
import type ServerContext from "../../types/ServerContext";
import assert from "./assert";
import login from "./login";
import logout from "./logout";
import mailLoginOTP from "./mailLoginOTP";
import mailSendOTP from "./mailSendOTP";

const auth = async (serverContext: ServerContext) => {
	const { path } = serverContext;
	if (!path.pathname.startsWith("/api/auth")) return;

	return runMiddlewares(serverContext, [new MainMiddleware(), new TokenValidationMiddleware()], async () => {
		await assert(serverContext);
		await login(serverContext);
		await logout(serverContext);
		await mailLoginOTP(serverContext);
		await mailSendOTP(serverContext);
		return undefined;
	});
};

export default auth;

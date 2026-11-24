import type ServerContext from "../../types/ServerContext";

const mailLoginOTP = async (serverContext: ServerContext) => {
	const { path, req, res, app } = serverContext;
	if (path.pathname !== "/api/auth/mailLoginOTP") return;

	await app.amp.current().mailLoginOTP(req, res);
	// The address of `assert` comes back with a doubled slash before BASE_PATH (see `login`).
	if (typeof res.body === "string") res.body = res.body.replace(/^(https?:\/\/[^/]+)\/{2,}/, "$1/");
};

export default mailLoginOTP;

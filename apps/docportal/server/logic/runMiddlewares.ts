import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import type Middleware from "@core/Api/middleware/Middleware";
import type ServerContext from "../types/ServerContext";

/**
 * Runs a handler inside the middleware chain of the other platforms. What the chain wrote to the response itself
 * (an error, a refusal, a preflight answer) is the answer; otherwise it is the handler's, with the headers the chain set.
 */
const runMiddlewares = async (
	{ req, res, app, commands }: ServerContext,
	middlewares: Middleware[],
	handler: () => Promise<Response | undefined>,
): Promise<Response> => {
	let answer: Response | undefined;
	const run = new ApiMiddleware(async () => {
		answer = await handler();
	});
	// The `cors` package answers a preflight with `res.end()` and never calls back, so the chain does not settle.
	await Promise.race([buildMiddleware(app, commands, middlewares, run).Process(req, res), res.ended]);

	if (!answer) return res.getBunResponse();

	const headers = new Headers(answer.headers);
	for (const [name, value] of Object.entries(res.headers)) {
		if (name !== "Set-Cookie" && !headers.has(name)) headers.set(name, value);
	}
	return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers });
};

export default runMiddlewares;

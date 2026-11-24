import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Middleware from "@core/Api/middleware/Middleware";

/**
 * Chains the middlewares for one request. A command builds its middlewares once and serves concurrent requests
 * with them, so each request links its own copies: they inherit the shared configuration, and a request that awaits
 * inside a middleware still continues along its own chain.
 */
const buildMiddleware = (app: Application, commands: CommandTree, middlewares: Middleware[], process: Middleware) => {
	return [...middlewares, process]
		.map((m) => (Object.create(m) as Middleware).init({ app, commands }))
		.reduceRight((r, l) => l.SetNext(r));
};

export default buildMiddleware;

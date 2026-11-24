/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import buildMiddleware from "@core/Api/middleware/buildMiddleware";
import Permission from "@ext/security/logic/Permission/Permission";
import User from "@ext/security/logic/User/User";

// The first request's user takes a while to resolve, as a GES permission refresh does.
const resolveDelay: Record<string, number> = { first: 30, second: 0 };

const app = {
	conf: {},
	logger: { logError: () => {} },
	wm: { maybeCurrent: () => ({ getAllCatalogs: () => new Map([["A", { name: "A", perms: new Permission() }]]) }) },
	contextFactory: {
		fromNode: async ({ req }: { req: ApiRequest }) => {
			await new Promise((resolve) => setTimeout(resolve, resolveDelay[req.query.id as string]));
			return { user: new User(true), ui: "en" };
		},
	},
} as unknown as Application;

const response = () =>
	({ statusCode: 200, setHeader: () => {}, end: () => {}, send: () => {} }) as unknown as ApiResponse;

describe("buildMiddleware, for two concurrent requests to one command", () => {
	test.each([
		["the catalog read gate", Command.create({ path: "test/gated", kind: ResponseKind.json, do: () => null })],
		[
			"the sign-in check",
			Command.create({
				path: "test/signed-in",
				kind: ResponseKind.json,
				middlewares: [new AuthorizeMiddleware()],
				do: () => null,
			}),
		],
	])("runs each request's own final step behind %s", async (_, command) => {
		const served: string[] = [];
		const request = (id: string) => {
			const ownStep = new ApiMiddleware(async (req) => {
				served.push(`${id}'s step served ${req.query.id}`);
			});
			const req = { headers: {}, query: { id, catalogName: "A" } } as unknown as ApiRequest;
			return buildMiddleware(app, {} as CommandTree, command.middlewares, ownStep).Process(req, response());
		};

		await Promise.all([request("first"), request("second")]);

		expect(served.sort()).toEqual(["first's step served first", "second's step served second"]);
	});
});

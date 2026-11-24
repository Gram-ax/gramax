import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";

export default abstract class Middleware {
	protected _app = {} as Application;
	protected _commands = {} as CommandTree;
	protected _next: Middleware = null;
	/** Absent on a middleware that serves a page route rather than a command. */
	protected _commandPath?: string;

	SetNext(next: Middleware): Middleware {
		this._next = next;
		return this;
	}

	forCommand(path: string) {
		this._commandPath = path;
		return this;
	}

	init({ app, commands }: { app: Application; commands: CommandTree }) {
		this._app = app;
		this._commands = commands;
		return this;
	}

	abstract Process(req: ApiRequest, res: ApiResponse): Promise<void>;
}

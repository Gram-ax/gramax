import type ApiResponse from "@core/Api/ApiResponse";

const isPlainObject = (value: unknown) =>
	typeof value === "object" &&
	value !== null &&
	(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype);

export default class DocportalApiResponse implements ApiResponse {
	statusCode: number;
	headers: { [key: string]: string };
	get ok() {
		return this.statusCode >= 200 && this.statusCode < 300;
	}
	body: BodyInit;

	private _markEnded: () => void;
	/** Settles when something has called `end()`: the answer is complete, whatever the middlewares still wait for. */
	readonly ended = new Promise<void>((resolve) => {
		this._markEnded = resolve;
	});

	constructor(readonly res: Response) {
		this.statusCode = res.status;
		this.headers = Object.fromEntries(res.headers);
	}

	redirect = (href: string) => {
		this.statusCode = 307;
		this.setHeader("Location", href);
	};

	arrayBuffer = () => Promise.resolve(new Uint8Array());

	// Next's `res.send` answers a plain object as JSON, and the shared middlewares and auth providers send objects.
	send = (body: unknown) => {
		this.body = isPlainObject(body) ? JSON.stringify(body) : (body as BodyInit);
	};

	end = () => this._markEnded();

	getHeader(name: string) {
		return this.headers[name];
	}

	setHeader(name: string, value: string): void {
		this.headers[name] = value;
	}

	mergeInto(response: Response): Response {
		const setCookie = this.headers["Set-Cookie"];
		if (!setCookie) return response;

		const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
		const newHeaders = new Headers(response.headers);
		for (const cookie of cookies) {
			newHeaders.append("Set-Cookie", cookie);
		}

		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers: newHeaders,
		});
	}

	getBunResponse(): Response {
		// `Headers` joins an array of cookies into one comma-separated `Set-Cookie`, and a browser keeps only the first.
		const { "Set-Cookie": _, ...headers } = this.headers;
		return this.mergeInto(new Response(this.body, { status: this.statusCode, headers }));
	}
}

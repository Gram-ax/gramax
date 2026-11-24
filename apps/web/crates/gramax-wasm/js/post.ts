/**
 *
 * REFERENCE: https://github.com/petersalomonsen/wasm-git
 *
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck

import { buildHttpError, toTransportError, type XhrBody } from "./httpError";
import { ptr2bytes, ptr2str, str2ptr } from "./utils";

self.ptr2str = ptr2str;
self.ptr2bytes = ptr2bytes;
self.str2ptr = str2ptr;

// Memory grows at runtime: read `wasmMemory.buffer` on every access, `Module.HEAPU8` keeps the pre-growth view
// in pthreads, and `Module.wasmMemory` is undefined there.

self.emscriptenhttpconnections = {};

const broadcast = new BroadcastChannel("pthreads-broadcast");

const setLastHttpError = async (status: number, body: string) => {
	self.wasm = { wasmMemory, _rfree: Module._rfree, _ralloc: Module._ralloc };

	const fn = Module["_set_last_http_error"];
	const [bodyLen, bodyPtr] = await str2ptr(body);
	await fn(status, bodyPtr, bodyLen);
};

/** Returns the error status recorded for this response, or 0 when it was not an error. */
const trySetLastHttpError = async (status: number, body: XhrBody, url?: string): Promise<number> => {
	const error = buildHttpError(status, body, url);
	if (!error) return 0;

	try {
		await setLastHttpError(error.status, error.body);
	} catch (err) {
		console.error("failed to set last http error", err);
	}

	return error.status;
};

broadcast.addEventListener("message", (ev) => {
	if (ev.data.type === "cancel") {
		if (self.cancelToken === ev.data.id && Date.now() - ev.data.date < 1000) {
			Object.values(self.emscriptenhttpconnections).forEach((connection) => {
				connection?.abortController?.abort();
			});
		}
	}
});

const getStore = (key: number) => {
	self.wasm = { wasmMemory, _rfree: Module._rfree, _ralloc: Module._ralloc };

	const ptr = Module["_get_store"](key);
	const str = ptr2str(ptr);
	return str?.buf;
};

Object.assign(Module, {
	em_lfs_http_init: (url, buffersize, method, access_token) => {
		const connId = parseInt(Math.random() * 1000000);

		if (!method) method = "GET";

		const xhr = new XMLHttpRequest();
		const abortController = new AbortController();

		const proxy = getStore(1);
		const token = getStore(2);
		const gitServerUsername = getStore(3) || "oauth2";
		const protocol = getStore(4);

		url = proxy && proxy !== "null" ? proxy + url.replace(/https?:\/\//, `/`) : url;
		xhr.open(method, url, true);

		const headers = {
			"Content-Type": "application/vnd.git-lfs+json; charset=utf-8",
			Accept: "application/vnd.git-lfs+json",
			"User-Agent": "gx-lfs/0.0.0",
		};

		if (token) headers["x-private-token"] = token;
		if (gitServerUsername) headers["x-git-username"] = gitServerUsername;
		if (protocol) headers["x-protocol"] = protocol;

		xhr.responseType = "arraybuffer";
		xhr.withCredentials = true;

		self.emscriptenhttpconnections[connId] = {
			xhr: xhr,
			url: url,
			headers,
			abortController: abortController,
			resultbufferpointer: 0,
			buffersize: buffersize,
		};

		return connId;
	},

	em_lfs_http_set_header: (connId, header, value) => {
		const connection = self.emscriptenhttpconnections[connId];
		connection.headers[header] = value;
	},

	em_lfs_http_send: (connId, body): Promise<number> => {
		const result = new Promise((resolve) => {
			const connection = self.emscriptenhttpconnections[connId];

			if (!connection) return resolve(-1);
			const xhr = connection.xhr;
			const url = connection.url;

			for (const [header, value] of Object.entries(connection.headers)) {
				xhr.setRequestHeader(header, value);
			}

			xhr.onload = async () => {
				const errStatus = await trySetLastHttpError(xhr.status, xhr.response, url);
				resolve(errStatus ? toTransportError(errStatus) : connId);
			};
			xhr.onerror = async () => {
				const errStatus = await trySetLastHttpError(xhr.status, xhr.response, url);
				resolve(toTransportError(errStatus));
			};
			xhr.onabort = () => {
				resolve(-999);
			};
			xhr.send(body);
		});
		return result;
	},

	em_git_http_init: async (url, buffersize, method, headers) => {
		const result = new Promise((resolve) => {
			const connId = parseInt(Math.random() * 1000000);

			if (!method) method = "GET";

			const proxy = getStore(1);
			const token = getStore(2);
			const gitServerUsername = getStore(3) || "git";
			const protocol = getStore(4);

			const xhr = new XMLHttpRequest();
			const abortController = new AbortController();
			url = proxy && proxy !== "null" ? proxy + url.replace(/https?:\/\//, `/`) : url;
			xhr.open(method, url, true);
			xhr.responseType = "arraybuffer";
			xhr.withCredentials = true;
			if (token) xhr.setRequestHeader("x-private-token", token);
			if (gitServerUsername) xhr.setRequestHeader("x-git-username", gitServerUsername);
			if (protocol) xhr.setRequestHeader("x-protocol", protocol);

			self.emscriptenhttpconnections[connId] = {
				xhr: xhr,
				url: url,
				abortController: abortController,
				resultbufferpointer: 0,
				buffersize: buffersize,
			};

			if (headers) Object.keys(headers).forEach((header) => xhr.setRequestHeader(header, headers[header]));

			let lastProgressTime = Date.now();
			let speed = 0;
			let lastProgress = 0;

			xhr.onprogress = (ev) => {
				const now = Date.now();
				if (now - lastProgressTime > 1000) {
					speed = ev.loaded - lastProgress;
					lastProgress = ev.loaded;
					lastProgressTime = now;

					self.postMessage({
						type: "remote-progress",
						progress: {
							type: "download",
							data: {
								id: self.cancelToken,
								bytes: ev.loaded,
								downloadSpeedBytes: speed,
							},
						},
					});
				}
			};

			abortController.signal.addEventListener("abort", () => {
				xhr.abort();
			});

			if (method === "GET") {
				xhr.onload = async () => {
					await trySetLastHttpError(xhr.status, xhr.response);
					resolve(connId);
				};
				xhr.onerror = async () => {
					await trySetLastHttpError(xhr.status, xhr.response, url);
					resolve(connId);
				};
				xhr.onabort = () => {
					resolve(connId);
				};
				xhr.send();
			} else {
				resolve(connId);
			}
		});
		return result;
	},

	em_http_write: (connectionNo, buffer, length) => {
		const connection = self.emscriptenhttpconnections[connectionNo];
		const buf = new Uint8Array(wasmMemory.buffer, buffer, length).slice(0);
		if (!connection.content) {
			connection.content = buf;
		} else {
			const content = new Uint8Array(connection.content.length + buf.length);
			content.set(connection.content);
			content.set(buf, connection.content.length);
			connection.content = content;
		}
	},

	em_http_read: (connectionNo, buffer, buffersize) => {
		function handleResponse(buffer, buffersize) {
			const connection = self.emscriptenhttpconnections[connectionNo];

			if (!connection?.xhr?.response?.byteLength || connection.xhr.response.byteLength === 0) {
				return 0;
			}

			let bytes_read = connection.xhr.response.byteLength - connection.resultbufferpointer;
			if (bytes_read > buffersize) {
				bytes_read = buffersize;
			}
			const responseChunk = new Uint8Array(connection.xhr.response, connection.resultbufferpointer, bytes_read);
			writeArrayToMemory(responseChunk, buffer);
			connection.resultbufferpointer += bytes_read;
			return bytes_read;
		}

		const result = new Promise((resolve) => {
			const connection = self.emscriptenhttpconnections[connectionNo];
			if (connection.content) {
				connection.xhr.onload = async () => {
					const errStatus = await trySetLastHttpError(
						connection.xhr.status,
						connection.xhr.response,
						connection.url,
					);
					resolve(errStatus ? toTransportError(errStatus) : handleResponse(buffer, buffersize));
				};
				connection.xhr.onabort = () => {
					resolve(-999);
				};
				connection.xhr.onerror = async () => {
					const errStatus = await trySetLastHttpError(
						connection.xhr.status,
						connection.xhr.response,
						connection.url,
					);
					resolve(toTransportError(errStatus));
				};
				connection.xhr.send(connection.content.buffer);
				connection.content = null;
			} else {
				resolve(handleResponse(buffer, buffersize));
			}
		});

		return result;
	},

	em_http_free: (connectionNo) => {
		delete self.emscriptenhttpconnections[connectionNo];
	},
});

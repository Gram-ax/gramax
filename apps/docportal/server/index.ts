import getApp from "@app/node/app";
import getCommands from "@app/node/commands";
import { validateCookieSecret } from "@ext/cookie/validateCookieSecret";
import subscribeServerToGesEvents from "@ext/enterprise/events/subscribeServerToGesEvents";
import { MEDIA_IDLE_SECONDS } from "@ext/media/stream";
import isProduction from "../../../scripts/isProduction.mjs";
import api, { isVideoDownloadRequest, isVideoTicketRequest } from "./handlers/api";
import auth from "./handlers/auth";
import clientAssets from "./handlers/clientAssets";
import health from "./handlers/health";
import media, { isMediaRequest } from "./handlers/media";
import metrics from "./handlers/metrics";
import page from "./handlers/page";
import publicApi from "./handlers/publicApi";
import seo from "./handlers/seo";
import DocportalApiRequest from "./logic/DocportalApiRequest";
import DocportalApiResponse from "./logic/DocportalApiResponse";
import ServerContext from "./types/ServerContext";
import { applyBasePath } from "./utils/basePath";
import gzip from "./utils/gzip";
import parseRequestBody from "./utils/parseRequestBody";

validateCookieSecret(process.env.COOKIE_SECRET);

// A download of a video waits silent while the portal's git pulls it; the longest idle timeout Bun takes.
const VIDEO_DOWNLOAD_IDLE_SECONDS = 255;

const server = Bun.serve({
	port: Number(process.env.PORT ?? 3000),
	idleTimeout: 30,
	// Left undefined, Bun reads NODE_ENV of the process, empty in the image, and answers an error with its debug page.
	development: isProduction() ? false : { hmr: true },
	async fetch(req, server) {
		const app = await getApp();
		const url = new URL(req.url);
		const redirect = applyBasePath(url);
		if (redirect) return redirect;
		if (isVideoDownloadRequest(url)) server.timeout(req, VIDEO_DOWNLOAD_IDLE_SECONDS);
		else if (isMediaRequest(url) || isVideoTicketRequest(url)) server.timeout(req, MEDIA_IDLE_SECONDS);
		const ctx = new ServerContext(
			url,
			new DocportalApiRequest(req, await parseRequestBody(req), server.requestIP(req)?.address ?? null),
			new DocportalApiResponse(new Response()),
			app,
			getCommands(app),
		);

		for (const handler of [seo, metrics, publicApi, auth, health, media, clientAssets, api, page]) {
			const response = await handler(ctx);
			if (response) return gzip(req, response);
		}

		return new Response("Not Found", { status: 404 });
	},
});

// The app is built lazily by the first request; building it now lets `readiness` turn healthy without waiting for one.
void getApp()
	.then((app) => subscribeServerToGesEvents(app, process.env.GES_EVENTS_TOKEN))
	.catch((error) => console.error("Failed to start the application:", error));

console.log(`Server started at http://localhost:${server.port}`);

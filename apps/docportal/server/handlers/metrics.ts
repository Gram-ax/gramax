import promClient, { Counter, Histogram, Registry } from "prom-client";
import type ServerContext from "../types/ServerContext";

// The names and labels are the ones the portal has always exposed: dashboards and alerts of an installation are written against them.
const registry = new Registry();
promClient.collectDefaultMetrics({ register: registry, gcDurationBuckets: [0.1, 0.2, 0.3] });
registry.removeSingleMetric("nodejs_version_info");

const httpRequestCounter = new Counter({
	name: "api_http_requests_total",
	help: "Total number of HTTP requests",
	labelNames: ["method"],
	registers: [registry],
});

const httpRequestDurationHistogram = new Histogram({
	name: "api_http_request_duration_seconds",
	help: "Duration of HTTP requests in seconds",
	labelNames: ["method"],
	buckets: [0.1, 0.5, 1, 3, 5, 10],
	registers: [registry],
});

const httpRequestErrorCounter = new Counter({
	name: "api_http_request_errors_total",
	help: "Total number of HTTP request errors",
	labelNames: ["errorType"],
	registers: [registry],
});

const METRICS_PATH = "/api/metrics";

const metrics = async ({ path, req }: ServerContext) => {
	if (path.pathname !== METRICS_PATH) return;

	const method = req.method ?? "GET";
	const startTime = Date.now();
	httpRequestCounter.labels(method).inc();

	try {
		return new Response(await registry.metrics(), { headers: { "Content-Type": registry.contentType } });
	} catch {
		httpRequestErrorCounter.labels("errorInMetrics").inc();
		return new Response("Metrics are not available", { status: 500 });
	} finally {
		httpRequestDurationHistogram.labels(method).observe((Date.now() - startTime) / 1000);
	}
};

export default metrics;

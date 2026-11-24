use std::path::PathBuf;

use axum::extract::Request;
use axum::http::header;
use axum::http::HeaderValue;
use axum::response::Response;
use axum::routing::get;
use axum::Router;

use axum::middleware;
use axum::middleware::Next;

use axum_extra::response::JavaScript;
use mime::Mime;
use tower_http::services::ServeDir;
use tower_http::services::ServeFile;

use tracing::*;

use crate::metrics::layers::Metrics;

pub fn serve_static_assets(dir: PathBuf, fallback: Option<PathBuf>, metrics: Metrics) -> Router {
	let env = static_prepare_env()
		.inspect_err(|err| error!("static env gen err: {:#?}; /env.js will not be available", err))
		.unwrap_or_default();

	Router::new()
		.merge(serve_dir(dir, fallback))
		.route("/env.js", get(async move || JavaScript(env)))
		.layer(middleware::from_fn(set_headers))
		.layer(middleware::from_fn(javascript_as_application))
		.layer(middleware::from_fn_with_state(metrics, crate::metrics::layers::static_assets_metrics))
}

fn serve_dir(dir: PathBuf, fallback: Option<PathBuf>) -> Router {
	let serve_file = fallback.map(|f| ServeFile::new(dir.join(f)).precompressed_br().precompressed_gzip());
	let serve_dir = ServeDir::new(&dir).precompressed_gzip().precompressed_br();

	let router = Router::new();

	match serve_file {
		Some(serve_file) => router.fallback_service(serve_dir.fallback(serve_file)),
		None => router.fallback_service(serve_dir),
	}
}

fn static_prepare_env() -> Result<Vec<u8>, std::io::Error> {
	let script = include_str!(concat!(env!("OUT_DIR"), "/static_env.js"));
	let generated = std::process::Command::new("bun").arg("-p").arg(script).output()?;

	if !generated.status.success() {
		error!("failed to generate env.js: {}", String::from_utf8_lossy(&generated.stderr));
		return Err(std::io::Error::other("failed to generate env.js"));
	}

	debug!("generated env.js:\n{}", String::from_utf8_lossy(&generated.stderr));
	Ok(generated.stderr)
}

async fn set_headers(req: Request, next: Next) -> Response {
	let must_revalidate_cache = req.uri().path().matches('/').take(2).count() <= 1 && req.uri().path().matches("favicon.ico").next().is_none();

	let mut response = next.run(req).await;

	let headers = response.headers_mut();

	headers.insert("cross-origin-embedder-policy", HeaderValue::from_static("require-corp"));
	headers.insert("cross-origin-opener-policy", HeaderValue::from_static("same-origin"));
	headers.insert("access-control-allow-private-network", HeaderValue::from_static("true"));

	if must_revalidate_cache {
		let val = HeaderValue::from_static("no-cache, must-revalidate, max-age=0");
		headers.insert("cache-control", val);
		headers.insert("Vary", HeaderValue::from_static("*"));
	} else {
		headers.insert("cache-control", HeaderValue::from_static("public, max-age=2592000, immutable"));
		headers.insert(header::VARY, HeaderValue::from_static("Accept-Encoding"));
	}

	response
}

/// mime_guess types js as `text/javascript`, but the proxy compresses by type and knows only `application/javascript`.
async fn javascript_as_application(req: Request, next: Next) -> Response {
	let mut response = next.run(req).await;
	let headers = response.headers_mut();

	let content_type = headers
		.get(header::CONTENT_TYPE)
		.and_then(|v| v.to_str().ok())
		.and_then(|v| v.parse::<Mime>().ok());
	if let Some(content_type) = content_type.as_ref().and_then(as_application_javascript) {
		headers.insert(header::CONTENT_TYPE, content_type);
	}

	response
}

fn as_application_javascript(mime: &Mime) -> Option<HeaderValue> {
	if mime.essence_str() != mime::TEXT_JAVASCRIPT.essence_str() {
		return None;
	}

	let params: String = mime.params().map(|(name, value)| format!("; {name}={value}")).collect();
	HeaderValue::from_str(&format!("{}{params}", mime::APPLICATION_JAVASCRIPT.essence_str())).ok()
}

#[cfg(test)]
mod tests {
	use axum::body::Body;
	use tower::ServiceExt;

	use super::*;

	fn app(dir: &std::path::Path) -> Router {
		serve_dir(dir.to_path_buf(), Some("index.html".into()))
			.layer(middleware::from_fn(set_headers))
			.layer(middleware::from_fn(javascript_as_application))
	}

	fn get(path: &str, accept_encoding: &str) -> Request {
		Request::get(path)
			.header(header::ACCEPT_ENCODING, accept_encoding)
			.body(Body::empty())
			.unwrap()
	}

	fn header_of(res: &Response, name: header::HeaderName) -> &str {
		res.headers().get(name).map(|v| v.to_str().unwrap()).unwrap_or_default()
	}

	fn assets_dir() -> tempfile::TempDir {
		let dir = tempfile::tempdir().unwrap();
		std::fs::create_dir(dir.path().join("assets")).unwrap();
		std::fs::write(dir.path().join("index.html"), "<html></html>").unwrap();
		std::fs::write(dir.path().join("assets/index.js"), "console.log(1)").unwrap();
		std::fs::write(dir.path().join("assets/index.js.br"), "brotli").unwrap();
		dir
	}

	#[tokio::test]
	async fn precompressed_js_is_served_as_application_javascript() {
		let dir = assets_dir();

		let res = app(dir.path()).oneshot(get("/assets/index.js", "gzip, br")).await.unwrap();

		assert_eq!(header_of(&res, header::CONTENT_TYPE), "application/javascript");
		assert_eq!(header_of(&res, header::CONTENT_ENCODING), "br");
		assert_eq!(header_of(&res, header::VARY), "Accept-Encoding");
	}

	#[tokio::test]
	async fn js_without_brotli_support_is_served_raw_with_vary() {
		let dir = assets_dir();

		let res = app(dir.path()).oneshot(get("/assets/index.js", "gzip")).await.unwrap();

		assert_eq!(header_of(&res, header::CONTENT_TYPE), "application/javascript");
		assert_eq!(header_of(&res, header::CONTENT_ENCODING), "");
		assert_eq!(header_of(&res, header::VARY), "Accept-Encoding");
	}

	#[tokio::test]
	async fn missing_js_falls_back_to_html_without_being_retyped() {
		let dir = assets_dir();

		let res = app(dir.path()).oneshot(get("/assets/missing.js", "br")).await.unwrap();

		assert!(header_of(&res, header::CONTENT_TYPE).starts_with("text/html"));
	}

	#[test]
	fn javascript_parameters_survive_the_retype() {
		let retyped = |mime: &str| as_application_javascript(&mime.parse().unwrap()).map(|v| v.to_str().unwrap().to_string());

		assert_eq!(retyped("text/javascript").as_deref(), Some("application/javascript"));
		assert_eq!(
			retyped("text/javascript; charset=utf-8").as_deref(),
			Some("application/javascript; charset=utf-8")
		);
		assert_eq!(retyped("text/css"), None);
		assert_eq!(retyped("application/javascript"), None);
	}
}

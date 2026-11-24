//! `gx-media://` — the player's requests for video bytes, carried to the app's JS and back.
//!
//! The media module that answers them (LFS batch, `Range`, the window cache) is the TS one every other host runs;
//! this side knows neither LFS nor `Range`. A request goes to the JS of the webview that made it as
//! `{id, method, url, headers}`, and its answer comes back as `{id, status, headers}` plus the body as raw IPC bytes.

use std::collections::HashMap;
use std::sync::atomic::AtomicU64;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::sync::Mutex;

use serde::Deserialize;
use serde::Serialize;
use tauri::command;
use tauri::http::Request;
use tauri::http::Response;
use tauri::ipc::Channel;
use tauri::ipc::InvokeBody;
use tauri::Runtime;
use tauri::State;
use tauri::Webview;

use crate::AttachHeaders;

pub const SCHEME: &str = "gx-media";

const RESPONSE_HEADER: &str = "x-media-response";

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct MediaRequest {
	pub id: u64,
	pub method: String,
	pub url: String,
	pub headers: Vec<(String, String)>,
}

#[derive(Deserialize, Debug)]
pub struct MediaResponse {
	pub id: u64,
	pub status: u16,
	pub headers: Vec<(String, String)>,
}

pub type Respond = Box<dyn FnOnce(Response<Vec<u8>>) + Send>;

/// Hands a request to a webview's JS; `false` when it can no longer be reached.
pub type Forward = Box<dyn Fn(MediaRequest) -> bool + Send + Sync>;

#[derive(Default)]
pub struct MediaBridge {
	next_id: AtomicU64,
	listeners: Mutex<HashMap<String, Arc<Forward>>>,
	pending: Mutex<HashMap<(String, u64), Respond>>,
}

// CORS headers: the page fetches `<ticket>/status` from its own origin; `<video>` itself needs none.
fn plain(status: u16) -> Response<Vec<u8>> {
	Response::builder().status(status).attach_headers().body(vec![]).unwrap()
}

impl MediaBridge {
	/// Requests of `webview` go to `forward` from now on. A webview that listens again was reloaded, so what it was
	/// asked before will never be answered.
	pub fn listen(&self, webview: &str, forward: Forward) {
		self.listeners.lock().unwrap().insert(webview.to_string(), Arc::new(forward));
		self.refuse_pending(webview);
	}

	/// For a webview that is gone: nothing listens for it and nothing it was asked stays pending.
	pub fn forget(&self, webview: &str) {
		self.listeners.lock().unwrap().remove(webview);
		self.refuse_pending(webview);
	}

	fn refuse_pending(&self, webview: &str) {
		let stale: Vec<Respond> = {
			let mut pending = self.pending.lock().unwrap();
			let keys: Vec<(String, u64)> = pending.keys().filter(|(asked, _)| asked == webview).cloned().collect();
			keys.iter().filter_map(|key| pending.remove(key)).collect()
		};
		for respond in stale {
			respond(plain(503));
		}
	}

	pub fn forward(&self, webview: &str, request: Request<Vec<u8>>, respond: Respond) {
		let id = self.next_id.fetch_add(1, Ordering::Relaxed);
		let message = MediaRequest {
			id,
			method: request.method().to_string(),
			url: request.uri().to_string(),
			headers: request
				.headers()
				.iter()
				.filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_string())))
				.collect(),
		};

		// Registered before the request leaves: its answer may come back before `forward` returns.
		let key = (webview.to_string(), id);
		self.pending.lock().unwrap().insert(key.clone(), respond);
		// Called with no lock held: a callback that panics would poison it for every later video request.
		let listener = self.listeners.lock().unwrap().get(webview).cloned();
		if listener.is_some_and(|forward| forward(message)) {
			return;
		}
		let unsent = self.pending.lock().unwrap().remove(&key);
		if let Some(respond) = unsent {
			respond(plain(503));
		}
	}

	/// Answers request `response.id` of `webview`; a request is answered only by the webview that was asked.
	pub fn respond(&self, webview: &str, response: MediaResponse, body: Vec<u8>) -> Result<(), String> {
		let respond = self
			.pending
			.lock()
			.unwrap()
			.remove(&(webview.to_string(), response.id))
			.ok_or_else(|| format!("no media request {}", response.id))?;

		let mut builder = Response::builder().status(response.status).attach_headers();
		for (name, value) in &response.headers {
			builder = builder.header(name, value);
		}
		match builder.body(body) {
			Ok(answer) => {
				respond(answer);
				Ok(())
			}
			Err(err) => {
				respond(plain(500));
				Err(err.to_string())
			}
		}
	}
}

#[command]
pub(crate) fn media_listen<R: Runtime>(webview: Webview<R>, bridge: State<'_, MediaBridge>, channel: Channel<MediaRequest>) {
	bridge.listen(webview.label(), Box::new(move |request| channel.send(request).is_ok()));
}

#[command]
pub(crate) fn media_respond<R: Runtime>(webview: Webview<R>, request: tauri::ipc::Request<'_>, bridge: State<'_, MediaBridge>) -> Result<(), String> {
	let head = request
		.headers()
		.get(RESPONSE_HEADER)
		.and_then(|value| value.to_str().ok())
		.and_then(|value| urlencoding::decode(value).ok())
		.ok_or_else(|| format!("{RESPONSE_HEADER} is missing"))?;
	let response: MediaResponse = serde_json::from_str(&head).map_err(|err| err.to_string())?;

	match body_bytes(request.body()) {
		Some(body) => bridge.respond(webview.label(), response, body),
		None => {
			bridge.respond(
				webview.label(),
				MediaResponse {
					status: 500,
					headers: vec![],
					..response
				},
				vec![],
			)?;
			Err("media response body must be bytes".into())
		}
	}
}

// The postMessage fallback of Tauri's IPC delivers bytes as a JSON array of numbers.
fn body_bytes(body: &InvokeBody) -> Option<Vec<u8>> {
	match body {
		InvokeBody::Raw(bytes) => Some(bytes.clone()),
		InvokeBody::Json(value) => serde_json::from_value(value.clone()).ok(),
	}
}

#[cfg(test)]
mod tests {
	use std::panic::catch_unwind;
	use std::panic::AssertUnwindSafe;
	use std::sync::Arc;

	use super::*;

	type Answers = Arc<Mutex<Vec<Response<Vec<u8>>>>>;

	fn bridge_with_js(webview: &str) -> (MediaBridge, Arc<Mutex<Vec<MediaRequest>>>) {
		let bridge = MediaBridge::default();
		let received = Arc::new(Mutex::new(Vec::new()));
		let sink = received.clone();
		bridge.listen(
			webview,
			Box::new(move |request| {
				sink.lock().unwrap().push(request);
				true
			}),
		);
		(bridge, received)
	}

	fn collect(answers: &Answers) -> Respond {
		let answers = answers.clone();
		Box::new(move |response| answers.lock().unwrap().push(response))
	}

	fn player_request(range: &str) -> Request<Vec<u8>> {
		Request::builder()
			.method("GET")
			.uri("gx-media://localhost/v/abc.def")
			.header("range", range)
			.header("accept", "*/*")
			.body(vec![])
			.unwrap()
	}

	#[test]
	fn hands_the_request_to_js_with_its_range() {
		let (bridge, received) = bridge_with_js("main");
		let answers = Answers::default();

		bridge.forward("main", player_request("bytes=100-199"), collect(&answers));

		let received = received.lock().unwrap();
		assert_eq!(received.len(), 1);
		assert_eq!(received[0].method, "GET");
		assert_eq!(received[0].url, "gx-media://localhost/v/abc.def");
		assert!(received[0].headers.contains(&("range".into(), "bytes=100-199".into())));
		assert!(received[0].headers.contains(&("accept".into(), "*/*".into())));
		assert!(answers.lock().unwrap().is_empty(), "the player waits for the JS answer");
	}

	#[test]
	fn gives_the_player_what_js_answered() {
		let (bridge, received) = bridge_with_js("main");
		let answers = Answers::default();
		bridge.forward("main", player_request("bytes=100-199"), collect(&answers));
		let id = received.lock().unwrap()[0].id;

		let body: Vec<u8> = (100..200).map(|byte| byte as u8).collect();
		let head = MediaResponse {
			id,
			status: 206,
			headers: vec![
				("content-range".into(), "bytes 100-199/1000".into()),
				("content-length".into(), "100".into()),
				("content-type".into(), "video/mp4".into()),
			],
		};
		bridge.respond("main", head, body.clone()).unwrap();

		let answers = answers.lock().unwrap();
		assert_eq!(answers.len(), 1);
		let answer = &answers[0];
		assert_eq!(answer.status(), 206);
		assert_eq!(answer.headers()["content-range"], "bytes 100-199/1000");
		assert_eq!(answer.headers()["content-type"], "video/mp4");
		assert_eq!(answer.headers()["access-control-allow-origin"], "*");
		assert_eq!(answer.body(), &body);
	}

	#[test]
	fn keeps_concurrent_requests_apart() {
		let (bridge, received) = bridge_with_js("main");
		let first = Answers::default();
		let second = Answers::default();
		bridge.forward("main", player_request("bytes=0-1"), collect(&first));
		bridge.forward("main", player_request("bytes=2-3"), collect(&second));
		let ids: Vec<u64> = received.lock().unwrap().iter().map(|request| request.id).collect();

		bridge
			.respond(
				"main",
				MediaResponse {
					id: ids[1],
					status: 206,
					headers: vec![],
				},
				vec![2, 3],
			)
			.unwrap();
		bridge
			.respond(
				"main",
				MediaResponse {
					id: ids[0],
					status: 206,
					headers: vec![],
				},
				vec![0, 1],
			)
			.unwrap();

		assert_eq!(first.lock().unwrap()[0].body(), &vec![0, 1]);
		assert_eq!(second.lock().unwrap()[0].body(), &vec![2, 3]);
		assert!(bridge
			.respond(
				"main",
				MediaResponse {
					id: ids[0],
					status: 206,
					headers: vec![]
				},
				vec![]
			)
			.is_err());
	}

	#[test]
	fn answers_503_when_the_webview_does_not_listen() {
		let (bridge, _) = bridge_with_js("main");
		let answers = Answers::default();

		bridge.forward("other", player_request("bytes=0-1"), collect(&answers));

		assert_eq!(answers.lock().unwrap()[0].status(), 503);
	}

	#[test]
	fn a_reloaded_webview_drops_what_it_was_asked() {
		let (bridge, _) = bridge_with_js("main");
		let answers = Answers::default();
		bridge.forward("main", player_request("bytes=0-1"), collect(&answers));

		bridge.listen("main", Box::new(|_| true));

		assert_eq!(answers.lock().unwrap()[0].status(), 503);
	}

	#[test]
	fn a_destroyed_webview_is_forgotten_with_what_it_was_asked() {
		let (bridge, received) = bridge_with_js("main");
		let pending = Answers::default();
		let late = Answers::default();
		bridge.forward("main", player_request("bytes=0-1"), collect(&pending));

		bridge.forget("main");
		bridge.forward("main", player_request("bytes=2-3"), collect(&late));

		assert_eq!(pending.lock().unwrap()[0].status(), 503);
		assert_eq!(late.lock().unwrap()[0].status(), 503);
		assert_eq!(received.lock().unwrap().len(), 1);
	}

	#[test]
	fn only_the_webview_that_was_asked_answers() {
		let (bridge, received) = bridge_with_js("main");
		let answers = Answers::default();
		bridge.forward("main", player_request("bytes=0-1"), collect(&answers));
		let answer = || MediaResponse {
			id: received.lock().unwrap()[0].id,
			status: 206,
			headers: vec![],
		};

		assert!(bridge.respond("other", answer(), vec![9, 9]).is_err());
		assert!(answers.lock().unwrap().is_empty());

		bridge.respond("main", answer(), vec![0, 1]).unwrap();
		assert_eq!(answers.lock().unwrap()[0].body(), &vec![0, 1]);
	}

	#[test]
	fn a_panicking_listener_leaves_the_bridge_working() {
		let bridge = MediaBridge::default();
		bridge.listen("main", Box::new(|_| panic!("the webview's channel is gone")));
		let answers = Answers::default();

		let forwarded = catch_unwind(AssertUnwindSafe(|| {
			bridge.forward("main", player_request("bytes=0-1"), collect(&answers))
		}));

		assert!(forwarded.is_err());
		bridge.forget("main");
		assert_eq!(answers.lock().unwrap()[0].status(), 503);
	}

	#[test]
	fn a_panicking_answer_leaves_the_bridge_working() {
		let (bridge, received) = bridge_with_js("main");

		let refused = catch_unwind(AssertUnwindSafe(|| {
			bridge.forward("other", player_request("bytes=0-1"), Box::new(|_| panic!("the player is gone")))
		}));

		assert!(refused.is_err());
		bridge.forward("main", player_request("bytes=0-1"), collect(&Answers::default()));
		assert_eq!(received.lock().unwrap().len(), 1);
	}

	#[test]
	fn takes_the_body_from_either_ipc_transport() {
		assert_eq!(body_bytes(&InvokeBody::Raw(vec![1, 2, 3])), Some(vec![1, 2, 3]));
		assert_eq!(body_bytes(&InvokeBody::Json(serde_json::json!([1, 2, 3]))), Some(vec![1, 2, 3]));
		assert_eq!(body_bytes(&InvokeBody::Json(serde_json::json!({ "not": "bytes" }))), None);
	}
}

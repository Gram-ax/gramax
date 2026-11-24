use std::collections::hash_map::Entry;
use std::collections::HashMap;
use std::path::Path;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::Mutex;
use std::sync::MutexGuard;
use std::sync::PoisonError;

use gramaxgit::commands::ErrorInfo;
use gramaxgit::prelude::RemoteProgressCallback;
use serde::Serialize;
use serde_json::Value;
use tauri::command;
use tauri::ipc::Channel;
use tauri::ipc::JavaScriptChannelId;
use tauri::Runtime;
use tauri::State;
use tauri::Webview;
use tauri_otel_context::OtelContext;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
pub enum HubEvent {
	Progress(Value),
	End { error: Option<Value> },
}

pub trait ProgressSink {
	fn send(&self, event: HubEvent);
}

impl ProgressSink for Channel<HubEvent> {
	fn send(&self, event: HubEvent) {
		_ = Channel::send(self, event);
	}
}

/// A webview label and the sink that delivers to that webview.
pub type Subscriber<S> = (String, S);

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunningOperation {
	pub id: usize,
	pub kind: &'static str,
	pub repo_path: PathBuf,
}

struct Running<S> {
	kind: &'static str,
	repo_path: PathBuf,
	last: Option<Value>,
	subscribers: Vec<Subscriber<S>>,
}

/// Calls in flight, keyed by the id of their cancel token, so that a reloaded window finds a call it no
/// longer holds and follows it to the end.
pub struct ProgressHub<S = Channel<HubEvent>>(Mutex<HashMap<usize, Running<S>>>);

impl<S> Default for ProgressHub<S> {
	fn default() -> Self {
		Self(Mutex::new(HashMap::new()))
	}
}

impl<S: ProgressSink> ProgressHub<S> {
	/// Registers the call for as long as the returned [`Call`] lives. A call without a subscriber or with
	/// a zero id is not registered, and neither is one whose id already belongs to a call in flight.
	pub fn begin(&self, id: usize, kind: &'static str, repo_path: &Path, subscriber: Option<Subscriber<S>>) -> Call<'_, S> {
		let registered = match (subscriber, self.lock().entry(id)) {
			(Some(subscriber), Entry::Vacant(entry)) if id != 0 => {
				entry.insert(Running {
					kind,
					repo_path: repo_path.to_owned(),
					last: None,
					subscribers: vec![subscriber],
				});
				Some(id)
			}
			_ => None,
		};

		Call {
			hub: self,
			id: registered,
			error: Some(serialize_error(&interrupted())),
		}
	}

	/// Subscribes a webview to a call in flight and hands it the last event at once. Subscribers of the
	/// same webview are replaced: after a reload their page is gone. `false` when the call is over.
	pub fn attach(&self, id: usize, (label, sink): Subscriber<S>) -> bool {
		let mut running = self.lock();
		let Some(operation) = running.get_mut(&id) else {
			return false;
		};

		operation.subscribers.retain(|(subscriber, _)| *subscriber != label);
		if let Some(last) = &operation.last {
			sink.send(HubEvent::Progress(last.clone()));
		}
		operation.subscribers.push((label, sink));
		true
	}

	pub fn running(&self) -> Vec<RunningOperation> {
		let running = self.lock();
		running
			.iter()
			.map(|(id, operation)| RunningOperation {
				id: *id,
				kind: operation.kind,
				repo_path: operation.repo_path.clone(),
			})
			.collect()
	}

	fn report(&self, id: usize, progress: Value) {
		let mut running = self.lock();
		let Some(operation) = running.get_mut(&id) else {
			return;
		};

		for (_, sink) in &operation.subscribers {
			sink.send(HubEvent::Progress(progress.clone()));
		}
		operation.last = Some(progress);
	}

	fn end(&self, id: usize, error: Option<Value>) {
		let Some(operation) = self.lock().remove(&id) else {
			return;
		};

		for (_, sink) in &operation.subscribers {
			sink.send(HubEvent::End { error: error.clone() });
		}
	}

	// A panic inside a sink must not take the table with it: `Call::drop` still has to end the call.
	fn lock(&self) -> MutexGuard<'_, HashMap<usize, Running<S>>> {
		self.0.lock().unwrap_or_else(PoisonError::into_inner)
	}
}

/// One call in flight. Dropping it ends the call for its subscribers; without [`Call::settle`] — a
/// panic unwinding through the command — they are told the call was interrupted.
pub struct Call<'h, S: ProgressSink> {
	hub: &'h ProgressHub<S>,
	id: Option<usize>,
	error: Option<Value>,
}

impl<S: ProgressSink> Call<'_, S> {
	pub fn report(&self, progress: Value) {
		if let Some(id) = self.id {
			self.hub.report(id, progress);
		}
	}

	pub fn callback(&self) -> RemoteProgressCallback<'_> {
		Rc::new(move |progress| {
			if let Ok(progress) = serde_json::to_value(progress) {
				self.report(progress);
			}
		})
	}

	pub fn settle<T, E: Serialize>(mut self, result: Result<T, E>) -> Result<T, E> {
		self.error = result.as_ref().err().map(serialize_error);
		result
	}
}

impl<S: ProgressSink> Drop for Call<'_, S> {
	fn drop(&mut self) {
		if let Some(id) = self.id {
			self.hub.end(id, self.error.take());
		}
	}
}

fn serialize_error<E: Serialize>(error: &E) -> Value {
	serde_json::to_value(error).unwrap_or_else(|err| serde_json::json!({ "message": err.to_string() }))
}

fn interrupted() -> ErrorInfo {
	ErrorInfo {
		subset: -1,
		class: None,
		code: None,
		message: "the operation was interrupted before it returned a result".into(),
	}
}

pub fn subscriber<R: Runtime>(webview: Webview<R>, on_progress: Option<JavaScriptChannelId>) -> Option<Subscriber<Channel<HubEvent>>> {
	on_progress.map(|channel| (webview.label().to_owned(), channel.channel_on(webview)))
}

#[command(async)]
pub(crate) fn running_operations(_otel: OtelContext, hub: State<'_, ProgressHub>) -> Vec<RunningOperation> {
	hub.running()
}

#[command(async)]
pub(crate) fn attach_operation<R: Runtime>(
	_otel: OtelContext,
	webview: Webview<R>,
	hub: State<'_, ProgressHub>,
	id: usize,
	on_progress: Channel<HubEvent>,
) -> bool {
	hub.attach(id, (webview.label().to_owned(), on_progress))
}

#[cfg(test)]
mod tests {
	use std::sync::mpsc;

	use serde_json::json;

	use super::*;

	type Sink = mpsc::Sender<HubEvent>;

	impl ProgressSink for Sink {
		fn send(&self, event: HubEvent) {
			_ = mpsc::Sender::send(self, event);
		}
	}

	fn subscriber(label: &str) -> (Subscriber<Sink>, mpsc::Receiver<HubEvent>) {
		let (sink, events) = mpsc::channel();
		((label.to_owned(), sink), events)
	}

	fn received(events: &mpsc::Receiver<HubEvent>) -> Vec<HubEvent> {
		events.try_iter().collect()
	}

	fn progress(step: u32) -> HubEvent {
		HubEvent::Progress(json!({ "step": step }))
	}

	fn operation(id: usize, kind: &'static str, repo_path: &str) -> RunningOperation {
		RunningOperation {
			id,
			kind,
			repo_path: repo_path.into(),
		}
	}

	fn connection_failed() -> ErrorInfo {
		ErrorInfo {
			subset: 1,
			class: Some(12),
			code: Some(1),
			message: "failed to connect".into(),
		}
	}

	const NO_ERROR: HubEvent = HubEvent::End { error: None };

	#[test]
	fn events_reach_every_subscriber() {
		let hub = ProgressHub::default();
		let (main, main_events) = subscriber("main");
		let (second, second_events) = subscriber("second");

		let call = hub.begin(7, "push", Path::new("/repo"), Some(main));
		assert!(hub.attach(7, second));
		call.report(json!({ "step": 1 }));
		call.report(json!({ "step": 2 }));

		assert_eq!(received(&main_events), vec![progress(1), progress(2)]);
		assert_eq!(received(&second_events), vec![progress(1), progress(2)]);
	}

	#[test]
	fn late_subscriber_gets_the_last_event_at_once() {
		let hub = ProgressHub::default();
		let (main, _main_events) = subscriber("main");
		let (late, late_events) = subscriber("late");

		let call = hub.begin(7, "push", Path::new("/repo"), Some(main));
		call.report(json!({ "step": 1 }));
		call.report(json!({ "step": 2 }));
		assert!(hub.attach(7, late));

		assert_eq!(received(&late_events), vec![progress(2)]);
	}

	#[test]
	fn subscriber_of_a_silent_call_gets_nothing_until_it_reports() {
		let hub = ProgressHub::default();
		let (main, _main_events) = subscriber("main");
		let (late, late_events) = subscriber("late");

		let _call = hub.begin(7, "push", Path::new("/repo"), Some(main));
		assert!(hub.attach(7, late));

		assert_eq!(received(&late_events), vec![]);
	}

	#[test]
	fn settled_call_ends_its_subscribers_and_leaves_the_table() {
		let hub = ProgressHub::default();
		let (main, main_events) = subscriber("main");

		let call = hub.begin(7, "push", Path::new("/repo"), Some(main));
		assert_eq!(hub.running(), vec![operation(7, "push", "/repo")]);
		assert_eq!(call.settle(Ok::<_, ErrorInfo>(5)).unwrap(), 5);

		assert_eq!(received(&main_events), vec![NO_ERROR]);
		assert_eq!(hub.running(), vec![]);
	}

	#[test]
	fn failed_call_ends_with_the_error_the_invoke_answers_with() {
		let hub = ProgressHub::default();
		let (main, main_events) = subscriber("main");

		let call = hub.begin(7, "push", Path::new("/repo"), Some(main));
		assert!(call.settle(Err::<(), _>(connection_failed())).is_err());

		let expected = json!({ "subset": 1, "class": 12, "code": 1, "message": "failed to connect" });
		assert_eq!(serde_json::to_value(connection_failed()).unwrap(), expected);
		assert_eq!(received(&main_events), vec![HubEvent::End { error: Some(expected) }]);
	}

	#[test]
	fn dropped_call_still_ends_and_says_it_was_interrupted() {
		let hub = ProgressHub::default();
		let (main, main_events) = subscriber("main");

		drop(hub.begin(7, "push", Path::new("/repo"), Some(main)));

		let events = received(&main_events);
		assert!(matches!(events.as_slice(), [HubEvent::End { error: Some(error) }] if error["subset"] == -1));
		assert_eq!(hub.running(), vec![]);
	}

	#[test]
	fn call_that_panics_still_ends() {
		let hub = ProgressHub::default();
		let (main, main_events) = subscriber("main");

		let panicked = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
			let _call = hub.begin(7, "push", Path::new("/repo"), Some(main));
			panic!("the command panicked");
		}));

		assert!(panicked.is_err());
		assert!(matches!(received(&main_events).as_slice(), [HubEvent::End { error: Some(_) }]));
		assert_eq!(hub.running(), vec![]);
	}

	#[test]
	fn second_attach_of_a_webview_replaces_its_first() {
		let hub = ProgressHub::default();
		let (before_reload, before_reload_events) = subscriber("main");
		let (after_reload, after_reload_events) = subscriber("main");
		let (other, other_events) = subscriber("other");

		let call = hub.begin(7, "push", Path::new("/repo"), Some(before_reload));
		assert!(hub.attach(7, other));
		assert!(hub.attach(7, after_reload));
		call.report(json!({ "step": 1 }));
		call.settle(Ok::<_, ErrorInfo>(())).unwrap();

		assert_eq!(received(&before_reload_events), vec![]);
		assert_eq!(received(&after_reload_events), vec![progress(1), NO_ERROR]);
		assert_eq!(received(&other_events), vec![progress(1), NO_ERROR]);
	}

	#[test]
	fn attach_to_an_unknown_call_is_refused() {
		let hub = ProgressHub::default();
		let (finished, finished_events) = subscriber("main");
		let (main, _main_events) = subscriber("main");
		let (unknown, _unknown_events) = subscriber("main");

		hub
			.begin(7, "push", Path::new("/repo"), Some(main))
			.settle(Ok::<_, ErrorInfo>(()))
			.unwrap();

		assert!(!hub.attach(7, finished));
		assert!(!hub.attach(8, unknown));
		assert_eq!(received(&finished_events), vec![]);
	}

	#[test]
	fn call_without_a_subscriber_or_with_a_zero_id_is_not_registered() {
		let hub = ProgressHub::default();
		let (main, main_events) = subscriber("main");

		let silent = hub.begin(7, "push", Path::new("/repo"), None);
		let never_cancelled = hub.begin(0, "push", Path::new("/repo"), Some(main));
		silent.report(json!({ "step": 1 }));
		never_cancelled.report(json!({ "step": 1 }));

		assert_eq!(hub.running(), vec![]);
		drop((silent, never_cancelled));
		assert_eq!(received(&main_events), vec![]);
	}

	#[test]
	fn call_under_an_id_in_flight_does_not_take_it_over() {
		let hub = ProgressHub::default();
		let (first, first_events) = subscriber("main");
		let (second, second_events) = subscriber("other");

		let first_call = hub.begin(7, "clone", Path::new("/first"), Some(first));
		let second_call = hub.begin(7, "recover", Path::new("/second"), Some(second));
		second_call.report(json!({ "step": 1 }));
		second_call.settle(Ok::<_, ErrorInfo>(())).unwrap();

		assert_eq!(hub.running(), vec![operation(7, "clone", "/first")]);
		first_call.report(json!({ "step": 2 }));
		assert_eq!(received(&first_events), vec![progress(2)]);
		assert_eq!(received(&second_events), vec![]);
	}

	#[test]
	fn events_serialize_as_javascript_reads_them() {
		assert_eq!(
			serde_json::to_value(progress(1)).unwrap(),
			json!({ "event": "progress", "data": { "step": 1 } })
		);
		assert_eq!(
			serde_json::to_value(NO_ERROR).unwrap(),
			json!({ "event": "end", "data": { "error": null } })
		);
		assert_eq!(
			serde_json::to_value(operation(7, "push", "/repo")).unwrap(),
			json!({ "id": 7, "kind": "push", "repoPath": "/repo" })
		);
	}
}

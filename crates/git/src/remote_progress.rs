use git2::*;
use std::cell::RefCell;
use std::fmt::Display;
use std::rc::Rc;
use std::time::Duration;

use crate::cancel_token::CancelToken;
use crate::creds::ActualCreds;
use crate::remote_callback::CreateRemoteCallbacks;
use crate::repo::Repo;
use crate::time_now;

pub type RemoteProgressCallback<'c> = Rc<dyn Fn(RemoteProgress) + 'c>;

pub(super) const CHUNK_TIME_SPAN: Duration = Duration::from_millis(500);

pub trait CreateRemoteTransferCallbacks<'c> {
	fn create_remote_transfer_callbacks(&'c self, cancel_token: CancelToken<'c>, on_progress: RemoteProgressCallback<'c>) -> RemoteCallbacks<'c>;
}

pub trait CreatePushProgressCallbacks<'c> {
	fn create_push_progress_callbacks(
		&'c self,
		tracker: &PushProgressTracker,
		cancel_token: CancelToken<'c>,
		on_progress: RemoteProgressCallback<'c>,
	) -> RemoteCallbacks<'c>;
}

/// Stage of a push, in the order the push goes through them.
#[derive(serde::Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum PushPhase {
	/// Uploading the LFS objects of the pushed commits, before libgit2 starts.
	Lfs,
	/// Agreeing with the remote on what has to be sent.
	Negotiating,
	/// Building the packfile locally.
	BuildingPack,
	/// Uploading the packfile.
	Uploading,
	/// The remote is talking back (hooks, checks, its own progress).
	RemoteMessages,
}

impl Display for PushPhase {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		match self {
			PushPhase::Lfs => write!(f, "lfs"),
			PushPhase::Negotiating => write!(f, "negotiating"),
			PushPhase::BuildingPack => write!(f, "building pack"),
			PushPhase::Uploading => write!(f, "uploading"),
			PushPhase::RemoteMessages => write!(f, "remote messages"),
		}
	}
}

#[derive(Default)]
struct PushProgressState {
	phase: Option<PushPhase>,
	last_emit: Duration,
	emitted_phase_end: bool,
	/// Time and sent bytes of the event the speed is measured from.
	speed_since: Option<(Duration, usize)>,
	speed: usize,
	/// The web transport keeps the pack in memory and sends it in one request once libgit2 reads the
	/// answer: what libgit2 counts while uploading is not sent yet. JS reports that request itself.
	buffers_pack: bool,
	pack_estimate: usize,
	lfs_sent: usize,
	lfs_total: usize,
	pack_sent: usize,
}

impl PushProgressState {
	/// Decides whether this raw callback tick becomes an event.
	///
	/// An event is emitted when the phase changes, on the last tick of a phase, and otherwise no more
	/// often than once per [`CHUNK_TIME_SPAN`].
	fn tick(&mut self, id: usize, phase: PushPhase, objects_handled: usize, total_objects: usize, bytes: usize) -> Option<RemoteProgress> {
		self.tick_at(crate::time_now(), id, phase, objects_handled, total_objects, bytes)
	}

	/// [`Self::tick`] with the clock reading passed in, so the throttling can be tested without sleeping.
	fn tick_at(
		&mut self,
		now: Duration,
		id: usize,
		phase: PushPhase,
		objects_handled: usize,
		total_objects: usize,
		bytes: usize,
	) -> Option<RemoteProgress> {
		match phase {
			// Not `max`: an object retried after a failure is sent again from its first byte.
			PushPhase::Lfs => self.lfs_sent = bytes,
			PushPhase::Uploading => self.pack_sent = self.pack_sent.max(bytes),
			_ => {}
		}

		// Over HTTP the remote answers only once it has the whole request, so its first message ends the
		// upload. libgit2 sends its last transfer report after that answer: it adds to the totals, but
		// must not bring the upload back.
		if self.phase.is_some_and(|current| phase < current) {
			return None;
		}

		let phase_changed = self.phase != Some(phase);

		let is_phase_end = total_objects > 0 && objects_handled >= total_objects;

		if !phase_changed && !(is_phase_end && !self.emitted_phase_end) && now.saturating_sub(self.last_emit) < CHUNK_TIME_SPAN {
			return None;
		}

		if phase_changed {
			tracing::debug!(target: "git:remote", "push phase -> {phase}");
		}

		self.phase = Some(phase);
		self.last_emit = now;
		self.emitted_phase_end = is_phase_end;

		let is_pack_sent = phase > PushPhase::Uploading || (phase == PushPhase::Uploading && is_phase_end && !self.buffers_pack);
		let sent_bytes = self.lfs_sent + if is_pack_sent || !self.buffers_pack { self.pack_sent } else { 0 };
		let total_bytes = if is_pack_sent {
			sent_bytes
		} else {
			self.lfs_total.max(self.lfs_sent) + self.pack_estimate.max(self.pack_sent)
		};
		// What libgit2 writes into a buffered pack is not sent yet, and the request JS reports counts no objects.
		let (objects_handled, total_objects) = if phase == PushPhase::Uploading && self.buffers_pack {
			(0, 0)
		} else {
			(objects_handled, total_objects)
		};

		// A phase change or a phase end comes right after another event, too close to it to measure over:
		// it repeats the last speed and leaves the window open for the next event.
		let (since, sent_then) = *self.speed_since.get_or_insert((now, sent_bytes));
		let elapsed = now.saturating_sub(since);
		if elapsed >= CHUNK_TIME_SPAN {
			self.speed = (sent_bytes.saturating_sub(sent_then) as f64 / elapsed.as_secs_f64()) as usize;
			self.speed_since = Some((now, sent_bytes));
		}

		Some(RemoteProgress::Push {
			id,
			phase,
			objects_handled,
			total_objects,
			bytes,
			upload_speed_bytes: self.speed,
			sent_bytes,
			total_bytes,
		})
	}
}

/// Shared state behind the push callbacks: it throttles the event stream and keeps the totals it logs
/// once the push is done.
#[derive(Clone)]
pub struct PushProgressTracker(Rc<RefCell<PushProgressState>>);

impl Default for PushProgressTracker {
	fn default() -> Self {
		Self(Rc::new(RefCell::new(PushProgressState {
			buffers_pack: cfg!(target_family = "wasm"),
			..Default::default()
		})))
	}
}

impl PushProgressTracker {
	pub fn new() -> Self {
		Self::default()
	}

	/// The expected size of the git pack, counted into `total_bytes` until the pack is sent.
	pub fn set_pack_estimate(&self, bytes: usize) {
		self.0.borrow_mut().pack_estimate = bytes;
	}

	/// LFS progress callback of a push: uploads become [`RemoteProgress::Push`] events of phase
	/// [`PushPhase::Lfs`], not [`RemoteProgress::Lfs`] ones.
	pub fn lfs_callback<'c>(&self, id: usize, on_progress: RemoteProgressCallback<'c>) -> Option<Box<git2_lfs::remote::OnProgress<'c>>> {
		use git2_lfs::remote::Progress;

		let state = self.0.clone();

		Some(Box::new(move |progress: Progress| {
			let (Progress::Upload(lfs) | Progress::Verify(lfs)) = progress else {
				return;
			};

			let event = {
				let mut state = state.borrow_mut();
				state.lfs_total = lfs.total_bytes;
				state.tick(id, PushPhase::Lfs, lfs.objects_handled, lfs.total_objects, lfs.bytes_handled)
			};

			if let Some(event) = event {
				on_progress(event);
			}
		}))
	}

	pub fn log_volume(&self) {
		let state = self.0.borrow();
		tracing::info!(
			target: "git:remote",
			sent_bytes = state.lfs_sent + state.pack_sent,
			total_bytes = state.lfs_total + state.pack_estimate,
			pack_estimate_bytes = state.pack_estimate,
			"push transfer finished"
		);
	}
}

#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "type", content = "data")]
pub enum TransferProgress {
	IndexingDeltas { indexed: usize, total: usize },
	ReceivingObjects { received: usize, indexed: usize, total: usize },
}

#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "type", content = "data")]
pub enum RemoteProgress {
	Sideband {
		id: usize,
		remote_text: String,
	},
	#[serde(rename_all = "camelCase")]
	ChunkedTransfer {
		id: usize,
		transfer: TransferProgress,
		bytes: usize,
		download_speed_bytes: usize,
	},
	Checkout {
		id: usize,
		checkouted: usize,
		total: usize,
	},
	#[serde(rename_all = "camelCase")]
	Push {
		id: usize,
		phase: PushPhase,
		objects_handled: usize,
		total_objects: usize,
		bytes: usize,
		/// Over the whole push, not the phase; 0 when unknown.
		upload_speed_bytes: usize,
		/// LFS bytes and pack bytes sent so far, counting the parts of files still in flight.
		sent_bytes: usize,
		/// LFS bytes to upload plus the pack estimate, never below `sent_bytes`; once the pack is sent,
		/// exactly `sent_bytes`. 0 when the push has nothing to send.
		total_bytes: usize,
	},
	Finish {
		id: usize,
		is_cancelled: bool,
	},
	#[serde(rename_all = "camelCase")]
	Lfs {
		id: usize,
		is_cancelled: bool,
		download_speed_bytes: usize,
		#[serde(flatten)]
		data: git2_lfs::remote::Progress,
	},
}

impl<'c, C: ActualCreds> CreateRemoteTransferCallbacks<'c> for C {
	fn create_remote_transfer_callbacks(&'c self, cancel_token: CancelToken<'c>, on_progress: RemoteProgressCallback<'c>) -> RemoteCallbacks<'c> {
		let mut last_transfer_bytes = 0;
		let mut last_transfer_callback = time_now() - CHUNK_TIME_SPAN;

		let mut cbs = self.create_remote_callbacks();

		let on_sideband_progress = on_progress.clone();
		let sideband_cancel_token = cancel_token.clone();

		cbs.sideband_progress(move |sideband| {
			let on_progress = on_sideband_progress.as_ref();
			let Some(sideband) = RemoteProgress::sideband(sideband_cancel_token.id(), sideband) else {
				return true;
			};

			on_progress(sideband);
			!sideband_cancel_token.is_cancelled()
		});

		let on_transfer_progress = on_progress;
		let transfer_cancel_token = cancel_token;
		cbs.transfer_progress(move |progress| {
			if time_now() - last_transfer_callback < CHUNK_TIME_SPAN {
				return true;
			}

			let on_progress = on_transfer_progress.as_ref();

			last_transfer_callback = time_now();
			let received_bytes = progress.received_bytes();

			on_progress(RemoteProgress::transfer_progress(
				transfer_cancel_token.id(),
				progress,
				last_transfer_bytes,
			));

			last_transfer_bytes = received_bytes;

			!transfer_cancel_token.is_cancelled()
		});

		cbs
	}
}

impl<'c, C: ActualCreds> CreateRemoteTransferCallbacks<'c> for Repo<'c, C> {
	fn create_remote_transfer_callbacks(&'c self, cancel_token: CancelToken<'c>, on_progress: RemoteProgressCallback<'c>) -> RemoteCallbacks<'c> {
		self.1.create_remote_transfer_callbacks(cancel_token, on_progress)
	}
}

impl<'c, C: ActualCreds> CreatePushProgressCallbacks<'c> for C {
	fn create_push_progress_callbacks(
		&'c self,
		tracker: &PushProgressTracker,
		cancel_token: CancelToken<'c>,
		on_progress: RemoteProgressCallback<'c>,
	) -> RemoteCallbacks<'c> {
		let mut cbs = self.create_remote_callbacks();

		let state = tracker.0.clone();
		let sideband_progress = on_progress.clone();
		let sideband_cancel_token = cancel_token.clone();

		cbs.sideband_progress(move |sideband| {
			let on_progress = sideband_progress.as_ref();

			if let Some(event) = state.borrow_mut().tick(sideband_cancel_token.id(), PushPhase::RemoteMessages, 0, 0, 0) {
				on_progress(event);
			}

			if let Some(sideband) = RemoteProgress::sideband(sideband_cancel_token.id(), sideband) {
				on_progress(sideband);
			}

			// The remote talks only once it has the whole pack and may have moved the branch: stopping now would
			// roll back a commit the remote keeps.
			true
		});

		let state = tracker.0.clone();
		let negotiation_progress = on_progress.clone();
		let negotiation_cancel_token = cancel_token.clone();

		cbs.push_negotiation(move |updates| {
			if negotiation_cancel_token.is_cancelled() {
				return Err(git2::Error::from_str("push cancelled"));
			}

			if let Some(event) = state
				.borrow_mut()
				.tick(negotiation_cancel_token.id(), PushPhase::Negotiating, 0, updates.len(), 0)
			{
				negotiation_progress.as_ref()(event);
			}

			Ok(())
		});

		let state = tracker.0.clone();
		let pack_progress = on_progress.clone();
		let pack_cancel_token = cancel_token.clone();

		cbs.pack_progress(move |_stage, current, total| {
			if let Some(event) = state
				.borrow_mut()
				.tick(pack_cancel_token.id(), PushPhase::BuildingPack, current, total, 0)
			{
				pack_progress.as_ref()(event);
			}

			!pack_cancel_token.is_cancelled()
		});

		let state = tracker.0.clone();
		let transfer_progress = on_progress;
		let transfer_cancel_token = cancel_token;

		cbs.push_transfer_progress(move |current, total, bytes| {
			if let Some(event) = state
				.borrow_mut()
				.tick(transfer_cancel_token.id(), PushPhase::Uploading, current, total, bytes)
			{
				transfer_progress.as_ref()(event);
			}

			current >= total || !transfer_cancel_token.is_cancelled()
		});

		cbs
	}
}

impl<'c, C: ActualCreds> CreatePushProgressCallbacks<'c> for Repo<'c, C> {
	fn create_push_progress_callbacks(
		&'c self,
		tracker: &PushProgressTracker,
		cancel_token: CancelToken<'c>,
		on_progress: RemoteProgressCallback<'c>,
	) -> RemoteCallbacks<'c> {
		self.1.create_push_progress_callbacks(tracker, cancel_token, on_progress)
	}
}

impl RemoteProgress {
	pub fn sideband(id: usize, remote_text: &[u8]) -> Option<Self> {
		let remote_text = String::from_utf8_lossy(remote_text).trim().to_string();
		if remote_text.is_empty() {
			return None;
		}
		Some(Self::Sideband { id, remote_text })
	}

	pub fn transfer_progress(id: usize, progress: Progress, last_transfer_bytes: usize) -> Self {
		let transfer = if progress.total_objects() == progress.received_objects() {
			TransferProgress::IndexingDeltas {
				indexed: progress.indexed_deltas(),
				total: progress.total_deltas(),
			}
		} else {
			TransferProgress::ReceivingObjects {
				received: progress.received_objects(),
				indexed: progress.indexed_objects(),
				total: progress.total_objects(),
			}
		};

		Self::ChunkedTransfer {
			id,
			transfer,
			bytes: progress.received_bytes(),
			download_speed_bytes: ((progress.received_bytes() - last_transfer_bytes) as f64 / CHUNK_TIME_SPAN.as_secs_f64()) as usize,
		}
	}

	pub fn checkout_progress(id: usize, checkedout: usize, total: usize) -> Self {
		Self::Checkout {
			id,
			checkouted: checkedout,
			total,
		}
	}
}

impl Display for RemoteProgress {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		match self {
			RemoteProgress::Sideband { remote_text, .. } => write!(f, "remote -> {remote_text}"),
			RemoteProgress::ChunkedTransfer {
				transfer,
				bytes,
				download_speed_bytes,
				..
			} => {
				match transfer {
					TransferProgress::ReceivingObjects { received, indexed, total } => {
						write!(f, "receiving objects -> received: {received}, indexed: {indexed}, total: {total}")
					}
					TransferProgress::IndexingDeltas { indexed, total } => {
						write!(f, "indexing deltas -> indexed: {indexed}, total: {total}")
					}
				}?;
				write!(
					f,
					", {:.3}mb {:.3}mb/s",
					*bytes as f64 / 1024.0 / 1024.0,
					*download_speed_bytes as f64 / 1024.0 / 1024.0
				)
			}
			RemoteProgress::Checkout { checkouted, total, .. } => {
				write!(f, "checkout progress -> checked out: {checkouted}, total: {total}")
			}
			RemoteProgress::Push {
				phase,
				objects_handled,
				total_objects,
				bytes,
				upload_speed_bytes,
				sent_bytes,
				total_bytes,
				..
			} => {
				write!(
					f,
					"push -> {phase}: objects: {objects_handled}/{total_objects}, {:.3}mb; sent {:.3}/{:.3}mb {:.3}mb/s",
					*bytes as f64 / 1024.0 / 1024.0,
					*sent_bytes as f64 / 1024.0 / 1024.0,
					*total_bytes as f64 / 1024.0 / 1024.0,
					*upload_speed_bytes as f64 / 1024.0 / 1024.0
				)
			}
			RemoteProgress::Lfs { data, .. } => {
				use git2_lfs::remote::Progress;
				use git2_lfs::remote::ProgressEvent;

				match data {
					Progress::Download(ProgressEvent {
						total_objects,
						total_bytes,
						bytes_handled,
						objects_handled,
						next_object_size,
					}) => {
						write!(
							f,
							"lfs:download -> objects: {objects_handled}/{total_objects} ({bytes_handled}/{total_bytes}b), next: {next_object_size}b"
						)
					}
					Progress::Upload(ProgressEvent {
						total_objects,
						total_bytes,
						bytes_handled,
						objects_handled,
						next_object_size,
					}) => {
						write!(
							f,
							"lfs:upload -> objects: {objects_handled}/{total_objects} ({bytes_handled}/{total_bytes}b), next: {next_object_size}b"
						)
					}
					Progress::Verify(ProgressEvent {
						total_objects,
						total_bytes,
						bytes_handled,
						objects_handled,
						next_object_size,
					}) => {
						write!(
							f,
							"lfs:verify -> objects: {objects_handled}/{total_objects} ({bytes_handled}/{total_bytes}b), next: {next_object_size}b"
						)
					}
				}
			}
			RemoteProgress::Finish { is_cancelled, .. } => {
				write!(f, "finish -> is_cancelled: {is_cancelled}")
			}
		}
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	const ID: usize = 7;

	fn ms(millis: u64) -> Duration {
		Duration::from_millis(10_000 + millis)
	}

	fn phase_of(event: Option<RemoteProgress>) -> Option<PushPhase> {
		match event {
			Some(RemoteProgress::Push { id, phase, .. }) => {
				assert_eq!(id, ID);
				Some(phase)
			}
			Some(other) => panic!("unexpected event: {other:?}"),
			None => None,
		}
	}

	#[test]
	fn phase_change_emits_immediately() {
		let mut state = PushProgressState::default();

		assert_eq!(
			phase_of(state.tick_at(ms(0), ID, PushPhase::BuildingPack, 1, 10, 0)),
			Some(PushPhase::BuildingPack)
		);
		assert_eq!(
			phase_of(state.tick_at(ms(10), ID, PushPhase::Uploading, 1, 10, 100)),
			Some(PushPhase::Uploading)
		);
	}

	#[test]
	fn tick_within_chunk_span_is_dropped() {
		let mut state = PushProgressState::default();

		assert!(state.tick_at(ms(0), ID, PushPhase::Uploading, 1, 10, 100).is_some());
		assert!(state.tick_at(ms(100), ID, PushPhase::Uploading, 2, 10, 200).is_none());
		assert!(state.tick_at(ms(499), ID, PushPhase::Uploading, 3, 10, 300).is_none());

		match state.tick_at(ms(500), ID, PushPhase::Uploading, 4, 10, 1100) {
			Some(RemoteProgress::Push {
				objects_handled,
				bytes,
				upload_speed_bytes,
				..
			}) => {
				assert_eq!(objects_handled, 4);
				assert_eq!(bytes, 1100);
				assert_eq!(upload_speed_bytes, 2000);
			}
			other => panic!("expected a push event, got {other:?}"),
		}
	}

	#[test]
	fn final_tick_of_phase_always_emits() {
		let mut state = PushProgressState::default();

		assert!(state.tick_at(ms(0), ID, PushPhase::Uploading, 1, 10, 100).is_some());
		assert!(state.tick_at(ms(50), ID, PushPhase::Uploading, 10, 10, 1000).is_some());
		// The end is reported once; a repeated final tick inside the span is throttled again.
		assert!(state.tick_at(ms(60), ID, PushPhase::Uploading, 10, 10, 1000).is_none());
	}

	#[test]
	fn first_remote_message_ends_the_upload() {
		let mut state = PushProgressState::default();

		assert!(state.tick_at(ms(0), ID, PushPhase::Uploading, 1, 10, 100).is_some());
		assert_eq!(
			phase_of(state.tick_at(ms(100), ID, PushPhase::RemoteMessages, 0, 0, 0)),
			Some(PushPhase::RemoteMessages)
		);
	}

	#[test]
	fn late_transfer_report_does_not_bring_the_upload_back() {
		let mut state = PushProgressState::default();

		assert!(state.tick_at(ms(0), ID, PushPhase::Uploading, 1, 10, 100).is_some());
		assert!(state.tick_at(ms(100), ID, PushPhase::RemoteMessages, 0, 0, 0).is_some());

		assert!(state.tick_at(ms(900), ID, PushPhase::Uploading, 10, 10, 1000).is_none());
		assert_eq!(state.phase, Some(PushPhase::RemoteMessages));
		assert_eq!(state.pack_sent, 1000);

		// Its bytes were really sent: the next event counts them, and the volume stays exact.
		let next = pushed(state.tick_at(ms(1000), ID, PushPhase::RemoteMessages, 0, 0, 0));
		assert_eq!((next.sent, next.total), (1000, 1000));
	}

	#[test]
	fn remote_message_is_a_phase_without_an_upload() {
		let mut state = PushProgressState::default();

		assert!(state.tick_at(ms(0), ID, PushPhase::Negotiating, 0, 1, 0).is_some());
		assert_eq!(
			phase_of(state.tick_at(ms(10), ID, PushPhase::RemoteMessages, 0, 0, 0)),
			Some(PushPhase::RemoteMessages)
		);
	}

	#[derive(Debug)]
	struct Pushed {
		phase: PushPhase,
		objects: (usize, usize),
		speed: usize,
		sent: usize,
		total: usize,
	}

	fn pushed(event: Option<RemoteProgress>) -> Pushed {
		match event {
			Some(RemoteProgress::Push {
				id,
				phase,
				objects_handled,
				total_objects,
				upload_speed_bytes,
				sent_bytes,
				total_bytes,
				..
			}) => {
				assert_eq!(id, ID);
				Pushed {
					phase,
					objects: (objects_handled, total_objects),
					speed: upload_speed_bytes,
					sent: sent_bytes,
					total: total_bytes,
				}
			}
			other => panic!("expected a push event, got {other:?}"),
		}
	}

	fn volume(pack_estimate: usize, lfs_total: usize) -> PushProgressState {
		PushProgressState {
			pack_estimate,
			lfs_total,
			..Default::default()
		}
	}

	#[test]
	fn push_event_is_serialized_in_camel_case() {
		let mut state = volume(500, 1000);

		let event = state.tick_at(ms(0), ID, PushPhase::Lfs, 1, 3, 200).unwrap();

		assert_eq!(
			serde_json::to_value(event).unwrap(),
			serde_json::json!({
				"type": "push",
				"data": {
					"id": ID,
					"phase": "lfs",
					"objectsHandled": 1,
					"totalObjects": 3,
					"bytes": 200,
					"uploadSpeedBytes": 0,
					"sentBytes": 200,
					"totalBytes": 1500,
				},
			})
		);
	}

	#[test]
	fn total_is_known_from_the_first_event() {
		let mut state = volume(500, 1000);
		let first = pushed(state.tick_at(ms(0), ID, PushPhase::Lfs, 0, 2, 0));
		assert_eq!((first.phase, first.sent, first.total), (PushPhase::Lfs, 0, 1500));

		let mut state = volume(500, 0);
		let first = pushed(state.tick_at(ms(0), ID, PushPhase::Negotiating, 0, 1, 0));
		assert_eq!((first.phase, first.sent, first.total), (PushPhase::Negotiating, 0, 500));
	}

	#[test]
	fn end_of_lfs_phase_is_not_throttled() {
		let mut state = volume(0, 1000);

		assert!(state.tick_at(ms(0), ID, PushPhase::Lfs, 0, 2, 0).is_some());
		assert!(state.tick_at(ms(100), ID, PushPhase::Lfs, 1, 2, 400).is_none());

		let end = pushed(state.tick_at(ms(150), ID, PushPhase::Lfs, 2, 2, 1000));
		assert_eq!((end.phase, end.objects, end.sent, end.total), (PushPhase::Lfs, (2, 2), 1000, 1000));
	}

	#[test]
	fn retried_lfs_object_is_sent_again_from_zero() {
		let mut state = volume(0, 1000);

		assert_eq!(pushed(state.tick_at(ms(0), ID, PushPhase::Lfs, 0, 1, 600)).sent, 600);
		assert_eq!(pushed(state.tick_at(ms(500), ID, PushPhase::Lfs, 0, 1, 100)).sent, 100);
	}

	#[test]
	fn total_becomes_sent_once_the_pack_is_sent() {
		let mut state = volume(1000, 0);

		let uploading = pushed(state.tick_at(ms(0), ID, PushPhase::Uploading, 1, 10, 400));
		assert_eq!((uploading.sent, uploading.total), (400, 1000));

		let end = pushed(state.tick_at(ms(100), ID, PushPhase::Uploading, 10, 10, 900));
		assert_eq!((end.sent, end.total), (900, 900));

		let remote = pushed(state.tick_at(ms(200), ID, PushPhase::RemoteMessages, 0, 0, 0));
		assert_eq!((remote.sent, remote.total), (900, 900));
	}

	#[test]
	fn buffered_pack_counts_once_the_remote_answers() {
		let mut state = PushProgressState {
			buffers_pack: true,
			..volume(1000, 300)
		};

		assert!(state.tick_at(ms(0), ID, PushPhase::Lfs, 1, 1, 300).is_some());

		let uploading = pushed(state.tick_at(ms(100), ID, PushPhase::Uploading, 1, 3, 400));
		assert_eq!((uploading.objects, uploading.sent, uploading.total), ((0, 0), 300, 1300));

		let end = pushed(state.tick_at(ms(200), ID, PushPhase::Uploading, 3, 3, 1200));
		assert_eq!((end.objects, end.sent, end.total), ((0, 0), 300, 1500));

		let remote = pushed(state.tick_at(ms(300), ID, PushPhase::RemoteMessages, 0, 0, 0));
		assert_eq!((remote.sent, remote.total), (1500, 1500));
	}

	#[test]
	fn total_is_never_below_sent() {
		let mut state = volume(100, 300);

		let events = [
			state.tick_at(ms(0), ID, PushPhase::Lfs, 0, 1, 0),
			state.tick_at(ms(600), ID, PushPhase::Lfs, 1, 1, 300),
			state.tick_at(ms(700), ID, PushPhase::Negotiating, 0, 1, 0),
			state.tick_at(ms(800), ID, PushPhase::BuildingPack, 3, 3, 0),
			state.tick_at(ms(900), ID, PushPhase::Uploading, 1, 3, 250),
			state.tick_at(ms(1500), ID, PushPhase::Uploading, 2, 3, 600),
			state.tick_at(ms(2000), ID, PushPhase::RemoteMessages, 0, 0, 0),
		]
		.map(pushed);

		for event in &events {
			assert!(event.sent <= event.total, "{event:?}");
		}
		for pair in events.windows(2) {
			assert!(pair[0].sent <= pair[1].sent, "{pair:?}");
		}
		assert_eq!(events.map(|event| event.total), [400, 400, 400, 400, 550, 900, 900]);
	}

	#[test]
	fn speed_is_measured_across_phases() {
		let mut state = volume(0, 2000);

		assert_eq!(pushed(state.tick_at(ms(0), ID, PushPhase::Lfs, 0, 2, 0)).speed, 0);
		assert_eq!(pushed(state.tick_at(ms(1000), ID, PushPhase::Lfs, 1, 2, 1000)).speed, 1000);
		assert_eq!(pushed(state.tick_at(ms(2000), ID, PushPhase::Lfs, 2, 2, 2000)).speed, 1000);

		// Right after the previous event: too close to measure over.
		assert_eq!(pushed(state.tick_at(ms(2100), ID, PushPhase::Negotiating, 0, 1, 0)).speed, 1000);

		// Measured from the last LFS event: the pack continues the same transfer.
		assert_eq!(pushed(state.tick_at(ms(2500), ID, PushPhase::Uploading, 1, 3, 1000)).speed, 2000);
	}

	#[test]
	fn nothing_to_send_has_no_volume() {
		let mut state = PushProgressState::default();

		let negotiating = pushed(state.tick_at(ms(0), ID, PushPhase::Negotiating, 0, 1, 0));
		assert_eq!((negotiating.sent, negotiating.total), (0, 0));

		let remote = pushed(state.tick_at(ms(100), ID, PushPhase::RemoteMessages, 0, 0, 0));
		assert_eq!((remote.sent, remote.total), (0, 0));
	}

	#[test]
	fn lfs_upload_of_a_push_reports_push_events() {
		use git2_lfs::remote::Progress;
		use git2_lfs::remote::ProgressEvent;

		let tracker = PushProgressTracker::new();
		tracker.set_pack_estimate(500);

		let events = Rc::new(RefCell::new(Vec::new()));
		let sink = events.clone();
		let on_progress = tracker
			.lfs_callback(ID, Rc::new(move |event: RemoteProgress| sink.borrow_mut().push(event)))
			.unwrap();

		let lfs = |objects_handled, bytes_handled| ProgressEvent {
			total_objects: 2,
			total_bytes: 1000,
			bytes_handled,
			objects_handled,
			next_object_size: 0,
		};

		on_progress(Progress::Upload(lfs(0, 0)));
		on_progress(Progress::Verify(lfs(2, 1000)));

		let events = events.borrow().iter().cloned().map(|event| pushed(Some(event))).collect::<Vec<_>>();
		assert_eq!(
			events
				.iter()
				.map(|event| (event.phase, event.objects, event.sent, event.total))
				.collect::<Vec<_>>(),
			[(PushPhase::Lfs, (0, 2), 0, 1500), (PushPhase::Lfs, (2, 2), 1000, 1500)]
		);
	}
}

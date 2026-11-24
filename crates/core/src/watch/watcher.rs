use std::collections::HashSet;
use std::path::Path;
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Duration;

use gramaxfs::commands::FsScope;

use notify_debouncer_full::new_debouncer_opt;
use notify_debouncer_full::notify;
use notify_debouncer_full::notify::event::ModifyKind;
use notify_debouncer_full::notify::event::RenameMode;
use notify_debouncer_full::notify::EventKind;
use notify_debouncer_full::notify::RecommendedWatcher;
use notify_debouncer_full::notify::RecursiveMode;
use notify_debouncer_full::DebounceEventResult;
use notify_debouncer_full::DebouncedEvent;
use notify_debouncer_full::NoCache;

use super::dto::FsEvent;
use super::dto::FsEventKind;
use super::dto::WatchBatch;
use super::dto::WatchBatchStats;
use super::dto::WatchOpts;
use super::rename::coalesce_renames;

use crate::Result;

pub struct WatchHandle {
	_stop: Option<Box<dyn FnOnce() + Send>>,
}

impl WatchHandle {
	pub fn stop(mut self) {
		if let Some(f) = self._stop.take() {
			f();
		}
	}
}

pub fn watch_workspace<F>(scope: FsScope, opts: WatchOpts, on_batch: F) -> Result<WatchHandle>
where
	F: Fn(WatchBatch) + Send + Sync + 'static,
{
	let FsScope::Disk { root } = scope else {
		return Err(crate::Error::Other("unsupported scope; only disk scopes are supported".to_string()));
	};

	let root_owned = root.canonicalize().map_err(|e| crate::Error::Other(format!("canonicalize root: {e}")))?;
	let root_for_closure = root_owned.clone();
	let excludes = opts.excludes.clone();
	let mut seq: u64 = 0;

	// `NoCache`, not the default `RecommendedCache`: that cache walks and stats every path under the
	// root — on `watch()` and again on every rescan — while holding the lock the ingest thread needs.
	// On a real workspace (~700k paths) one walk is ~80s, so a single dropped batch triggers a rescan
	// that guarantees the next drop, and the watcher never catches up. The cache only exists to pair
	// renames by file id, which `coalesce_renames` already does from the batch itself.
	let mut debouncer = new_debouncer_opt::<_, RecommendedWatcher, NoCache>(
		Duration::from_millis(opts.debounce_ms),
		None,
		move |res: DebounceEventResult| match res {
			Ok(events) => {
				let (events, mut stats) = process_batch(&root_for_closure, &excludes, events);
				if events.is_empty() {
					return;
				}
				seq += 1;
				stats.seq = seq;
				on_batch(WatchBatch { events, stats });
			}
			Err(errs) => {
				tracing::warn_span!(target: "fs-watch", "notify-error", root = %root_for_closure.display()).in_scope(|| {
					for err in errs {
						tracing::warn!(target: "fs-watch", err = ?err, "notify-error");
					}
				});
			}
		},
		NoCache::new(),
		notify::Config::default(),
	)
	.map_err(|e| crate::Error::Other(format!("notify init: {e}")))?;

	let (stop_tx, stop_rx) = mpsc::channel::<()>();

	std::thread::spawn(move || {
		if let Err(err) = debouncer.watch(&root_owned, RecursiveMode::Recursive) {
			tracing::error_span!(target: "fs-watch", "watch-init-failed", root = %root_owned.display())
				.in_scope(|| tracing::error!(target: "fs-watch", err = ?err, "watch-init-failed"));
			return;
		}

		let _ = stop_rx.recv();
		drop(debouncer);
	});

	Ok(WatchHandle {
		_stop: Some(Box::new(move || {
			let _ = stop_tx.send(());
		})),
	})
}

/// Maps one debounced batch, pairs renames and drops duplicates, counting what each step removed.
/// `seq` is left for the caller: only a delivered batch gets a number.
fn process_batch(root: &Path, excludes: &[String], events: Vec<DebouncedEvent>) -> (Vec<FsEvent>, WatchBatchStats) {
	let mut stats = WatchBatchStats {
		raw: events.len(),
		..Default::default()
	};

	let mut mapped = Vec::new();
	for event in events {
		mapped.extend(map_event(root, excludes, event, &mut stats));
	}

	let (coalesced, renames_coalesced) = coalesce_renames(mapped);
	stats.renames_coalesced = renames_coalesced;

	let before_dedupe = coalesced.len();
	let events = dedupe(coalesced);
	stats.duplicates = before_dedupe - events.len();
	stats.emitted = events.len();

	(events, stats)
}

fn dedupe(events: Vec<FsEvent>) -> Vec<FsEvent> {
	let mut seen = HashSet::new();
	events.into_iter().filter(|e| seen.insert(e.clone())).collect()
}

fn is_excluded(rel: &Path, excludes: &[String]) -> bool {
	for comp in rel.components() {
		let s = comp.as_os_str().to_string_lossy();
		if excludes.iter().any(|x| x == s.as_ref()) {
			return true;
		}
	}
	false
}

fn to_rel(root: &Path, abs: &Path) -> Option<PathBuf> {
	abs.strip_prefix(root).ok().map(|p| p.to_path_buf())
}

fn rel_to_string(rel: &Path) -> String {
	rel.to_string_lossy().replace('\\', "/")
}

fn map_event(root: &Path, excludes: &[String], ev: DebouncedEvent, stats: &mut WatchBatchStats) -> Vec<FsEvent> {
	// The backend overflowed and threw away events. It names a path, but that path only says where
	// it gave up — the lost changes can be anywhere under the root, so report the whole root.
	if ev.event.need_rescan() {
		stats.rescan = true;
		return vec![FsEvent {
			rel_path: String::new(),
			kind: FsEventKind::Rescan,
		}];
	}

	let event = ev.event;

	if let EventKind::Modify(ModifyKind::Name(RenameMode::Both)) = event.kind {
		if event.paths.len() == 2 {
			let from = to_rel(root, &event.paths[0]);
			let to = to_rel(root, &event.paths[1]);
			stats.outside_root += [&from, &to].iter().filter(|rel| rel.is_none()).count();
			match (from, to) {
				(Some(from), Some(to)) => {
					if is_excluded(&from, excludes) || is_excluded(&to, excludes) {
						stats.excluded += 2;
						return vec![];
					}
					return vec![FsEvent {
						rel_path: rel_to_string(&to),
						kind: FsEventKind::Renamed { from: rel_to_string(&from) },
					}];
				}
				(Some(from), None) => {
					if is_excluded(&from, excludes) {
						stats.excluded += 1;
						return vec![];
					}
					return vec![FsEvent {
						rel_path: rel_to_string(&from),
						kind: FsEventKind::Removed,
					}];
				}
				(None, Some(to)) => {
					if is_excluded(&to, excludes) {
						stats.excluded += 1;
						return vec![];
					}
					return vec![FsEvent {
						rel_path: rel_to_string(&to),
						kind: FsEventKind::Created,
					}];
				}
				(None, None) => return vec![],
			}
		}
		stats.unmapped += 1;
		return vec![];
	}

	// A rename the backend reports as one undirected half: which half it is shows only on disk —
	// the source is already gone, the destination is there. `coalesce_renames` joins the two back
	// into a rename once both are in the batch.
	if let EventKind::Modify(ModifyKind::Name(RenameMode::Any)) = event.kind {
		return map_paths(root, excludes, &event.paths, stats, |abs| {
			if abs.exists() {
				FsEventKind::Created
			} else {
				FsEventKind::Removed
			}
		});
	}

	let kind = match event.kind {
		EventKind::Create(_) => FsEventKind::Created,
		EventKind::Modify(ModifyKind::Name(RenameMode::From)) => FsEventKind::Removed,
		EventKind::Modify(ModifyKind::Name(RenameMode::To)) => FsEventKind::Created,
		EventKind::Modify(_) => FsEventKind::Modified,
		EventKind::Remove(_) => FsEventKind::Removed,
		_ => {
			stats.unmapped += 1;
			return vec![];
		}
	};

	map_paths(root, excludes, &event.paths, stats, |_| kind.clone())
}

fn map_paths(root: &Path, excludes: &[String], paths: &[PathBuf], stats: &mut WatchBatchStats, kind: impl Fn(&Path) -> FsEventKind) -> Vec<FsEvent> {
	let mut out = Vec::with_capacity(paths.len());
	for abs in paths {
		let Some(rel) = to_rel(root, abs) else {
			stats.outside_root += 1;
			continue;
		};
		if is_excluded(&rel, excludes) {
			stats.excluded += 1;
			continue;
		}
		out.push(FsEvent {
			rel_path: rel_to_string(&rel),
			kind: kind(abs),
		});
	}
	out
}

#[cfg(test)]
mod tests {
	use notify_debouncer_full::notify::event::AccessKind;
	use notify_debouncer_full::notify::event::CreateKind;
	use notify_debouncer_full::notify::event::DataChange;
	use notify_debouncer_full::notify::event::Flag;
	use notify_debouncer_full::notify::event::RemoveKind;
	use notify_debouncer_full::notify::Event;
	use std::time::Instant;

	use super::*;

	fn debounced(event: Event) -> DebouncedEvent {
		DebouncedEvent::new(event, Instant::now())
	}

	/// The backend tells us it dropped events (macOS `kFSEventStreamEventFlagUserDropped`, Linux
	/// `IN_Q_OVERFLOW`). Everything that happened in that window is gone, so the only way the app
	/// stays correct is to hear about it and re-read the tree.
	#[test]
	fn dropped_events_surface_as_rescan() {
		let root = Path::new("/ws");
		let event = Event::new(EventKind::Other).add_path(root.to_path_buf()).set_flag(Flag::Rescan);

		let mapped = map_event(root, &[], debounced(event), &mut WatchBatchStats::default());

		assert_eq!(
			mapped,
			vec![FsEvent {
				rel_path: String::new(),
				kind: FsEventKind::Rescan
			}]
		);
	}

	/// A rescan is about the whole watch root, not about one path, so the exclude list must not
	/// swallow it even when the backend names an excluded directory.
	#[test]
	fn rescan_is_not_filtered_by_excludes() {
		let root = Path::new("/ws");
		let event = Event::new(EventKind::Other).add_path(root.join("node_modules")).set_flag(Flag::Rescan);

		let mapped = map_event(root, &["node_modules".to_string()], debounced(event), &mut WatchBatchStats::default());

		assert_eq!(
			mapped,
			vec![FsEvent {
				rel_path: String::new(),
				kind: FsEventKind::Rescan
			}]
		);
	}

	fn event(kind: EventKind, path: &str) -> DebouncedEvent {
		debounced(Event::new(kind).add_path(PathBuf::from(path)))
	}

	fn created(path: &str) -> DebouncedEvent {
		event(EventKind::Create(CreateKind::File), path)
	}

	fn excludes() -> Vec<String> {
		vec![".git".to_string(), "node_modules".to_string()]
	}

	#[test]
	fn stats_count_excluded_paths() {
		let batch = vec![created("/ws/.git/HEAD"), created("/ws/a.md"), created("/ws/node_modules/x.js")];

		let (events, stats) = process_batch(Path::new("/ws"), &excludes(), batch);

		assert_eq!(
			events,
			vec![FsEvent {
				rel_path: "a.md".into(),
				kind: FsEventKind::Created
			}]
		);
		assert_eq!(
			stats,
			WatchBatchStats {
				raw: 3,
				excluded: 2,
				emitted: 1,
				..Default::default()
			}
		);
	}

	#[test]
	fn stats_count_coalesced_renames() {
		let batch = vec![event(EventKind::Remove(RemoveKind::File), "/ws/old.md"), created("/ws/new.md")];

		let (events, stats) = process_batch(Path::new("/ws"), &excludes(), batch);

		assert_eq!(
			events,
			vec![FsEvent {
				rel_path: "new.md".into(),
				kind: FsEventKind::Renamed { from: "old.md".into() }
			}]
		);
		assert_eq!(
			stats,
			WatchBatchStats {
				raw: 2,
				renames_coalesced: 1,
				emitted: 1,
				..Default::default()
			}
		);
	}

	#[test]
	fn stats_count_duplicates() {
		let modified = || event(EventKind::Modify(ModifyKind::Data(DataChange::Content)), "/ws/a.md");
		let batch = vec![modified(), modified(), modified()];

		let (events, stats) = process_batch(Path::new("/ws"), &excludes(), batch);

		assert_eq!(
			events,
			vec![FsEvent {
				rel_path: "a.md".into(),
				kind: FsEventKind::Modified
			}]
		);
		assert_eq!(
			stats,
			WatchBatchStats {
				raw: 3,
				duplicates: 2,
				emitted: 1,
				..Default::default()
			}
		);
	}

	#[test]
	fn stats_count_paths_outside_root_and_unmapped_kinds() {
		let batch = vec![created("/elsewhere/a.md"), event(EventKind::Access(AccessKind::Any), "/ws/a.md")];

		let (events, stats) = process_batch(Path::new("/ws"), &excludes(), batch);

		assert!(events.is_empty());
		assert_eq!(
			stats,
			WatchBatchStats {
				raw: 2,
				outside_root: 1,
				unmapped: 1,
				..Default::default()
			}
		);
	}

	#[test]
	fn stats_flag_rescan() {
		let rescan = debounced(Event::new(EventKind::Other).add_path(PathBuf::from("/ws")).set_flag(Flag::Rescan));

		let (events, stats) = process_batch(Path::new("/ws"), &excludes(), vec![rescan]);

		assert_eq!(
			events,
			vec![FsEvent {
				rel_path: String::new(),
				kind: FsEventKind::Rescan
			}]
		);
		assert_eq!(
			stats,
			WatchBatchStats {
				raw: 1,
				rescan: true,
				emitted: 1,
				..Default::default()
			}
		);
	}
}

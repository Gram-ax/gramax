use std::sync::Arc;
use std::sync::Mutex;
use std::time::Duration;

use gramaxcore::watch::watch_workspace;
use gramaxcore::watch::FsEvent;
use gramaxcore::watch::FsEventKind;
use gramaxcore::watch::WatchBatch;
use gramaxcore::watch::WatchOpts;
use gramaxfs::commands::FsScope;
use tempfile::TempDir;

type Store = Arc<Mutex<Vec<FsEvent>>>;

const PROBE: &str = "watch-probe.md";

fn collector() -> (Store, impl Fn(WatchBatch) + Send + Sync + 'static) {
	let store: Store = Arc::new(Mutex::new(Vec::new()));
	let store2 = store.clone();
	let push = move |batch: WatchBatch| {
		store2.lock().unwrap().extend(batch.events);
	};
	(store, push)
}

fn wait_for<F: Fn() -> bool>(check: F, timeout: Duration) -> bool {
	let start = std::time::Instant::now();
	while start.elapsed() < timeout {
		if check() {
			return true;
		}
		std::thread::sleep(Duration::from_millis(20));
	}
	false
}

/// Blocks until the watcher demonstrably delivers events for `dir`, then drops what the probe
/// produced.
///
/// A fixed sleep here is what made this suite flaky: on a loaded machine the FSEvents stream is not
/// armed yet when the test writes its file, so the event is never generated and no amount of waiting
/// afterwards recovers it. It also made the negative tests pass vacuously — "no event arrived" is
/// trivially true for a watcher that was not listening.
fn wait_until_armed(dir: &std::path::Path, events: &Store) {
	let probe = dir.join(PROBE);
	let armed = wait_for(
		|| {
			let _ = std::fs::write(&probe, "probe");
			wait_for(|| events.lock().unwrap().iter().any(|e| e.rel_path == PROBE), Duration::from_millis(100))
		},
		Duration::from_secs(10),
	);
	assert!(armed, "watcher never delivered an event for the probe file");

	let _ = std::fs::remove_file(&probe);
	// The removal is the probe's last event. A pause cannot stand in for it: delivered after the
	// clear, it shares a batch with the test's own events and the watcher pairs it with them.
	let removed = wait_for(|| events.lock().unwrap().iter().any(reports_probe_removed), Duration::from_secs(10));
	assert!(removed, "watcher never delivered the removal of the probe file");
	events.lock().unwrap().clear();
}

/// The watcher joins a removal with a creation from the same batch, so the probe's removal can
/// also arrive as the source of a rename.
fn reports_probe_removed(event: &FsEvent) -> bool {
	match &event.kind {
		FsEventKind::Removed => event.rel_path == PROBE,
		FsEventKind::Renamed { from } => from == PROBE,
		_ => false,
	}
}

fn opts_fast() -> WatchOpts {
	WatchOpts {
		excludes: vec![".git".into()],
		debounce_ms: 50,
	}
}

fn scope_for(dir: &std::path::Path) -> FsScope {
	FsScope::Disk { root: dir.to_path_buf() }
}

#[test]
fn watch_emits_renamed_on_rename() {
	let tmp = TempDir::new().unwrap();
	let from = tmp.path().join("old.md");
	let to = tmp.path().join("new.md");
	std::fs::write(&from, "x").unwrap();
	std::thread::sleep(Duration::from_millis(400));

	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	std::fs::rename(&from, &to).unwrap();
	std::thread::sleep(Duration::from_millis(800));

	let evs = events.lock().unwrap();
	let renamed = evs.iter().any(|e| match &e.kind {
		FsEventKind::Renamed { from } => from == "old.md" && e.rel_path == "new.md",
		_ => false,
	});
	let pair = evs.iter().any(|e| matches!(e.kind, FsEventKind::Removed) && e.rel_path == "old.md")
		&& evs.iter().any(|e| matches!(e.kind, FsEventKind::Created) && e.rel_path == "new.md");
	// macOS FSEvents does not report Remove for the source path of a rename within the watched tree;
	// only Created("new.md") surfaces. Accept that as a valid outcome.
	let created_only = cfg!(target_os = "macos") && evs.iter().any(|e| matches!(e.kind, FsEventKind::Created) && e.rel_path == "new.md");
	assert!(renamed || pair || created_only, "expected rename, pair, or macos-created; got {evs:?}");
	drop(evs);
	handle.stop();
}

#[test]
fn watch_emits_modified_on_overwrite() {
	let tmp = TempDir::new().unwrap();
	let file = tmp.path().join("a.md");
	std::fs::write(&file, "v1").unwrap();
	std::thread::sleep(Duration::from_millis(200));

	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	std::fs::write(&file, "v2").unwrap();

	assert!(
		wait_for(
			|| events
				.lock()
				.unwrap()
				.iter()
				.any(|e| e.rel_path == "a.md" && matches!(e.kind, FsEventKind::Modified | FsEventKind::Created)),
			Duration::from_millis(3000)
		),
		"no modify event, got: {:?}",
		events.lock().unwrap()
	);
	handle.stop();
}

#[test]
fn watch_emits_removed_on_delete() {
	let tmp = TempDir::new().unwrap();
	let file = tmp.path().join("a.md");
	std::fs::write(&file, "x").unwrap();
	std::thread::sleep(Duration::from_millis(800));

	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	std::fs::remove_file(&file).unwrap();

	assert!(
		wait_for(
			|| events
				.lock()
				.unwrap()
				.iter()
				.any(|e| e.rel_path == "a.md" && matches!(e.kind, FsEventKind::Removed)),
			Duration::from_millis(3000)
		),
		"no remove event, got: {:?}",
		events.lock().unwrap()
	);
	handle.stop();
}

#[test]
fn watch_debounce_coalesces_burst() {
	let tmp = TempDir::new().unwrap();
	let file = tmp.path().join("burst.md");
	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	for i in 0..10 {
		std::fs::write(&file, format!("{i}")).unwrap();
	}

	std::thread::sleep(Duration::from_millis(800));
	let count = events
		.lock()
		.unwrap()
		.iter()
		.filter(|e| e.rel_path == "burst.md" && matches!(e.kind, FsEventKind::Modified | FsEventKind::Created))
		.count();
	assert!(count <= 3, "expected debounce coalesce, got {count}");
	handle.stop();
}

#[test]
fn watch_excludes_filters_dot_git() {
	let tmp = TempDir::new().unwrap();
	std::fs::create_dir(tmp.path().join(".git")).unwrap();

	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	std::fs::write(tmp.path().join(".git/HEAD"), "ref:").unwrap();
	std::thread::sleep(Duration::from_millis(500));

	assert!(events.lock().unwrap().iter().all(|e| !e.rel_path.starts_with(".git")));
	handle.stop();
}

#[test]
fn watch_does_not_follow_symlinks() {
	let tmp = TempDir::new().unwrap();
	let outside = TempDir::new().unwrap();
	std::fs::write(outside.path().join("o.md"), "x").unwrap();

	#[cfg(unix)]
	std::os::unix::fs::symlink(outside.path(), tmp.path().join("link")).unwrap();

	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	std::fs::write(outside.path().join("inside.md"), "y").unwrap();
	std::thread::sleep(Duration::from_millis(500));

	assert!(events.lock().unwrap().iter().all(|e| !e.rel_path.starts_with("link/")));
	handle.stop();
}

#[test]
fn watch_emits_create_and_delete_in_order() {
	let tmp = TempDir::new().unwrap();
	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	let f = tmp.path().join("seq.md");
	std::fs::write(&f, "x").unwrap();
	assert!(
		wait_for(
			|| events.lock().unwrap().iter().any(|e| e.rel_path == "seq.md"),
			Duration::from_millis(3000)
		),
		"no create event before the delete"
	);

	std::fs::remove_file(&f).unwrap();
	assert!(
		wait_for(
			|| events
				.lock()
				.unwrap()
				.iter()
				.any(|e| matches!(e.kind, FsEventKind::Removed) && e.rel_path == "seq.md"),
			Duration::from_millis(3000)
		),
		"no remove event"
	);

	let seen: Vec<_> = events
		.lock()
		.unwrap()
		.iter()
		.filter(|e| e.rel_path == "seq.md")
		.map(|e| e.kind.clone())
		.collect();
	let cpos = seen.iter().position(|k| matches!(k, FsEventKind::Created | FsEventKind::Modified));
	let rpos = seen.iter().position(|k| matches!(k, FsEventKind::Removed));
	assert!(cpos.is_some() && rpos.is_some(), "missing create or remove: {seen:?}");
	assert!(cpos.unwrap() < rpos.unwrap(), "create after remove: {seen:?}");
	handle.stop();
}

#[test]
fn watch_emits_created_on_new_file() {
	let tmp = TempDir::new().unwrap();
	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	std::fs::write(tmp.path().join("hello.md"), "# hi").unwrap();

	assert!(
		wait_for(
			|| events
				.lock()
				.unwrap()
				.iter()
				.any(|e| e.rel_path == "hello.md" && matches!(e.kind, FsEventKind::Created | FsEventKind::Modified)),
			Duration::from_millis(3000)
		),
		"no create event, got: {:?}",
		events.lock().unwrap()
	);

	handle.stop();
}

/// The reported bug: a category created while the file system is busy never reaches the app.
///
/// A burst overruns the backend's queue, it drops what it could not deliver and says so
/// (macOS `kFSEventStreamEventFlagUserDropped`, Linux `IN_Q_OVERFLOW`). The category created right
/// after the burst is exactly what lands in that hole, so the watcher must either deliver its
/// events or report the rescan — silently delivering neither leaves the new category invisible.
#[test]
fn structural_change_survives_a_noisy_burst() {
	let tmp = TempDir::new().unwrap();
	std::fs::create_dir_all(tmp.path().join("notes")).unwrap();
	std::fs::create_dir_all(tmp.path().join("noise")).unwrap();

	let (events, push) = collector();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), push).unwrap();
	wait_until_armed(tmp.path(), &events);

	const NOISE: usize = 5000;
	for i in 0..NOISE {
		std::fs::write(tmp.path().join(format!("noise/f{i}.tmp")), "x").unwrap();
	}
	for i in 0..NOISE {
		std::fs::remove_file(tmp.path().join(format!("noise/f{i}.tmp"))).unwrap();
	}

	std::fs::create_dir_all(tmp.path().join("notes/new-category")).unwrap();
	std::fs::write(tmp.path().join("notes/new-category/_index.md"), "# new").unwrap();

	let reported = wait_for(
		|| {
			let evs = events.lock().unwrap();
			evs.iter().any(|e| e.rel_path.starts_with("notes/new-category")) || evs.iter().any(|e| matches!(e.kind, FsEventKind::Rescan))
		},
		Duration::from_secs(20),
	);

	assert!(reported, "the new category was neither delivered nor announced as a rescan");
	handle.stop();
}

/// Each delivered batch carries its stats, numbered from 1 without gaps, so the receiver can tell a
/// batch lost on the way from one that was never sent.
#[test]
fn delivered_batches_carry_numbered_stats() {
	let tmp = TempDir::new().unwrap();
	let batches: Arc<Mutex<Vec<WatchBatch>>> = Arc::new(Mutex::new(Vec::new()));
	let store = batches.clone();
	let handle = watch_workspace(scope_for(tmp.path()), opts_fast(), move |batch| store.lock().unwrap().push(batch)).unwrap();

	let delivered_two = wait_for(
		|| {
			let _ = std::fs::write(tmp.path().join("probe.md"), format!("{:?}", std::time::Instant::now()));
			wait_for(|| batches.lock().unwrap().len() >= 2, Duration::from_millis(200))
		},
		Duration::from_secs(10),
	);
	handle.stop();
	assert!(delivered_two, "watcher never delivered two batches");

	let batches = batches.lock().unwrap();
	for (i, batch) in batches.iter().enumerate() {
		assert_eq!(batch.stats.seq, i as u64 + 1, "batches out of sequence: {batches:?}");
		assert_eq!(batch.stats.emitted, batch.events.len());
		assert!(batch.stats.raw >= batch.stats.emitted);
	}
}

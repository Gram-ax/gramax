#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicU64;
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::sync::OnceLock;

use gramaxcore::commands as core;
use gramaxcore::scan::catalog::CatalogTreeDto;
use gramaxcore::scan::workspace::ScanOpts;
use gramaxcore::scan::workspace::WorkspaceEntryDto;
use gramaxcore::watch::FsEvent;
use gramaxcore::watch::WatchBatchStats;
use gramaxcore::watch::WatchHandle;
use gramaxcore::watch::WatchOpts;
use gramaxcore::Result as CoreResult;
use gramaxfs::commands as fs;
use gramaxfs::commands::FsScope;
use gramaxfs::DirStat;

use serde::Serialize;
use tauri::command;
use tauri::Emitter;
use tauri::EventTarget;
use tauri::Manager;
use tauri::Runtime;
use tauri::Window;
use tauri_otel_context::OtelContext;

use gramaxfs::error::Result;
use gramaxfs::FileInfo;

use crate::watch_registry::WatcherRegistry;

static WATCHERS: OnceLock<Mutex<WatcherRegistry<WatchHandle>>> = OnceLock::new();
static NEXT_WATCH_ID: AtomicU64 = AtomicU64::new(1);

fn watchers() -> &'static Mutex<WatcherRegistry<WatchHandle>> {
	WATCHERS.get_or_init(|| Mutex::new(WatcherRegistry::default()))
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FsEventPayload {
	id: u64,
	events: Vec<FsEvent>,
	stats: WatchBatchStats,
}

#[command]
pub(crate) fn read_dir(_otel: OtelContext, scope: FsScope, path: &Path) -> Result<Vec<String>> {
	fs::read_dir_names(scope, path)
}

/// Raw bytes, not a JSON array: a video is read a megabyte at a time.
/// Omitting the length reads through EOF, including for optional whole-file reads.
#[command(async)]
pub(crate) fn read_file_range(_otel: OtelContext, scope: FsScope, path: &Path, offset: u64, length: Option<usize>) -> Result<tauri::ipc::Response> {
	let bytes = match length {
		None if offset == 0 => fs::read(scope, path),
		length => fs::read_range(scope, path, offset, length.unwrap_or(usize::MAX)),
	};
	bytes.map(tauri::ipc::Response::new)
}

#[command]
pub(crate) fn read_link(_otel: OtelContext, scope: FsScope, path: &Path) -> Result<PathBuf> {
	fs::read_link(scope, path)
}

#[command]
pub(crate) fn make_dir(_otel: OtelContext, scope: FsScope, path: &Path, recursive: bool) -> Result<()> {
	fs::make_dir(scope, path, recursive)
}

#[command]
pub(crate) fn remove_dir(_otel: OtelContext, scope: FsScope, path: &Path, recursive: bool) -> Result<()> {
	fs::remove_dir(scope, path, recursive)
}

#[command]
pub(crate) fn hardlink(_otel: OtelContext, scope: FsScope, from: &Path, to: &Path) -> Result<()> {
	fs::hardlink(scope, from, to)
}

#[command]
pub(crate) fn getstat(_otel: OtelContext, scope: FsScope, path: &Path, follow_link: bool) -> Result<FileInfo> {
	fs::stat(scope, path, follow_link)
}

#[command]
pub(crate) fn rmfile(_otel: OtelContext, scope: FsScope, path: &Path) -> Result<()> {
	fs::rmfile(scope, path)
}

#[command]
pub(crate) fn exists(_otel: OtelContext, scope: FsScope, path: &Path) -> Result<bool> {
	fs::exists(scope, path)
}

#[command]
pub(crate) fn copy(_otel: OtelContext, scope: FsScope, from: &Path, to: &Path) -> Result<()> {
	fs::copy(scope, from, to)
}

#[command]
pub(crate) fn mv(_otel: OtelContext, scope: FsScope, from: &Path, to: &Path) -> Result<()> {
	fs::mv(scope, from, to)
}

#[command]
pub(crate) fn read_dir_stats(_otel: OtelContext, scope: FsScope, path: &Path) -> Result<Vec<DirStat>> {
	fs::read_dir_stats(scope, path)
}

#[command(async)]
pub(crate) fn delete_empty_dirs(_otel: OtelContext, scope: FsScope, path: &Path) -> Result<()> {
	fs::delete_empty_dirs(scope, path)
}

#[command(async)]
pub(crate) fn scan_workspace(_otel: OtelContext, scope: FsScope, path: &Path, opts: ScanOpts) -> CoreResult<Vec<WorkspaceEntryDto>> {
	core::scan_workspace(scope, path, &opts)
}

#[command(async)]
pub(crate) fn scan_catalog(
	_otel: OtelContext,
	scope: FsScope,
	path: &Path,
	docroot_rel: Option<PathBuf>,
	opts: ScanOpts,
) -> CoreResult<CatalogTreeDto> {
	core::scan_catalog(scope, path, docroot_rel.as_deref(), &opts)
}

#[command(async)]
pub(crate) fn watch_workspace<R: Runtime>(window: Window<R>, _otel: OtelContext, scope: FsScope, opts: Option<WatchOpts>) -> CoreResult<u64> {
	let FsScope::Disk { .. } = &scope else {
		return Err(gramaxcore::Error::Other("unsupported scope; only disk is supported".to_string()));
	};

	let id = NEXT_WATCH_ID.fetch_add(1, Ordering::SeqCst);
	let label = window.label().to_string();
	let window_app = window.app_handle().clone();
	// `emit` reaches every window, and each would apply this workspace's paths to its own catalogs.
	let target = EventTarget::webview_window(label.clone());

	let handle = core::watch_workspace(scope, opts.unwrap_or_default(), move |batch| {
		let count = batch.events.len();
		let payload = FsEventPayload {
			id,
			events: batch.events,
			stats: batch.stats,
		};
		if let Err(err) = window.emit_to(target.clone(), "fs-event", payload) {
			tracing::warn_span!(target: "fs-watch", "emit-failed", watcher_id = id, window = %window.label())
				.in_scope(|| tracing::warn!(target: "fs-watch", events = count, reason = %err, "emit-failed"));
		}
	})?;

	let replaced = watchers().lock().unwrap().insert(id, &label, handle);
	replaced.into_iter().for_each(WatchHandle::stop);
	// The window may have closed while the watch was starting; its `Destroyed` found nothing to stop.
	if window_app.get_webview_window(&label).is_none() {
		stop_window_watchers(&label);
	}
	Ok(id)
}

pub(crate) fn stop_window_watchers(window: &str) {
	let watchers = watchers().lock().unwrap().remove_window(window);
	watchers.into_iter().for_each(WatchHandle::stop);
}

#[command]
pub(crate) fn unwatch_workspace(_otel: OtelContext, id: u64) -> CoreResult<()> {
	if let Some(handle) = watchers().lock().unwrap().remove(id) {
		handle.stop();
	}

	Ok(())
}

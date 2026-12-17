use std::path::{Path, PathBuf};

use tauri::*;

mod mem;
mod opentelemetry;
mod tracing;

pub use mem::force_find_processes;
pub use mem::init_mem_watching;
pub use opentelemetry::flush_log_writer;
pub use tracing::init_tracing;
pub use tracing::reload_filter;

#[cfg(desktop)]
pub fn log_updater_event<R: Runtime>(app: &AppHandle<R>, event: &str) {
	let Ok(app_data_dir) = app.path().app_data_dir() else { return };
	if let Err(err) = gramax_opentelemetry::updater_log::append(&app_data_dir.join("logs"), event) {
		::tracing::warn!(target: "updater", "failed to append updater log: {err}");
	}
}

/// Hands the attempt id and this process's pid to the Windows installer about to be launched,
/// which logs them next to its own events (`nsis/updater-log.nsh`).
#[cfg(windows)]
pub fn hand_attempt_to_installer<R: Runtime>(app: &AppHandle<R>, attempt: &str) {
	let Ok(app_data_dir) = app.path().app_data_dir() else { return };
	let logs_dir = app_data_dir.join("logs");
	if let Err(err) = gramax_opentelemetry::updater_log::write_attempt(&logs_dir, attempt, std::process::id()) {
		::tracing::warn!(target: "updater", "failed to hand the update attempt to the installer: {err}");
	}
}

/// Takes the handoff back after an install that failed before its installer could read it.
#[cfg(windows)]
pub fn withdraw_attempt_from_installer<R: Runtime>(app: &AppHandle<R>) {
	let Ok(app_data_dir) = app.path().app_data_dir() else { return };
	let logs_dir = app_data_dir.join("logs");
	if let Err(err) = gramax_opentelemetry::updater_log::withdraw_attempt(&logs_dir, std::process::id()) {
		::tracing::warn!(target: "updater", "failed to withdraw the update attempt: {err}");
	}
}

const LATEST_FILE: &str = "gx-latest.ndjson";
const FILE_PREFIX: &str = "gx-";
const FILE_SUFFIX: &str = ".ndjson";
const FILE_TIME_FORMAT: &str = "%Y-%m-%d_%H-%M-%S";

#[derive(Clone, Copy)]
pub enum LogScope {
	Session,
	Today,
	Last7Days,
	All,
}

impl LogScope {
	fn archive_tag(self) -> &'static str {
		match self {
			LogScope::Session => "session",
			LogScope::Today => "today",
			LogScope::Last7Days => "7d",
			LogScope::All => "all",
		}
	}

	fn window_days(self) -> Option<i64> {
		match self {
			LogScope::Today => Some(1),
			LogScope::Last7Days => Some(7),
			_ => None,
		}
	}
}

fn window_start(days: i64) -> chrono::NaiveDateTime {
	let first_day = chrono::Local::now().date_naive() - chrono::Duration::days(days - 1);
	first_day.and_time(chrono::NaiveTime::MIN)
}

fn started_at(name: &str) -> Option<chrono::NaiveDateTime> {
	let stamp = name.strip_prefix(FILE_PREFIX)?.strip_suffix(FILE_SUFFIX)?;
	chrono::NaiveDateTime::parse_from_str(stamp, FILE_TIME_FORMAT).ok()
}

fn last_write(entry: &std::fs::DirEntry) -> Option<chrono::NaiveDateTime> {
	let modified = entry.metadata().ok()?.modified().ok()?;
	Some(chrono::DateTime::<chrono::Local>::from(modified).naive_local())
}

/// A long session rotates through several files, and their names sort by start time.
fn session_files(logs_dir: &Path, first: &Path) -> std::io::Result<Vec<PathBuf>> {
	let mut files = Vec::new();
	for entry in std::fs::read_dir(logs_dir)? {
		let path = entry?.path();
		let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default();
		let is_log = name != LATEST_FILE && name.starts_with(FILE_PREFIX) && name.ends_with(FILE_SUFFIX);
		if is_log && first.file_name().is_some_and(|f| path.file_name().is_some_and(|n| n >= f)) {
			files.push(path);
		}
	}
	files.sort();
	Ok(files)
}

fn scoped_files(logs_dir: &Path, scope: LogScope, current: Option<&Path>) -> std::io::Result<Vec<PathBuf>> {
	if let LogScope::Session = scope {
		let Some(first) = current else {
			let latest = logs_dir.join(LATEST_FILE);
			return Ok(if latest.exists() { vec![latest] } else { vec![] });
		};
		return session_files(logs_dir, first);
	}

	let start = scope.window_days().map(window_start);

	let mut files = Vec::new();
	for entry in std::fs::read_dir(logs_dir)? {
		let entry = entry?;
		let name = entry.file_name();
		let Some(name) = name.to_str() else { continue };

		if name == LATEST_FILE || !name.starts_with(FILE_PREFIX) || !name.ends_with(FILE_SUFFIX) {
			continue;
		}

		let path = entry.path();

		let included = match start {
			None => true,
			Some(start) => {
				current.is_some_and(|c| c == path.as_path())
					|| match (last_write(&entry), started_at(name)) {
						(None, None) => true,
						(end, begin) => end.is_some_and(|t| t >= start) || begin.is_some_and(|t| t >= start),
					}
			}
		};

		if included {
			files.push(path);
		}
	}

	files.sort();
	Ok(files)
}

/// The log files of a scope as text, for an archive the app builds and sends itself.
// The whole answer crosses IPC as one string per file: two files at the size a log rotates at.
const READ_LOGS_LIMIT: u64 = 64 * 1024 * 1024;

pub fn read_logs<R: Runtime>(app: &AppHandle<R>, scope: LogScope) -> tauri::Result<Vec<(String, String)>> {
	logs_of(app, scope, Some(READ_LOGS_LIMIT))?
		.into_iter()
		.map(|file| {
			let name = file.file_name().and_then(|name| name.to_str()).unwrap_or("log.ndjson").to_string();
			Ok((name, String::from_utf8_lossy(&std::fs::read(&file)?).into_owned()))
		})
		.collect()
}

/// `files` go oldest first, as their names sort. A crash is in the newest ones, so the oldest are what a limit drops.
fn newest_within(files: Vec<PathBuf>, limit: u64) -> Vec<PathBuf> {
	let mut total = 0;
	let mut kept: Vec<PathBuf> = files
		.into_iter()
		.rev()
		.take_while(|file| {
			total += std::fs::metadata(file).map(|meta| meta.len()).unwrap_or(0);
			total <= limit
		})
		.collect();
	kept.reverse();
	kept
}

/// The session files of a scope, the newest within `limit` when there is one, and the updater's logs.
fn archive_files(logs_dir: &Path, scope: LogScope, current: Option<&Path>, limit: Option<u64>) -> std::io::Result<Vec<PathBuf>> {
	let files = scoped_files(logs_dir, scope, current)?;
	let mut files = match limit {
		Some(limit) => newest_within(files, limit),
		None => files,
	};
	files.extend(gramax_opentelemetry::updater_log::log_files(logs_dir));
	Ok(files)
}

/// The log files of a scope, once what the writer holds is on disk.
fn logs_of<R: Runtime>(app: &AppHandle<R>, scope: LogScope, limit: Option<u64>) -> tauri::Result<Vec<PathBuf>> {
	let logs_dir = app.path().app_data_dir()?.join("logs");
	if !logs_dir.exists() {
		return Ok(vec![]);
	}

	self::opentelemetry::flush_log_writer();

	Ok(archive_files(&logs_dir, scope, self::tracing::current_log_file(), limit)?)
}

pub fn collect_logs<R: Runtime>(app: &AppHandle<R>, scope: LogScope) -> tauri::Result<()> {
	use crate::error::ShowError as _;
	use std::io::BufWriter;
	use tauri_plugin_dialog::DialogExt;

	let files = logs_of(app, scope, None)?;
	if files.is_empty() {
		return Ok(());
	}

	let archive_name = format!("logs-{}-{}.tar.xz", scope.archive_tag(), chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"));

	let mut data = vec![];
	let mut tar = tar::Builder::new(&mut data);
	for file in &files {
		let entry_name = file.file_name().and_then(|n| n.to_str()).unwrap_or("log.ndjson");
		tar.append_path_with_name(file, format!("logs/{entry_name}"))?;
	}
	tar.finish()?;

	let Some(out_path) = app
		.dialog()
		.file()
		.set_file_name(&archive_name)
		.set_can_create_directories(true)
		.blocking_save_file()
	else {
		return Ok(());
	};

	drop(tar);

	let Ok(out_path) = out_path.into_path() else { return Ok(()) };

	let file = std::fs::File::options().create_new(true).write(true).open(out_path)?;
	let mut writer = BufWriter::new(file);
	_ = lzma_rs::xz_compress(&mut std::io::Cursor::new(data), &mut writer).or_show();

	Ok(())
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::time::SystemTime;

	#[test]
	fn read_limit_drops_the_oldest_files_first() {
		let dir = temp_dir("read-limit");
		let files: Vec<PathBuf> = ["old", "middle", "new"]
			.iter()
			.map(|name| {
				let file = dir.join(name);
				std::fs::write(&file, [0u8; 10]).unwrap();
				file
			})
			.collect();

		assert_eq!(newest_within(files.clone(), 20), files[1..].to_vec());
		assert_eq!(newest_within(files.clone(), 30), files);
		assert!(newest_within(files, 5).is_empty());
	}

	fn temp_dir(name: &str) -> PathBuf {
		let dir = std::env::temp_dir().join(format!("gramax-logs-test-{}", std::process::id())).join(name);
		_ = std::fs::remove_dir_all(&dir);
		std::fs::create_dir_all(&dir).unwrap();
		dir
	}

	fn noon(days_ago: i64) -> chrono::NaiveDateTime {
		let day = chrono::Local::now().date_naive() - chrono::Duration::days(days_ago);
		day.and_hms_opt(12, 0, 0).unwrap()
	}

	fn log_file(dir: &Path, started_days_ago: i64, written_days_ago: i64) -> PathBuf {
		let path = dir.join(format!("gx-{}.ndjson", noon(started_days_ago).format(FILE_TIME_FORMAT)));
		std::fs::write(&path, "{}\n").unwrap();

		let written: SystemTime = noon(written_days_ago).and_local_timezone(chrono::Local).earliest().unwrap().into();
		std::fs::File::options().write(true).open(&path).unwrap().set_modified(written).unwrap();

		path
	}

	fn names(files: &[PathBuf]) -> Vec<String> {
		files.iter().map(|f| f.file_name().unwrap().to_str().unwrap().to_string()).collect()
	}

	#[test]
	fn today_takes_session_started_earlier() {
		let dir = temp_dir("today-running");
		let running = log_file(&dir, 3, 0);

		let files = scoped_files(&dir, LogScope::Today, None).unwrap();

		assert_eq!(names(&files), names(&[running]));
	}

	#[test]
	fn today_skips_session_finished_earlier() {
		let dir = temp_dir("today-finished");
		log_file(&dir, 3, 3);

		let files = scoped_files(&dir, LogScope::Today, None).unwrap();

		assert!(files.is_empty(), "{:?}", names(&files));
	}

	#[test]
	fn today_takes_current_session_without_fresh_writes() {
		let dir = temp_dir("today-current");
		let current = log_file(&dir, 1, 1);

		let files = scoped_files(&dir, LogScope::Today, Some(&current)).unwrap();

		assert_eq!(names(&files), names(&[current]));
	}

	#[test]
	fn last_7_days_covers_calendar_window() {
		let dir = temp_dir("7d");
		let inside = log_file(&dir, 6, 6);
		log_file(&dir, 8, 8);

		let files = scoped_files(&dir, LogScope::Last7Days, None).unwrap();

		assert_eq!(names(&files), names(&[inside]));
	}

	#[test]
	fn all_takes_every_file_except_latest_link() {
		let dir = temp_dir("all");
		let old = log_file(&dir, 40, 40);
		let fresh = log_file(&dir, 0, 0);
		std::fs::write(dir.join(LATEST_FILE), "{}\n").unwrap();
		std::fs::write(dir.join("readme.txt"), "not a log").unwrap();

		let mut expected = names(&[old, fresh]);
		expected.sort();

		assert_eq!(names(&scoped_files(&dir, LogScope::All, None).unwrap()), expected);
	}

	#[test]
	fn session_prefers_current_file_over_latest_link() {
		let dir = temp_dir("session");
		let current = log_file(&dir, 2, 0);
		std::fs::write(dir.join(LATEST_FILE), "{}\n").unwrap();

		let files = scoped_files(&dir, LogScope::Session, Some(&current)).unwrap();

		assert_eq!(names(&files), names(&[current]));
	}

	#[test]
	fn session_takes_every_file_it_rotated_through() {
		let dir = temp_dir("session-rotated");
		let before = log_file(&dir, 3, 0);
		let first = log_file(&dir, 2, 0);
		let rotated = log_file(&dir, 1, 0);

		let files = scoped_files(&dir, LogScope::Session, Some(&first)).unwrap();

		assert_eq!(names(&files), names(&[first, rotated]));
		assert!(!names(&files).contains(&names(&[before])[0]));
	}

	#[test]
	fn session_falls_back_to_latest_link() {
		let dir = temp_dir("session-fallback");
		std::fs::write(dir.join(LATEST_FILE), "{}\n").unwrap();

		let files = scoped_files(&dir, LogScope::Session, None).unwrap();

		assert_eq!(names(&files), vec![LATEST_FILE.to_string()]);
	}

	#[test]
	fn archive_always_includes_updater_logs_regardless_of_scope() {
		use gramax_opentelemetry::updater_log::{INSTALLER_LOG_FILE, UPDATER_LOG_FILE};

		let dir = temp_dir("updater-log");
		std::fs::write(dir.join(UPDATER_LOG_FILE), "2026-11-23T13:15:02Z [app] startup version=2026.11.1\n").unwrap();
		std::fs::write(dir.join(INSTALLER_LOG_FILE), "2026-11-23T13:15:02Z [nsis] postinstall\r\n").unwrap();
		log_file(&dir, 5, 5);
		let expected = vec![UPDATER_LOG_FILE.to_string(), INSTALLER_LOG_FILE.to_string()];

		let today = archive_files(&dir, LogScope::Today, None, None).unwrap();
		assert_eq!(names(&today), expected);

		let session = archive_files(&dir, LogScope::Session, None, None).unwrap();
		assert_eq!(names(&session), expected);
	}
}

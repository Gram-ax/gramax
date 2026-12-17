use std::io::BufWriter;
use std::io::Write;
use std::path::Path;
use std::path::PathBuf;
use std::sync::OnceLock;

use tracing::level_filters::LevelFilter;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::reload;
use tracing_subscriber::util::SubscriberInitExt;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::Registry;

use tauri::*;

const MAX_FILE_COUNT: usize = 10;
/// With `MAX_FILE_COUNT`, the most the logs folder can take: a firehose session overwrites its own start, not the disk.
const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;

static FILTER_RELOAD_HANDLE: OnceLock<reload::Handle<EnvFilter, Registry>> = OnceLock::new();
static CURRENT_LOG_FILE: OnceLock<PathBuf> = OnceLock::new();

pub fn current_log_file() -> Option<&'static Path> {
	CURRENT_LOG_FILE.get().map(PathBuf::as_path)
}

/// Live-reload the min tracing level without restart (backs the runtime otel level switch from JS).
/// Crate-scoped `RUST_LOG` directives (`crate=level`) are preserved; only the global level is replaced.
pub fn reload_filter(directive: &str) -> std::result::Result<(), String> {
	let handle = FILTER_RELOAD_HANDLE.get().ok_or_else(|| "tracing is not initialized".to_string())?;

	let scoped = std::env::var("RUST_LOG")
		.unwrap_or_default()
		.split(',')
		.filter(|d| d.contains('='))
		.collect::<Vec<_>>()
		.join(",");
	let directives = if scoped.is_empty() {
		directive.to_string()
	} else {
		format!("{directive},{scoped}")
	};

	let filter = EnvFilter::builder().parse(directives).map_err(|err| err.to_string())?;
	handle.reload(filter).map_err(|err| err.to_string())
}

pub fn init_tracing<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
	let filter = tracing_subscriber::EnvFilter::try_from_default_env()
		.unwrap_or(EnvFilter::builder().with_default_directive(LevelFilter::INFO.into()).from_env_lossy());

	let (filter, reload_handle) = reload::Layer::new(filter);
	let _ = FILTER_RELOAD_HANDLE.set(reload_handle);

	let logs_dir = app.path().app_data_dir()?.join("logs");
	let log_file = RotatingLogFile::open(logs_dir, MAX_FILE_BYTES)?;
	let log_sender = crate::logging::opentelemetry::spawn_log_writer(log_file);

	crate::logging::opentelemetry::register_js_listener(app, log_sender.clone());

	tracing_subscriber::registry()
		.with(filter)
		.with(crate::logging::opentelemetry::open_telemetry(log_sender))
		.init();

	Ok(())
}

pub struct RotatingLogFile {
	dir: PathBuf,
	file: BufWriter<std::fs::File>,
	written: u64,
	max_bytes: u64,
}

impl RotatingLogFile {
	fn open(dir: PathBuf, max_bytes: u64) -> std::io::Result<Self> {
		let file = create_log_file(&dir)?;
		Ok(Self {
			dir,
			file,
			written: 0,
			max_bytes,
		})
	}

	pub fn write_line(&mut self, line: &str) {
		let _ = writeln!(self.file, "{line}");
		self.written += line.len() as u64 + 1;
		if self.written < self.max_bytes {
			return;
		}

		self.flush();
		if let Ok(file) = create_log_file(&self.dir) {
			self.file = file;
			self.written = 0;
		}
	}

	pub fn flush(&mut self) {
		let _ = self.file.flush();
	}
}

fn create_log_file(dir: &PathBuf) -> std::io::Result<BufWriter<std::fs::File>> {
	std::fs::create_dir_all(dir)?;

	let latest_path = dir.join("gx-latest.ndjson");
	_ = std::fs::remove_file(&latest_path);

	let mut files = Vec::new();

	for entry in std::fs::read_dir(dir)? {
		let entry = entry?;
		if entry.file_name().to_str().is_some_and(|name| name.ends_with(".json")) {
			let _ = std::fs::remove_file(entry.path());
		}

		if entry
			.file_name()
			.to_str()
			.is_some_and(|name| name.starts_with("gx-") && name.ends_with(".ndjson") && name != "gx-latest.ndjson")
		{
			files.push(entry);
		}
	}

	files.sort_by_key(|f| f.file_name());

	if files.len() >= MAX_FILE_COUNT {
		for file in &files[..files.len() - MAX_FILE_COUNT + 1] {
			let _ = std::fs::remove_file(file.path());
		}
	}

	// The name carries the start time to the second, and a rotation can come within one.
	let mut started = chrono::Local::now();
	let mut log_path = dir.join(format!("gx-{}.ndjson", started.format("%Y-%m-%d_%H-%M-%S")));
	while log_path.exists() {
		started += chrono::Duration::seconds(1);
		log_path = dir.join(format!("gx-{}.ndjson", started.format("%Y-%m-%d_%H-%M-%S")));
	}

	let file = std::fs::File::options().append(true).create(true).open(&log_path)?;

	let _ = CURRENT_LOG_FILE.set(log_path.clone());
	let _ = std::fs::hard_link(&log_path, &latest_path);

	Ok(BufWriter::new(file))
}

#[cfg(test)]
mod tests {
	use super::*;

	fn temp_dir(name: &str) -> PathBuf {
		let dir = std::env::temp_dir().join(format!("gx-rotating-log-{name}-{}", std::process::id()));
		let _ = std::fs::remove_dir_all(&dir);
		std::fs::create_dir_all(&dir).unwrap();
		dir
	}

	fn log_files(dir: &Path) -> Vec<String> {
		let mut names: Vec<String> = std::fs::read_dir(dir)
			.unwrap()
			.filter_map(|e| e.ok()?.file_name().into_string().ok())
			.filter(|name| name != "gx-latest.ndjson")
			.collect();
		names.sort();
		names
	}

	#[test]
	fn a_line_is_on_disk_after_flush() {
		let dir = temp_dir("flush");
		let mut log = RotatingLogFile::open(dir.clone(), 1024).unwrap();

		log.write_line("{\"a\":1}");
		log.flush();

		let content = std::fs::read_to_string(dir.join(&log_files(&dir)[0])).unwrap();
		assert_eq!(content, "{\"a\":1}\n");
	}

	#[test]
	fn a_full_file_stops_growing() {
		let dir = temp_dir("rotate");
		let mut log = RotatingLogFile::open(dir.clone(), 100).unwrap();

		for _ in 0..50 {
			log.write_line(&"x".repeat(9));
		}
		log.flush();

		let file = dir.join(&log_files(&dir)[0]);
		assert!(std::fs::metadata(file).unwrap().len() <= 100, "the file was cut at the limit");
	}
}

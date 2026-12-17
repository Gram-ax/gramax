pub mod backend;
pub mod error;

pub mod commands;
pub mod compress;

use std::fs::Metadata;
use std::time::SystemTime;
use std::time::UNIX_EPOCH;

pub use error::Result;
use serde::Serialize;

#[macro_use]
extern crate tracing;

/// Suppresses OpenTelemetry span export for the current scope when no parent span
/// is active. Filesystem work runs on rayon workers and background threads where
/// the caller's trace context does not survive the thread hop; without this such
/// `#[instrument]` fs calls emit orphan root spans that flood the logs. When a
/// parent span is active (a real traced request on this thread) nothing is
/// suppressed and the span is exported as its child. Hold the returned guard for
/// the duration of the fs work.
#[must_use]
pub fn suppress_orphan_telemetry() -> Option<opentelemetry::ContextGuard> {
	use opentelemetry::trace::TraceContextExt;
	(!opentelemetry::Context::current().has_active_span()).then(opentelemetry::Context::enter_telemetry_suppressed_scope)
}

#[derive(Serialize, Debug)]
pub struct FileInfo {
	#[serde(rename = "type")]
	file_kind: String,
	size: u64,
	#[serde(rename = "ctimeMs")]
	created: u128,
	#[serde(rename = "mtimeMs")]
	modified: u128,
	#[serde(skip_serializing_if = "Option::is_none")]
	signature: Option<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DirStat {
	pub name: String,
	#[serde(flatten)]
	pub stat: FileInfo,
}

unsafe impl Send for FileInfo {}

unsafe impl Send for DirStat {}

impl FileInfo {
	pub fn is_dir(&self) -> bool {
		self.file_kind == "dir"
	}

	pub fn is_file(&self) -> bool {
		self.file_kind == "file"
	}

	pub fn is_symlink(&self) -> bool {
		self.file_kind == "symbolic"
	}

	pub fn size(&self) -> u64 {
		self.size
	}

	pub fn modified_ms(&self) -> u128 {
		self.modified
	}

	pub fn created_ms(&self) -> u128 {
		self.created
	}

	/// Tells one version of a file from another without reading it; `None` where the file system cannot.
	pub fn signature(&self) -> Option<&str> {
		self.signature.as_deref()
	}

	pub fn new_raw(file_kind: String, size: u64, created: u128, modified: u128) -> Self {
		Self {
			file_kind,
			size,
			created,
			modified,
			signature: None,
		}
	}

	pub fn new(meta: Metadata, path: &std::path::Path) -> Result<Self> {
		let kind = if meta.is_file() {
			"file"
		} else if meta.is_dir() {
			"dir"
		} else {
			"symbolic"
		};

		let info = FileInfo {
			file_kind: kind.into(),
			size: meta.len(),
			created: meta
				.created()
				.unwrap_or(SystemTime::now())
				.duration_since(UNIX_EPOCH)
				.unwrap_or_default()
				.as_millis(),
			modified: meta.modified()?.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis(),
			signature: if meta.is_file() { signature::of(&meta, path) } else { None },
		};

		Ok(info)
	}
}

mod signature;

#[cfg(feature = "test-support")]
pub use signature::settle_signatures_after;

use serde::Deserialize;
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEvent {
	pub rel_path: String,
	pub kind: FsEventKind,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum FsEventKind {
	Created,
	Modified,
	Removed,
	Renamed {
		from: String,
	},
	/// The backend dropped events and the ones it lost are unrecoverable. Carries no path: the
	/// receiver has to re-read the whole watch root.
	Rescan,
}

/// What happened to one debounced batch on its way from the backend to `on_batch`. Travels with the
/// events so the receiver can log why a change it expected never arrived.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchBatchStats {
	/// Numbers delivered batches of one watcher; a gap on the receiving side is a lost delivery.
	pub seq: u64,
	pub raw: usize,
	pub excluded: usize,
	pub outside_root: usize,
	pub unmapped: usize,
	pub renames_coalesced: usize,
	pub duplicates: usize,
	pub rescan: bool,
	pub emitted: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WatchBatch {
	pub events: Vec<FsEvent>,
	pub stats: WatchBatchStats,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchOpts {
	#[serde(default = "default_excludes")]
	pub excludes: Vec<String>,
	#[serde(default = "default_debounce")]
	pub debounce_ms: u64,
}

fn default_excludes() -> Vec<String> {
	vec![".git".to_string(), "node_modules".to_string(), ".DS_Store".to_string()]
}

fn default_debounce() -> u64 {
	300
}

impl Default for WatchOpts {
	fn default() -> Self {
		Self {
			excludes: default_excludes(),
			debounce_ms: default_debounce(),
		}
	}
}

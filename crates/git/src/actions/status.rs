use std::collections::HashMap;
use std::collections::HashSet;
use std::path::Path;
use std::path::PathBuf;

use git2::*;
use serde::Deserialize;
use serde::Serialize;

use crate::creds::Creds;
use crate::prelude::Repo;
use crate::Result;
use crate::ShortInfo;

use super::diff::Diff;
use super::diff::DiffCompareOptions;
use super::diff::DiffConfig;

const TAG: &str = "git:status";

pub trait Status {
	fn status(&self, index: bool) -> Result<Statuses<'_>>;
	fn status_file<P: AsRef<Path>>(&self, path: P) -> Result<StatusEntry>;
	fn status_info(&self, index: bool, with_stats: bool, with_article_conflicts: bool) -> Result<StatusInfo>;
}

#[derive(Serialize, PartialEq, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub enum StatusEntry {
	Current,
	Delete,
	New,
	Modified,
	Rename,
	Conflict,
	Unknown,
}

#[derive(Serialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatusInfoEntry {
	pub path: PathBuf,
	pub status: StatusEntry,
	pub added: usize,
	pub deleted: usize,
	#[serde(skip_serializing_if = "Option::is_none")]
	pub unresolved_count: Option<usize>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatusInfo(pub Vec<StatusInfoEntry>);

impl std::fmt::Display for StatusInfo {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		for entry in itertools::intersperse(self.0.iter().map(|e| format!("{}({:?})", e.path.display(), e.status)), ", ".to_string()) {
			f.write_str(&entry)?;
		}

		Ok(())
	}
}

impl StatusInfo {
	pub fn entries(&self) -> &Vec<StatusInfoEntry> {
		&self.0
	}
}

impl From<git2::StatusEntry<'_>> for StatusInfoEntry {
	fn from(value: git2::StatusEntry) -> Self {
		Self {
			path: PathBuf::from(value.path().unwrap_or_default()),
			status: value.status().into(),
			added: 0,
			deleted: 0,
			unresolved_count: None,
		}
	}
}

impl From<git2::Status> for StatusEntry {
	fn from(value: git2::Status) -> Self {
		use git2::Status as S;

		match value {
			S::CURRENT => StatusEntry::Current,
			S::CONFLICTED => StatusEntry::Conflict,
			S::INDEX_NEW | S::WT_NEW => StatusEntry::New,
			S::INDEX_DELETED | S::WT_DELETED => StatusEntry::Delete,
			S::INDEX_RENAMED | S::WT_RENAMED => StatusEntry::Rename,
			S::INDEX_MODIFIED | S::WT_MODIFIED => StatusEntry::Modified,
			_ => StatusEntry::Unknown,
		}
	}
}

impl<'d> From<DiffDelta<'d>> for StatusInfoEntry {
	fn from(value: DiffDelta<'d>) -> Self {
		Self {
			path: value.new_file().path().unwrap_or(Path::new("")).to_path_buf(),
			status: value.status().into(),
			added: 0,
			deleted: 0,
			unresolved_count: None,
		}
	}
}

impl From<Delta> for StatusEntry {
	fn from(value: Delta) -> Self {
		match value {
			Delta::Unmodified => StatusEntry::Current,
			Delta::Added | Delta::Copied => StatusEntry::New,
			Delta::Deleted => StatusEntry::Delete,
			Delta::Modified => StatusEntry::Modified,
			Delta::Renamed => StatusEntry::Rename,
			Delta::Conflicted => StatusEntry::Conflict,
			_ => StatusEntry::Unknown,
		}
	}
}

impl<'s> ShortInfo<'s, StatusInfo> for Statuses<'s> {
	fn short_info(&self) -> Result<StatusInfo> {
		let statuses = self.iter().map(StatusInfoEntry::from).collect();
		Ok(StatusInfo(statuses))
	}
}

impl<C: Creds> Status for Repo<'_, C> {
	fn status(&self, index: bool) -> Result<Statuses<'_>> {
		let mut opts = StatusOptions::default();

		opts
			.include_unmodified(false)
			.include_ignored(false)
			.include_untracked(true)
			.exclude_submodules(true)
			.recurse_untracked_dirs(true)
			.show(if index { StatusShow::Index } else { StatusShow::IndexAndWorkdir });

		Ok(self.0.statuses(Some(&mut opts))?)
	}

	fn status_file<P: AsRef<Path>>(&self, path: P) -> Result<StatusEntry> {
		info!(target: TAG, "status file: {}", path.as_ref().display());
		match self.0.status_file(path.as_ref()) {
			Ok(status) => Ok(status.into()),
			// git knows nothing about the path — it is neither in the index nor on disk.
			// A full status reports the same thing by simply omitting the entry.
			Err(err) if err.code() == git2::ErrorCode::NotFound => Ok(StatusEntry::Current),
			Err(err) => Err(err.into()),
		}
	}

	fn status_info(&self, index: bool, with_stats: bool, with_article_conflicts: bool) -> Result<StatusInfo> {
		let mut status = if with_stats {
			let status = self.status(index)?.short_info()?;
			// One diff, not two: `Tree2Workdir` is `diff_tree_to_workdir_with_index`, so it already
			// carries whatever is staged. Adding the index diff on top counted every staged hunk twice,
			// and since every environment but web stages before reading the status, that was most of them.
			let compare = if index {
				DiffCompareOptions::Tree2Index { tree: None }
			} else {
				DiffCompareOptions::Tree2Workdir { tree: None }
			};
			let diff = self.diff(DiffConfig {
				compare,
				use_merge_base: true,
				renames: true,
				pathspecs: None,
			})?;

			let mut stats_by_path = HashMap::<PathBuf, (usize, usize)>::new();
			for file in diff.files {
				let stats = stats_by_path.entry(file.path).or_default();
				stats.0 += file.added;
				stats.1 += file.deleted;
			}

			let mut seen = HashSet::new();
			let mut result = Vec::new();
			for entry in status.0 {
				if !seen.insert(entry.path.clone()) {
					continue;
				}
				let (added, deleted) = stats_by_path.get(&entry.path).copied().unwrap_or_default();
				result.push(StatusInfoEntry {
					path: entry.path,
					status: entry.status,
					added,
					deleted,
					unresolved_count: None,
				});
			}
			StatusInfo(result)
		} else {
			self.status(index)?.short_info()?
		};

		if with_article_conflicts {
			let mut conflicts = unresolved_article_conflicts(self.repo())?;
			for entry in &mut status.0 {
				if let Some(unresolved_count) = conflicts.remove(&entry.path) {
					entry.status = StatusEntry::Conflict;
					entry.unresolved_count = Some(unresolved_count);
				}
			}
			status.0.extend(conflicts.into_iter().map(|(path, unresolved_count)| StatusInfoEntry {
				path,
				status: StatusEntry::Conflict,
				added: 0,
				deleted: 0,
				unresolved_count: Some(unresolved_count),
			}));
		}

		Ok(status)
	}
}

#[derive(Deserialize)]
struct ArticleConflictManifest {
	files: HashMap<PathBuf, ArticleConflictRecord>,
	version: u8,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ArticleConflictRecord {
	#[serde(default = "default_unresolved_count")]
	unresolved_count: usize,
}

fn default_unresolved_count() -> usize {
	1
}

/// Reads what the app froze; a file it cannot make sense of means no overlay, not a failed status.
///
/// The status feeds the changes list, the publish panel and the index service — everything the reader
/// sees about the catalog. Publication reads this same file through the app's own reader and refuses
/// while that reader cannot use it, so failing soft here costs the conflict marks and nothing else.
fn unresolved_article_conflicts(repo: &Repository) -> Result<HashMap<PathBuf, usize>> {
	let path = repo.path().join("gramax/conflicts.json");
	let json = match std::fs::read_to_string(path) {
		Ok(json) => json,
		Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(HashMap::new()),
		Err(error) => return Err(error.into()),
	};
	let manifest: ArticleConflictManifest = match serde_json::from_str(&json) {
		Ok(manifest) => manifest,
		Err(error) => {
			warn!(target: TAG, "unreadable conflict manifest: {error}");
			return Ok(HashMap::new());
		}
	};
	if manifest.version != 1 {
		warn!(target: TAG, "conflict manifest version {} is not one this build reads", manifest.version);
		return Ok(HashMap::new());
	}
	Ok(
		manifest
			.files
			.into_iter()
			.filter_map(|(path, conflict)| (conflict.unresolved_count > 0).then_some((path, conflict.unresolved_count)))
			.collect(),
	)
}

use std::cell::RefCell;
use std::collections::BTreeSet;
use std::path::Path;
use std::path::PathBuf;

use git2::*;

use serde::Deserialize;
use serde::Serialize;

use crate::creds::Creds;
use crate::error::OrUtf8Err;
use crate::prelude::Repo;
use crate::utils::blob;
use crate::OidInfo;
use crate::Result;

use crate::actions::status::StatusEntry;

const TAG: &str = "git:diff";

pub trait Diff {
	fn conflicts(&self) -> Result<Vec<IndexConflict>>;
	fn diff(&self, opts: DiffConfig) -> Result<DiffTree2TreeInfo>;
}

#[derive(Deserialize, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "type")]
pub enum DiffCompareOptions {
	#[serde(rename = "tree")]
	Tree2Tree { new: OidInfo, old: OidInfo },
	#[serde(rename = "workdir")]
	Tree2Workdir { tree: Option<OidInfo> },
	#[serde(rename = "index")]
	Tree2Index { tree: Option<OidInfo> },
}

impl Default for DiffCompareOptions {
	fn default() -> Self {
		Self::Tree2Workdir { tree: None }
	}
}

#[derive(Deserialize, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiffConfig {
	#[serde(default)]
	pub compare: DiffCompareOptions,
	#[serde(default = "default_use_merge_base")]
	pub use_merge_base: bool,
	pub renames: bool,
	#[serde(default)]
	pub pathspecs: Option<Vec<String>>,
}

fn default_use_merge_base() -> bool {
	true
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
	pub content: String,
	pub status: StatusEntry,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiffTree2TreeInfo {
	pub has_changes: bool,
	pub added: usize,
	pub deleted: usize,
	pub merge_base: Option<OidInfo>,
	pub files: Vec<DiffTree2TreeFile>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiffTree2TreeFile {
	pub path: PathBuf,
	pub old_path: Option<PathBuf>,
	pub status: StatusEntry,
	pub added: usize,
	pub deleted: usize,
	pub size: usize,
	pub is_lfs: bool,
}

impl<C: Creds> Diff for Repo<'_, C> {
	fn conflicts(&self) -> Result<Vec<IndexConflict>> {
		let index = self.0.index()?;
		let mut conflicts = vec![];
		for conflict in index.conflicts()? {
			conflicts.push(conflict?);
		}
		Ok(conflicts)
	}

	fn diff(&self, opts: DiffConfig) -> Result<DiffTree2TreeInfo> {
		let merge_base = self.diff_find_merge_base(&opts)?;

		let create_diff = |paths| match merge_base {
			Some(merge_base) => self.diff_using_merge_base(merge_base, &opts, paths),
			None => self.diff_without_merge_base(&opts, paths),
		};
		let mut diff = create_diff(None)?;

		if opts.renames {
			let (mut exact_paths, mut small_paths) = self.diff_rename_paths(&diff, &opts.compare)?;
			let mut find_opts = DiffFindOptions::new();
			find_opts.renames(true);
			// Similarity detection loads whole blobs, independently of DiffOptions::max_size.
			find_opts.exact_match_only(!exact_paths.is_empty());
			diff.find_similar(Some(&mut find_opts))?;

			if !exact_paths.is_empty() && !small_paths.is_empty() {
				loop {
					let mut protected = BTreeSet::new();
					for delta in diff.deltas().filter(|delta| delta.status() == Delta::Renamed) {
						let old = delta.old_file();
						let new = delta.new_file();
						if [old.path(), new.path()].into_iter().flatten().any(|path| exact_paths.contains(path)) {
							for path in [old.path(), new.path()].into_iter().flatten().flat_map(Path::ancestors) {
								if small_paths.remove(path) {
									protected.insert(path.to_path_buf());
								}
							}
						}
					}
					if protected.is_empty() {
						break;
					}
					exact_paths.extend(protected);
				}
				if small_paths.is_empty() {
					return self.collect_diff_deltas(diff, merge_base);
				}
				let mut small_diff = create_diff(Some(&small_paths))?;
				find_opts.exact_match_only(false);
				small_diff.find_similar(Some(&mut find_opts))?;

				let mut result = self.collect_diff_deltas(diff, merge_base)?;
				let small_result = self.collect_diff_deltas(small_diff, merge_base)?;
				result
					.files
					.retain(|file| exact_paths.contains(&file.path) || file.old_path.as_ref().is_some_and(|path| exact_paths.contains(path)));
				result.files.extend(small_result.files);
				result.files.sort_by(|a, b| a.path.cmp(&b.path));
				result.added = result.files.iter().map(|file| file.added).sum();
				result.deleted = result.files.iter().map(|file| file.deleted).sum();
				result.has_changes = result.added + result.deleted > 0;
				return Ok(result);
			}
		}

		self.collect_diff_deltas(diff, merge_base)
	}
}

impl<C: Creds> Repo<'_, C> {
	fn diff_rename_paths(&self, diff: &git2::Diff<'_>, compare: &DiffCompareOptions) -> Result<(BTreeSet<PathBuf>, BTreeSet<PathBuf>)> {
		let mut paths = BTreeSet::new();
		let mut large_paths = BTreeSet::new();
		let odb = self.0.odb()?;
		for delta in diff.deltas() {
			for (is_workdir, file) in [
				(false, delta.old_file()),
				(matches!(compare, DiffCompareOptions::Tree2Workdir { .. }), delta.new_file()),
			] {
				let Some(path) = file.path() else { continue };
				paths.insert(path.to_path_buf());
				if !matches!(file.mode(), FileMode::Blob | FileMode::BlobExecutable | FileMode::Link) {
					continue;
				}
				let size = if is_workdir || file.id().is_zero() {
					file.size()
				} else {
					odb.read_header(file.id())?.0 as u64
				};
				if size > blob::DIFF_MAX_BLOB_SIZE as u64 {
					large_paths.insert(path.to_path_buf());
				}
			}
		}
		// Literal pathspecs include descendants, even when wildcard matching is disabled.
		let exact_paths = large_paths
			.iter()
			.flat_map(|path| path.ancestors())
			.filter(|path| paths.contains(*path))
			.map(Path::to_path_buf)
			.collect::<BTreeSet<_>>();
		paths.retain(|path| !exact_paths.contains(path));
		Ok((exact_paths, paths))
	}

	fn diff_find_merge_base(&self, opts: &DiffConfig) -> Result<Option<Oid>> {
		if !opts.use_merge_base {
			return Ok(None);
		}

		let merge_base = match &opts.compare {
			DiffCompareOptions::Tree2Tree { new, old } => {
				let old_oid = old.parse()?;
				let new_oid = new.parse()?;
				self.0.merge_base(old_oid, new_oid)?
			}
			DiffCompareOptions::Tree2Workdir { tree } | DiffCompareOptions::Tree2Index { tree } => {
				let head_commit = self.0.head()?.peel_to_commit()?;
				let Some(tree_oid) = tree.as_ref().map(|t| t.parse()) else {
					return Ok(None);
				};
				self.0.merge_base(head_commit.id(), tree_oid?)?
			}
		};

		Ok(Some(merge_base))
	}

	fn diff_without_merge_base(&self, opts: &DiffConfig, literal_paths: Option<&BTreeSet<PathBuf>>) -> Result<git2::Diff<'_>> {
		let mut diff_opts = blob::diff_options();
		diff_opts.context_lines(0).ignore_submodules(true);

		if let Some(paths) = literal_paths {
			diff_opts.disable_pathspec_match(true);
			for path in paths {
				diff_opts.pathspec(path);
			}
		} else if let Some(paths) = &opts.pathspecs {
			for path in paths {
				diff_opts.pathspec(path);
			}
		}

		let diff = match &opts.compare {
			DiffCompareOptions::Tree2Tree { new, old } => {
				let old_oid = old.parse::<Oid>()?;
				let new_oid = new.parse()?;

				let old_tree = self.0.find_object(old_oid, None).and_then(|o| o.peel_to_tree()).ok();
				let new_tree = self.0.find_object(new_oid, None).and_then(|o| o.peel_to_tree()).ok();

				info!(target: TAG, "tree2tree diff: {new_oid} -> {old_oid}");
				self.0.diff_tree_to_tree(old_tree.as_ref(), new_tree.as_ref(), Some(&mut diff_opts))?
			}
			DiffCompareOptions::Tree2Workdir { tree: tree_id } => {
				let head_commit = self.0.head()?.peel_to_commit()?;

				let tree_commit_id = match tree_id.as_ref() {
					Some(tree) => self.0.find_object(tree.parse()?, None).and_then(|o| o.peel_to_commit())?.id(),
					_ => head_commit.id(),
				};

				info!(target: TAG, "tree2workdir diff: {tree_commit_id} -> workdir");
				let base_commit = self.0.find_object(tree_commit_id, None).and_then(|o| o.peel_to_tree()).ok();
				match tree_id {
					Some(_) => self.diff_older_tree_to_workdir(base_commit.as_ref(), &mut diff_opts)?,
					None => self.0.diff_tree_to_workdir_with_index(base_commit.as_ref(), Some(&mut diff_opts))?,
				}
			}
			DiffCompareOptions::Tree2Index { tree: tree_id } => {
				let head_commit = self.0.head()?.peel_to_commit()?;

				let tree_commit_id = match tree_id.as_ref() {
					Some(tree) => self.0.find_object(tree.parse()?, None).and_then(|o| o.peel_to_commit())?.id(),
					_ => head_commit.id(),
				};

				info!(target: TAG, "tree2index diff: {tree_commit_id} -> index");
				let base_commit = self.0.find_object(tree_commit_id, None).and_then(|o| o.peel_to_tree()).ok();
				match tree_id {
					Some(_) => self.diff_older_tree_to_index(base_commit.as_ref(), &mut diff_opts)?,
					None => self.0.diff_tree_to_index(base_commit.as_ref(), Some(&self.0.index()?), Some(&mut diff_opts))?,
				}
			}
		};

		Ok(diff)
	}

	fn diff_using_merge_base(&self, merge_base: Oid, opts: &DiffConfig, literal_paths: Option<&BTreeSet<PathBuf>>) -> Result<git2::Diff<'_>> {
		let mut diff_opts = blob::diff_options();
		diff_opts.context_lines(0).ignore_submodules(true);

		if let Some(paths) = literal_paths {
			diff_opts.disable_pathspec_match(true);
			for path in paths {
				diff_opts.pathspec(path);
			}
		} else if let Some(pathspecs) = &opts.pathspecs {
			for path in pathspecs {
				diff_opts.pathspec(path);
			}
		}

		let diff = match &opts.compare {
			DiffCompareOptions::Tree2Tree { new, old } => {
				let old_oid = old.parse::<Oid>()?;
				let new_oid = new.parse()?;

				let new_tree = self.0.find_object(new_oid, None).and_then(|o| o.peel_to_tree()).ok();

				info!(target: TAG, "tree2tree diff: {merge_base} -> {new_oid} (using merge base; old oid: {old_oid})");
				let base_commit = self.0.find_object(merge_base, None).and_then(|o| o.peel_to_tree()).ok();
				self.0.diff_tree_to_tree(base_commit.as_ref(), new_tree.as_ref(), Some(&mut diff_opts))?
			}
			DiffCompareOptions::Tree2Workdir { tree: _ } => {
				info!(target: TAG, "tree2workdir diff: {merge_base} -> workdir (using merge base)");
				let base_commit = self.0.find_object(merge_base, None).and_then(|o| o.peel_to_tree()).ok();
				self.diff_older_tree_to_workdir(base_commit.as_ref(), &mut diff_opts)?
			}
			DiffCompareOptions::Tree2Index { tree: _ } => {
				let base_commit = self.0.find_object(merge_base, None).and_then(|o| o.peel_to_tree()).ok();
				info!(target: TAG, "tree2index diff: {merge_base} -> index (using merge base)");
				self.diff_older_tree_to_index(base_commit.as_ref(), &mut diff_opts)?
			}
		};

		Ok(diff)
	}

	/// A tree other than `HEAD` against the index. In the browser every entry `HEAD` agrees with carries the
	/// assume-unchanged bit (`AssumeUnchanged`), and libgit2 drops a one-sided delta of a marked entry
	/// (`diff_delta__from_one`): every file added since that tree would vanish. Its side reads the index unmarked.
	fn diff_older_tree_to_index(&self, tree: Option<&Tree<'_>>, opts: &mut DiffOptions) -> Result<git2::Diff<'_>> {
		let mut index = self.0.index()?;
		index.read(false)?;
		let copy = unmarked(&index)?;
		Ok(self.0.diff_tree_to_index(tree, Some(copy.as_ref().unwrap_or(&index)), Some(opts))?)
	}

	/// What `diff_tree_to_workdir_with_index` does, with the tree side unmarked: the index side keeps the marks
	/// that spare it reading every file of the working copy.
	fn diff_older_tree_to_workdir(&self, tree: Option<&Tree<'_>>, opts: &mut DiffOptions) -> Result<git2::Diff<'_>> {
		let mut index = self.0.index()?;
		index.read(false)?;
		let copy = unmarked(&index)?;
		let mut diff = self.0.diff_tree_to_index(tree, Some(copy.as_ref().unwrap_or(&index)), Some(opts))?;
		diff.merge(&self.0.diff_index_to_workdir(Some(&index), Some(opts))?)?;
		Ok(diff)
	}

	fn collect_diff_deltas(&self, diff: git2::Diff<'_>, used_merge_base: Option<Oid>) -> Result<DiffTree2TreeInfo> {
		let files = RefCell::new(Vec::<DiffTree2TreeFile>::new());

		let mut file_callback = |diff: DiffDelta<'_>, _: f32| -> bool {
			let mut files = files.borrow_mut();
			let Some(path) = diff.new_file().path().map(PathBuf::from) else {
				warn!(target: TAG, "expected file path to be present in diff delta but got None; stopping iteration");
				return false;
			};

			let old_path = diff.old_file().path().map(PathBuf::from);

			let status = diff.status();

			let blob_id = if status == Delta::Deleted {
				diff.old_file().id()
			} else {
				diff.new_file().id()
			};

			let maybe_lfs_pointer = blob::lfs_pointer(&self.0, blob_id).ok().flatten();

			let file = DiffTree2TreeFile {
				path,
				old_path,
				status: status.into(),
				added: 0,
				deleted: 0,
				size: maybe_lfs_pointer.map(|p| p.size()).unwrap_or(0),
				is_lfs: maybe_lfs_pointer.is_some(),
			};

			files.push(file);

			true
		};

		let mut line_callback = |_: DiffDelta<'_>, _: Option<DiffHunk<'_>>, line: DiffLine<'_>| -> bool {
			let mut files = files.borrow_mut();
			let Some(file) = files.last_mut() else {
				error!(target: TAG, "expected file to be already set but None received; stopping iteration");
				return false;
			};

			match line.origin_value() {
				DiffLineType::Addition => file.added += 1,
				DiffLineType::Deletion => file.deleted += 1,
				_ => {}
			};

			true
		};

		diff.foreach(&mut file_callback, None, None, Some(&mut line_callback))?;

		let files = files.take();
		let total_additions = files.iter().map(|file| file.added).sum::<usize>();
		let total_deletions = files.iter().map(|file| file.deleted).sum::<usize>();

		Ok(DiffTree2TreeInfo {
			has_changes: total_deletions + total_additions > 0,
			added: total_additions,
			deleted: total_deletions,
			files,
			merge_base: used_merge_base.as_ref().map(OidInfo::from),
		})
	}
}

/// An in-memory copy of the index without the assume-unchanged bit, or nothing where no entry carries it.
fn unmarked(index: &Index) -> Result<Option<Index>> {
	let valid = IndexEntryFlag::VALID.bits();
	if index.iter().all(|entry| entry.flags & valid == 0) {
		return Ok(None);
	}

	let mut copy = Index::new()?;
	for mut entry in index.iter() {
		entry.flags &= !valid;
		copy.add(&entry)?;
	}
	Ok(Some(copy))
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DiffFile {
	author_name: String,
	author_email: String,
	commit_oid: String,
	date: i64,
	path: PathBuf,
	parent_path: Option<PathBuf>,
	pub has_changes: bool,
}

impl DiffFile {
	pub fn from_blobs(
		repo: &Repository,
		commit: &Commit,
		lhs: Option<&Blob>,
		lhs_path: PathBuf,
		rhs: Option<&Blob>,
		rhs_path: PathBuf,
		opts: Option<&mut git2::DiffOptions>,
	) -> Result<Self> {
		let signature = commit.author();
		let mut has_changes = false;
		repo.diff_blobs(
			rhs,
			None,
			lhs,
			None,
			opts,
			Some(&mut |_, _| {
				has_changes = true;
				true
			}),
			None,
			None,
			None,
		)?;

		let diff = DiffFile {
			author_name: signature.name().or_utf8_err()?.into(),
			author_email: signature.email().or_utf8_err()?.into(),
			commit_oid: commit.id().to_string(),
			date: commit.time().seconds() * 1000,
			path: rhs_path,
			parent_path: lhs.as_ref().map(|_| lhs_path),
			has_changes,
		};

		Ok(diff)
	}

	pub fn from_diff_delta(commit: &Commit, delta: &DiffDelta) -> Result<Self> {
		let signature = commit.author();

		Ok(Self {
			author_name: signature.name().or_utf8_err()?.into(),
			author_email: signature.email().or_utf8_err()?.into(),
			commit_oid: commit.id().to_string(),
			date: commit.time().seconds() * 1000,
			path: delta.new_file().path().or_utf8_err()?.to_path_buf(),
			parent_path: delta.old_file().path().map(|p| p.to_path_buf()),
			has_changes: true,
		})
	}

	/// name the file had in the parent commit — set it when the commit renamed the file, since a
	/// diff limited to both names reports the rename as a plain add
	pub fn with_parent_path(mut self, parent_path: PathBuf) -> Self {
		self.parent_path = Some(parent_path);
		self
	}

	pub fn commit_oid(&self) -> &str {
		&self.commit_oid
	}

	pub fn path(&self) -> &Path {
		&self.path
	}

	pub fn parent_path(&self) -> Option<&Path> {
		self.parent_path.as_deref()
	}

	pub fn has_changes(&self) -> bool {
		self.has_changes || !self.parent_path.as_ref().map(|p| p == &self.path).unwrap_or(true)
	}
}

// TODO: Implement correct hunk resolution & context hunks
/*
impl<C: Creds> Repo<C> {
	fn collect_diff_delta(&self, diff: git2::Diff<'_>) -> Result<DiffTree2TreeInfo> {
		let files = RefCell::new(Vec::<DiffTree2TreeFile>::new());
		let latest_file_content_new = RefCell::new(None);
		let latest_file_content_old = RefCell::new(None);
		let latest_status = RefCell::new(StatusEntry::Current);

		let context_hunk = RefCell::new(String::new());

		let mut file_callback = |diff: DiffDelta<'_>, _: f32| -> bool {
			let mut files = files.borrow_mut();
			let mut context_hunk = context_hunk.borrow_mut();

			if !context_hunk.is_empty() && files.len() > 0 {
				let hunk = Hunk { content: std::mem::take(&mut context_hunk), status: StatusEntry::Current };
				files.last_mut().unwrap().hunks.push(hunk);
			}

			let Some(path) = diff.new_file().path().map(PathBuf::from) else {
				warn!(target: TAG, "expected file path to be present in diff delta but got None; skipping");
				return false;
			};

			let old_path = diff.old_file().path().map(PathBuf::from);

			let status = diff.status().into();

			match status {
				StatusEntry::Delete => {
					*latest_file_content_new.borrow_mut() = None;
				}
				_ => {
					let Ok(blob) = self.0.find_blob(diff.new_file().id()) else {
						error!(target: TAG, "failed to find blob for new file {} ({}); stopping iteration", path.display(), diff.new_file().id());
						return false;
					};

					let content = blob.content().lines().filter_map(|line| line.ok()).collect::<Vec<_>>();
					*latest_file_content_new.borrow_mut() = Some(content);
				}
			}

			match status {
				StatusEntry::New => {
					*latest_file_content_old.borrow_mut() = None;
				}
				_ => {
					let Ok(blob) = self.0.find_blob(diff.old_file().id()) else {
						error!(target: TAG, "failed to find blob for old file {} ({}); stopping iteration", path.display(), diff.old_file().id());
						return false;
					};

					let content = blob.content().lines().filter_map(|line| line.ok()).collect::<Vec<_>>();
					*latest_file_content_old.borrow_mut() = Some(content);
				}
			}

			let file = DiffTree2TreeFile {
				path,
				old_path,
				status: diff.status().into(),
				hunks: vec![],
				added: 0,
				deleted: 0,
			};
			*context_hunk = String::new();
			*latest_status.borrow_mut() = status;
			files.push(file);

			true
		};

		let mut line_callback = |_: DiffDelta<'_>, _: Option<DiffHunk<'_>>, line: DiffLine<'_>| -> bool {
			let mut files = files.borrow_mut();
			let Some(file) = files.last_mut() else {
				error!(target: TAG, "expected file to be already set but None received; stopping iteration");
				return false;
			};

			let mut status = latest_status.borrow_mut();

			match line.origin_value() {
				DiffLineType::Context => *status = StatusEntry::Current,
				DiffLineType::Addition => {
					*status = StatusEntry::New;
					file.added += 1
				}
				DiffLineType::Deletion => {
					*status = StatusEntry::Delete;
					file.deleted += 1
				}
				DiffLineType::ContextEOFNL => *status = StatusEntry::Current,
				DiffLineType::AddEOFNL => *status = StatusEntry::New,
				DiffLineType::DeleteEOFNL => *status = StatusEntry::Delete,
				DiffLineType::FileHeader => *status = StatusEntry::Current,
				DiffLineType::HunkHeader => *status = StatusEntry::Current,
				DiffLineType::Binary => *status = StatusEntry::Current,
			};

			if *status == StatusEntry::Current {
				context_hunk.borrow_mut().push_str(String::from_utf8_lossy(line.content()).as_ref());
			}

			true
		};

		let mut hunk_callback = |_: DiffDelta<'_>, hunk: DiffHunk<'_>| -> bool {
			let mut files = files.borrow_mut();
			let Some(file) = files.last_mut() else {
				error!(target: TAG, "expected file to be already set but None received; stopping iteration");
				return false;
			};

			let mut context_hunk = context_hunk.borrow_mut();

			if !context_hunk.is_empty() {
				let hunk = Hunk { content: std::mem::take(&mut context_hunk), status: StatusEntry::Current };
				file.hunks.push(hunk);
			}

			let status = *latest_status.borrow();

			let content = latest_file_content_new.borrow();
			let old_content = latest_file_content_old.borrow();

			match status {
				StatusEntry::New => {}
				_ => {
					let Some(content) = old_content.as_deref() else {
						error!(target: TAG, "expected old_content to be already set but None received; stopping iteration");
						return false;
					};

					let range =
						(hunk.old_start() as usize - 1)..(hunk.old_start() as usize + hunk.old_lines() as usize - 1);

					let hunk = Hunk { content: content[range].join("\n"), status: StatusEntry::Delete };
					file.hunks.push(hunk);
				}
			}

			match status {
				StatusEntry::Delete => {}
				_ => {
					let Some(content) = content.as_deref() else {
						error!(target: TAG, "expected content to be already set but None received; stopping iteration");
						return false;
					};

					let range =
						(hunk.new_start() as usize - 1)..(hunk.new_start() as usize + hunk.new_lines() as usize - 1);
					let hunk = Hunk { content: content[range].join("\n"), status: StatusEntry::New };
					file.hunks.push(hunk);
				}
			}

			true
		};

		diff.foreach(&mut file_callback, None, Some(&mut hunk_callback), Some(&mut line_callback))?;

		let mut context_hunk = context_hunk.take();
		let mut files = files.take();
		if !context_hunk.is_empty() && !files.is_empty() {
			let hunk = Hunk { content: std::mem::take(&mut context_hunk), status: StatusEntry::Current };
			files.last_mut().unwrap().hunks.push(hunk);
		}

		Ok(dbg!(DiffTree2TreeInfo {
			has_changes: total_deletions + total_additions > 0,
			added: total_additions,
			deleted: total_deletions,
			files,
		}))
	}
}

*/

/// Turns libgit2's refusal to check out into one that names the files.
///
/// It says "N conflicts prevent checkout" and stops there. Which files it means is the only thing
/// the user can act on, and it is cheap to answer: the candidates are the paths the checkout was
/// given, and each is one status call. Without this a sync or a branch switch fails with a number.
pub(crate) fn name_what_blocks(repo: &Repository, result: std::result::Result<(), git2::Error>, paths: &[PathBuf]) -> Result<()> {
	let Err(error) = result else { return Ok(()) };

	if error.code() != ErrorCode::Conflict {
		return Err(error.into());
	}

	let blocking = paths
		.iter()
		.filter(|path| repo.status_file(path).is_ok_and(|status| !status.is_empty()))
		.map(|path| path.display().to_string())
		.collect::<Vec<_>>();

	if blocking.is_empty() {
		return Err(error.into());
	}

	warn!(target: TAG, "checkout refused; blocked by {}", blocking.join(", "));
	Err(Error::new(error.code(), error.class(), format!("{}: {}", error.message(), blocking.join(", "))).into())
}

pub(crate) fn changed_paths(repo: &Repository, from: &Tree, to: &Tree) -> Result<Vec<PathBuf>> {
	let diff = repo.diff_tree_to_tree(Some(from), Some(to), None)?;

	let mut paths = vec![];
	for delta in diff.deltas() {
		let old = delta.old_file().path();
		let new = delta.new_file().path();

		if let Some(old) = old {
			paths.push(old.to_path_buf());
		}

		if let Some(new) = new.filter(|new| old != Some(*new)) {
			paths.push(new.to_path_buf());
		}
	}

	Ok(paths)
}

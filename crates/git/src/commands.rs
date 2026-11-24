use crate::actions::prelude::*;
use crate::cancel_token::CancelToken;
use crate::cancel_token::CancelTokenExt;
use crate::creds::*;
use crate::error::OrUtf8Err;
use crate::ext::prelude::*;
use crate::prelude::*;

use crate::error::Error;
use crate::error::HealthcheckIfOdbError;

use crate::remote_progress::RemoteProgressCallback;
use crate::repo::Repo;
use crate::ShortInfo;

use crate::ShortPathExt;

use std::path::Path;
use std::path::PathBuf;
use std::rc::Rc;

use serde::Deserialize;
use serde::Serialize;

const TAG: &str = "git";

#[derive(Serialize, Debug)]
pub struct ErrorInfo {
	pub subset: i32,
	pub class: Option<u32>,
	pub code: Option<i32>,
	pub message: String,
}

impl std::fmt::Display for ErrorInfo {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		write!(f, "git error (subset: {subset}", subset = self.subset)?;
		if let Some(class) = self.class {
			write!(f, ", class: {class}")?;

			if self.code.is_some() {
				write!(f, ", ")?;
			}
		}

		if let Some(code) = self.code {
			write!(f, "code: {code}")?;
		}

		write!(f, "): {}", self.message)?;
		Ok(())
	}
}

impl From<Error> for ErrorInfo {
	fn from(value: Error) -> Self {
		let code = value.code();
		let class = value.class();
		let subset = value.subset();
		match value {
			Error::Git(err) => ErrorInfo {
				subset,
				message: err.message().into(),
				class,
				code,
			},
			Error::Healthcheck(err) => ErrorInfo {
				subset,
				message: err.to_string(),
				class,
				code,
			},
			Error::FileLockHealthcheckFailed(err) => ErrorInfo {
				subset,
				message: err.to_string(),
				class,
				code,
			},
			Error::Network { message, .. } => ErrorInfo {
				subset,
				message: message.unwrap_or_default(),
				class,
				code,
			},
			value => ErrorInfo {
				subset,
				message: value.to_string(),
				class,
				code,
			},
		}
	}
}

impl From<crate::file_lock::FileLockError> for ErrorInfo {
	fn from(value: crate::file_lock::FileLockError) -> Self {
		ErrorInfo {
			subset: 11,
			message: value.to_string(),
			class: None,
			code: None,
		}
	}
}

impl From<crate::error::GitError> for ErrorInfo {
	fn from(value: crate::error::GitError) -> Self {
		Error::from(value).into()
	}
}

pub type Result<T> = std::result::Result<T, ErrorInfo>;

#[derive(Default, Debug, Clone)]
pub enum TreeReadScope {
	#[default]
	Head,
	Commit {
		commit: String,
	},
	Reference {
		reference: String,
	},
}

impl<'de> Deserialize<'de> for TreeReadScope {
	fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> std::result::Result<Self, D::Error> {
		#[derive(Deserialize)]
		#[serde(untagged)]
		enum TreeReadScopeInner {
			Str(String),
			Commit { commit: String },
			Reference { reference: String },
		}

		match Option::<TreeReadScopeInner>::deserialize(deserializer)? {
			None => Ok(TreeReadScope::Head),
			Some(TreeReadScopeInner::Str(s)) if matches!(s.as_str(), "HEAD" | "head") => Ok(TreeReadScope::Head),
			Some(TreeReadScopeInner::Str(s)) => Err(serde::de::Error::custom(format!("invalid TreeReadScope: {s}"))),
			Some(TreeReadScopeInner::Commit { commit }) => Ok(TreeReadScope::Commit { commit }),
			Some(TreeReadScopeInner::Reference { reference }) => Ok(TreeReadScope::Reference { reference }),
		}
	}
}

impl TreeReadScope {
	pub fn with<'r, 't: 'r, C: Creds>(self, repo: &'t Repo<'r, C>) -> Result<RepoTreeScope<'t, 'r, C>> {
		let tree = match self {
			TreeReadScope::Head => repo.read_tree_head()?,
			TreeReadScope::Commit { commit } => repo.read_tree_commit(commit.parse().map_err(Error::from)?)?,
			TreeReadScope::Reference { reference } => repo.read_tree_reference(&reference)?,
		};

		Ok(tree)
	}
}

#[derive(serde::Serialize, Clone)]
pub struct CloneProgress {
	pub received: usize,
	pub total: usize,
}

#[tracing::instrument(target = TAG, err)]
pub fn file_history(repo: &Path, file_path: &Path, offset: usize, limit: usize) -> Result<HistoryInfo> {
	Repo::run_read(repo, DummyCreds, |repo| {
		Ok(repo.history(file_path, offset, limit).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short(), name = ?name), err)]
pub fn branch_info(repo: &Path, name: Option<&str>) -> Result<BranchInfo> {
	match name {
		Some(name) => Repo::run_read(repo, DummyCreds, |repo| {
			Ok(repo.branch_by_name(name, None).healthcheck_if_odb_error(&repo)?.short_info()?)
		}),
		None => Repo::run_read(repo, DummyCreds, |repo| {
			Ok(repo.branch_by_head().healthcheck_if_odb_error(&repo)?.short_info()?)
		}),
	}
}

// Keep the default-branch warning events visible even at the portal's important level.
#[tracing::instrument(target = TAG, level = "warn", skip_all, fields(repo = %repo.short()), err)]
pub fn default_branch(repo: &Path, creds: AccessTokenCreds) -> Result<Option<BranchInfo>> {
	// The remote names the branch without the lock; the local branch and its commit are read under it,
	// so a recover deleting the refs and objects meanwhile is waited for, not read halfway.
	let name = Repo::run_remote_read(repo, creds.clone(), |repo| Ok(repo.default_branch_name()?))?;
	let Some(name) = name else { return Ok(None) };

	Repo::run_read(repo, creds, |repo| {
		Ok(Some(repo.branch_by_name(&name, Some(BranchType::Local))?.short_info()?))
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn branch_list(repo: &Path) -> Result<Vec<BranchInfo>> {
	Repo::run_read(repo, DummyCreds, |repo| {
		let mut res: Vec<BranchInfo> = vec![];

		for branch in repo.branches(None)? {
			let branch = branch?;

			if branch.0.name()?.or_utf8_err()?.ends_with("HEAD") {
				continue;
			}

			let short_info = repo.resolve_branch_entry(branch)?.short_info()?;

			match res.iter_mut().find(|b| short_info.name == b.name) {
				Some(found) => _ = std::mem::replace(found, short_info),
				None => res.push(short_info),
			};
		}
		Ok(res)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn fetch(repo: &Path, creds: AccessTokenCreds, opts: RemoteOptions, lock: bool) -> Result<()> {
	let remote_lock = crate::cache::remote_lock(repo);
	let _remote = remote_lock.lock().unwrap_or_else(|e| e.into_inner());

	if lock {
		Repo::run_write(repo, creds, "fetch", |repo| {
			remove_stale_fetch_locks(repo.repo().path());
			let opts = mirror_only_into_bare(&repo, opts);
			Ok(repo.fetch(opts, Rc::new(|_| {})).healthcheck_if_odb_error(&repo)?)
		})
	} else {
		Repo::run_remote_read(repo, creds, |repo| {
			remove_stale_fetch_locks(repo.repo().path());
			let opts = mirror_only_into_bare(&repo, opts);
			Ok(repo.fetch(opts, Rc::new(|_| {})).healthcheck_if_odb_error(&repo)?)
		})
	}
}

/// A forced fetch mirrors `+refs/*:refs/*` with pruning. In a working copy that rewrites local branches
/// to the remote's tips and deletes every branch the remote lacks — the checked-out one included, since
/// libgit2's prune does not spare `HEAD`, which is then left unborn.
fn mirror_only_into_bare<'c, C: Creds>(repo: &Repo<C>, opts: RemoteOptions<'c>) -> RemoteOptions<'c> {
	if !opts.force || repo.repo().is_bare() {
		return opts;
	}

	warn!(target: TAG, "forced fetch asked for a repository with a working tree; fetching without mirroring refs");
	RemoteOptions { force: false, ..opts }
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn set_head(repo: &Path, refname: &str) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "set_head", |repo| Ok(repo.set_head(refname)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn new_branch(repo: &Path, name: &str) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "new_branch", |repo| {
		repo.new_branch(name)?;
		Ok(())
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn delete_branch(repo: &Path, name: &str, remote: bool, creds: Option<AccessTokenCreds>) -> Result<()> {
	match creds {
		Some(creds) if remote => {
			let remote_lock = crate::cache::remote_lock(repo);
			let _remote = remote_lock.lock().unwrap_or_else(|e| e.into_inner());
			Repo::run_write(repo, creds, "delete_branch_remote", |repo| Ok(repo.delete_branch_remote(name)?))?
		}
		_ => Repo::run_write(repo, DummyCreds, "delete_branch_local", |repo| Ok(repo.delete_branch_local(name)?))?,
	};
	Ok(())
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn add_remote(repo: &Path, name: &str, url: &str) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "add_remote", |repo| Ok(repo.add_remote(name, url)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn has_remotes(repo: &Path) -> Result<bool> {
	Repo::run_read_no_lock(repo, DummyCreds, |repo| Ok(repo.has_remotes()?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn status(repo: &Path, index: bool, with_stats: bool, with_article_conflicts: bool) -> Result<StatusInfo> {
	Repo::run_read(repo, DummyCreds, |repo| {
		let status = repo
			.status_info(index, with_stats, with_article_conflicts)
			.healthcheck_if_odb_error(&repo)?;
		info!("status ({}): {status}", status.entries().len());
		Ok(status)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn status_file(repo: &Path, file_path: &Path) -> Result<StatusEntry> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.status_file(file_path).healthcheck_if_odb_error(&repo)?))
}

#[tracing::instrument(target = TAG, skip(callback), fields(repo = %repo.short()), err)]
pub fn push(repo: &Path, creds: AccessTokenCreds, opts: RemoteOptions, callback: RemoteProgressCallback) -> Result<()> {
	let remote_lock = crate::cache::remote_lock(repo);
	let _remote = remote_lock.lock().unwrap_or_else(|e| e.into_inner());

	Repo::run_write(repo, creds, "push", |repo| Ok(repo.push(opts, callback).healthcheck_if_odb_error(&repo)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn init_new(repo: &Path, creds: AccessTokenCreds) -> Result<()> {
	Repo::init(repo, creds)?;
	Ok(())
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn checkout(repo: &Path, creds: AccessTokenCreds, ref_name: &str, force: bool) -> Result<()> {
	Repo::run_write(repo, creds, "checkout", |repo| {
		Ok(repo.checkout(ref_name, force).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, skip(callback), err)]
pub fn clone(creds: AccessTokenCreds, opts: CloneOptions, callback: RemoteProgressCallback) -> Result<()> {
	Repo::clone(creds, opts, callback)?;
	Ok(())
}

#[tracing::instrument(target = TAG, skip(callback), fields(repo = %repo.short()), err)]
pub fn recover(repo: &Path, creds: AccessTokenCreds, cancel_token: CancelToken<'_>, callback: RemoteProgressCallback) -> Result<()> {
	let remote_lock = crate::cache::remote_lock(repo);
	let _remote = remote_lock.lock().unwrap_or_else(|e| e.into_inner());

	let res = Repo::run_write_no_lock(repo, creds, |mut repo| Ok(repo.recover(cancel_token, callback)?));
	crate::cache::reset_repo();
	res
}

#[tracing::instrument(target = TAG, ret)]
pub fn cancel(id: usize) -> Result<bool> {
	Repo::<AccessTokenCreds>::cancel(id).map_err(Into::into)
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn add(repo: &Path, patterns: Vec<PathBuf>, force: bool) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "add", |repo| {
		let add_result = if force { repo.add_glob_force(patterns) } else { repo.add_glob(patterns) };
		let Err(err) = add_result else { return Ok(()) };
		error!(target: "git:add", "failed to add: {err:?}");
		Ok(())
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn diff(repo: &Path, opts: DiffConfig) -> Result<DiffTree2TreeInfo> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.diff(opts).healthcheck_if_odb_error(&repo)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn reset(repo: &Path, opts: ResetOptions) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "reset", |repo| Ok(repo.reset(opts).healthcheck_if_odb_error(&repo)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn commit(repo: &Path, creds: AccessTokenCreds, opts: CommitOptions) -> Result<()> {
	Repo::run_write(repo, creds, "commit", |repo| {
		repo.commit(opts).healthcheck_if_odb_error(&repo)?;
		Ok(())
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn count_changed_files(repo: &Path, search_in: &Path) -> Result<UpstreamCountChangedFiles> {
	Repo::run_read(repo, DummyCreds, |repo| {
		Ok(repo.count_changed_files(search_in).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn get_commit_info(repo: &Path, oid: &str, opts: CommitInfoOpts) -> Result<Vec<CommitInfo>> {
	let oid = Oid::from_str(oid).map_err(Error::from)?;
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.get_commit_info(oid, opts)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn merge(repo: &Path, creds: AccessTokenCreds, opts: MergeOptions) -> Result<MergeResult> {
	Repo::run_write(repo, creds, "merge", |repo| Ok(repo.merge(opts).healthcheck_if_odb_error(&repo)?))
}

pub fn format_merge_message(repo: &Path, creds: AccessTokenCreds, opts: MergeMessageFormatOptions) -> Result<String> {
	Repo::run_read(repo, creds, |repo| Ok(repo.format_merge_message(opts)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn has_merge_conflicts(repo: &Path, creds: AccessTokenCreds, branch: &str) -> Result<Vec<PathBuf>> {
	Repo::run_write(repo, creds, "has_merge_conflicts", |repo| {
		Ok(repo.has_merge_conflicts(branch).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn get_content(repo: &Path, path: &Path, oid: Option<&str>) -> Result<String> {
	Repo::run_read(repo, DummyCreds, |repo| {
		let oid = if let Some(oid) = oid {
			Some(Oid::from_str(oid).map_err(Error::from)?)
		} else {
			None
		};
		let content = repo.get_content(path, oid)?;
		Ok(content)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn get_parent(repo: &Path, oid: &str) -> Result<Option<String>> {
	Repo::run_read(repo, DummyCreds, |repo| {
		let oid = repo.parent_of(Oid::from_str(oid).map_err(Error::from)?)?;
		Ok(oid.map(|oid| oid.to_string()))
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn restore(repo: &Path, staged: bool, paths: Vec<PathBuf>) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "restore", |repo| Ok(repo.restore(paths.iter(), staged)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()))]
pub fn get_remote(repo: &Path) -> Result<Option<String>> {
	Repo::run_read_no_lock(repo, DummyCreds, |repo| Ok(repo.get_remote()?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn stash(repo: &Path, message: Option<&str>) -> Result<Option<String>> {
	Repo::run_write(repo, DummyCreds, "stash", |mut repo| {
		let oid = repo.stash(message).healthcheck_if_odb_error(&repo)?;
		Ok(oid.map(|oid| oid.to_string()))
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn stash_apply(repo: &Path, oid: &str) -> Result<MergeResult> {
	Repo::run_write(repo, DummyCreds, "stash_apply", |mut repo| {
		let oid = Oid::from_str(oid).map_err(Error::from)?;
		Ok(repo.stash_apply(oid).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn stash_restore(repo: &Path, oid: &str) -> Result<MergeResult> {
	Repo::run_write(repo, DummyCreds, "stash_restore", |mut repo| {
		let oid = Oid::from_str(oid).map_err(Error::from)?;
		Ok(repo.stash_restore(oid).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn stash_list(repo: &Path) -> Result<Vec<StashInfo>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.stash_list()?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn stash_delete(repo: &Path, oid: &str) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "stash_delete", |mut repo| {
		let oid = Oid::from_str(oid).map_err(Error::from)?;
		repo.stash_delete(oid).healthcheck_if_odb_error(&repo)?;
		Ok(())
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn find_refs_by_globs(repo: &Path, patterns: &[String]) -> Result<Vec<RefInfo>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.find_refs_by_globs(patterns)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn read_file(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<Vec<u8>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.read_to_vec(path)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn read_dir(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<Vec<DirEntry>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.read_dir(path)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn read_dir_stats(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<Vec<DirStat>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.read_dir_stats(path)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn list_files(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<Vec<TreeFileStat>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.list_files(path)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn file_stat(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<Stat> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.stat(path)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn lfs_pointer(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<Option<LfsPointer>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.lfs_pointer(path)?))
}

#[tracing::instrument(target = TAG, level = "debug", fields(repo = %repo.short()), err)]
pub fn file_exists(repo: &Path, scope: TreeReadScope, path: &Path) -> Result<bool> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(scope.with(&repo)?.exists(path)?))
}

pub fn is_init(repo: &Path) -> Result<bool> {
	Ok(Repo::open(repo, DummyCreds).is_ok())
}

pub fn is_bare(repo: &Path) -> Result<bool> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.0.is_bare() || repo.0.workdir().is_none()))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn list_merge_requests(repo: &Path) -> Result<Vec<MergeRequest>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.list_merge_requests().healthcheck_if_odb_error(&repo)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn create_or_update_merge_request(repo: &Path, merge_request: CreateMergeRequest, creds: AccessTokenCreds) -> Result<()> {
	// A target branch the remote lacks is pushed first — the remote refs a fetch in flight is pruning.
	let remote_lock = crate::cache::remote_lock(repo);
	let _remote = remote_lock.lock().unwrap_or_else(|e| e.into_inner());

	Repo::run_write(repo, creds, "create_or_update_merge_request", |repo| {
		Ok(repo.create_or_update_merge_request(merge_request).healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn get_draft_merge_request(repo: &Path) -> Result<Option<MergeRequest>> {
	Repo::run_read(repo, DummyCreds, |repo| {
		Ok(repo.get_draft_merge_request().healthcheck_if_odb_error(&repo)?)
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn get_commit_authors(repo: &Path, pathspecs: Option<Vec<String>>) -> Result<Vec<CommitAuthorInfo>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.get_commit_authors(pathspecs)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn get_commit_range(repo: &Path, pathspecs: Option<Vec<String>>) -> Result<Option<CommitRangeInfo>> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.get_commit_range(pathspecs)?))
}

/// The local file of the LFS object behind `path` in the tree of `scope`, pulled first when absent;
/// `None` when the file there is not an LFS pointer.
#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn lfs_object_file(
	repo: &Path,
	creds: AccessTokenCreds,
	scope: TreeReadScope,
	path: &Path,
	cancel_token: CancelToken<'_>,
) -> Result<Option<LfsObjectFile>> {
	Repo::run_remote_read_after(
		repo,
		creds,
		|repo| {
			let scoped = scope.with(repo)?;
			Ok(repo.pointer_at(scoped.tree(), path)?)
		},
		|repo, pointer| match pointer {
			Some(pointer) => Ok(Some(repo.lfs_object_file(&pointer, path, cancel_token)?)),
			None => Ok(None),
		},
	)
}

pub fn set_eager_lfs_pull_skipped_extensions(extensions: Vec<String>) {
	crate::ext::lfs::set_eager_lfs_pull_skipped_extensions(extensions)
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), err)]
pub fn pull_lfs_objects(
	repo: &Path,
	creds: AccessTokenCreds,
	scope: TreeReadScope,
	paths: Vec<PathBuf>,
	checkout: bool,
	cancel_token: CancelToken<'_>,
) -> Result<()> {
	let from_workdir = Repo::run_read(repo, DummyCreds, |repo| {
		Ok(matches!(scope, TreeReadScope::Head) && !repo.repo().is_bare())
	})?;

	Repo::run_remote_read_after(
		repo,
		creds.clone(),
		|repo| {
			if from_workdir {
				return Ok(repo.missing_lfs_pointers(&paths, PointerSource::Workdir));
			}

			let scoped = scope.with(repo)?;
			Ok(repo.missing_lfs_pointers(&paths, PointerSource::Tree(scoped.tree())))
		},
		|repo, missing| Ok(repo.pull_lfs_objects(&missing, None, cancel_token)?),
	)?;

	if checkout && from_workdir {
		Repo::run_write(repo, creds, "lfs_checkout", |repo| Ok(repo.checkout_lfs_paths(&paths)?))?;
	}

	Ok(())
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn healthcheck(repo: &Path) -> Result<()> {
	use crate::ext::walk::Walk;

	Repo::run_read(repo, DummyCreds, |repo| {
		remove_stale_locks(repo.repo().path());

		let healthcheck = repo.healthcheck()?;

		if !healthcheck.is_empty() {
			let err = HealthcheckError {
				bad_objects: Some(healthcheck),
				inner: None,
				prev_log: None,
			};
			return Err(Error::Healthcheck(err).into());
		}

		Ok(())
	})
}

/// libgit2's own lock files that a crashed process leaves behind: `.git/index.lock`, and `.git/refs/stash.lock` of a
/// stash cut off halfway (a tab reloaded in the middle of a sync). Unlike `.gx-lock` they never expire, and every later
/// write fails with `failed to lock file ... for writing` or `the index is locked; class=Index code=Locked`.
const STALE_LOCKS: [&str; 2] = ["index.lock", "refs/stash.lock"];

/// A live git process holds these locks for milliseconds, seconds at most. A younger lock is left alone: on desktop it
/// is most likely another process in the same folder (git in a terminal, an IDE's `git status`), and deleting it lets
/// both write the index at once. The next failure of the call removes it once it has aged.
const STALE_LOCK_AGE: std::time::Duration = std::time::Duration::from_secs(10);

/// The age comes from the file's modification time. Where the file system does not report one, the lock counts as old.
fn is_stale_lock(lock_path: &Path) -> bool {
	is_older_than(lock_path, STALE_LOCK_AGE)
}

fn is_older_than(lock_path: &Path, age_limit: std::time::Duration) -> bool {
	std::fs::metadata(lock_path)
		.and_then(|meta| meta.modified())
		.ok()
		.and_then(|modified| modified.elapsed().ok())
		.is_none_or(|age| age >= age_limit)
}

/// The front-end's `RepositoryHealthcheckHandler` calls healthcheck on that error, so this is the one place that heals
/// it. Only the files above go, not every `*.lock`: a branch's lock is held by a live call as often as by a dead one.
/// The remote-tracking refs are the exception, and the fetch heals those itself (`remove_stale_fetch_locks`).
fn remove_stale_locks(git_dir: &Path) {
	for name in STALE_LOCKS {
		remove_if_older_than(&git_dir.join(name), STALE_LOCK_AGE);
	}
}

fn remove_if_older_than(lock_path: &Path, age_limit: std::time::Duration) {
	if lock_path.exists() && !is_older_than(lock_path, age_limit) {
		warn!(path = %lock_path.display(), "left the lock in place: it is too young to be a crashed process's");
		return;
	}

	remove_lock(lock_path);
}

fn remove_lock(lock_path: &Path) {
	match std::fs::remove_file(lock_path) {
		Ok(()) => warn!(path = %lock_path.display(), "removed a lock left by a crashed git process"),
		Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
		Err(e) => warn!(err = %e, path = %lock_path.display(), "failed to remove a lock"),
	}
}

/// A remote-tracking ref is locked only while that one ref is written, after the network part of the fetch is over:
/// milliseconds. A lock older than this has no live holder, whoever left it.
const STALE_FETCH_LOCK_AGE: std::time::Duration = std::time::Duration::from_secs(2);

/// The locks only a fetch takes: one per remote-tracking ref it updates, and `FETCH_HEAD`'s. A fetch cut off while it
/// writes them (a tab reloaded a few seconds after it opened a catalog, during the background check for remote
/// changes) leaves them behind, and every later fetch that reaches the same ref fails with `failed to lock file ...
/// for writing` — on that branch for good. Called by the fetch itself, so `remote_lock` keeps any other fetch or push
/// of this process out.
///
/// On desktop another process can be fetching the same repository, so a lock goes once it is older than any live ref
/// write holds one. In the browser that age cannot be read: OPFS keeps no modification time, and wasmfs reports the
/// moment this tab first opened the file — a lock left by the page before a reload looks a few milliseconds old to
/// the first fetch after it. The one live holder possible there is a fetch in another tab of the same catalog (a fetch
/// with `lock = false` takes no `.gx-lock`), writing that same ref for milliseconds and with the same value the remote
/// gave both. Against that, a lock the reload left breaks every fetch of the branch, so in the browser it goes at once.
fn remove_stale_fetch_locks(git_dir: &Path) {
	let remove = |lock_path: &Path| {
		if cfg!(target_os = "emscripten") {
			remove_lock(lock_path);
		} else {
			remove_if_older_than(lock_path, STALE_FETCH_LOCK_AGE);
		}
	};
	remove(&git_dir.join("FETCH_HEAD.lock"));

	let mut dirs = vec![git_dir.join("refs").join("remotes")];
	while let Some(dir) = dirs.pop() {
		let Ok(entries) = std::fs::read_dir(&dir) else { continue };
		for entry in entries.flatten() {
			let path = entry.path();
			if path.is_dir() {
				dirs.push(path);
			} else if path.extension().is_some_and(|ext| ext == "lock") {
				remove(&path);
			}
		}
	}
}

pub fn get_config_val(repo: &Path, name: &str) -> Result<Option<String>> {
	Repo::run_read(repo, DummyCreds, |repo| {
		Ok(
			repo
				.0
				.config()?
				.open_level(git2::ConfigLevel::Local)?
				.get_bool(name)
				.map(|f| f.to_string())
				.ok(),
		)
	})
}

pub fn set_config_val(repo: &Path, name: &str, val: crate::ConfigValue) -> Result<()> {
	Repo::run_read(repo, DummyCreds, |repo| {
		let mut config = repo.0.config()?.open_level(git2::ConfigLevel::Local)?;
		match val {
			crate::ConfigValue::Str(value) => config.set_str(name, &value)?,
			crate::ConfigValue::I32(value) => config.set_i32(name, value)?,
			crate::ConfigValue::I64(value) => config.set_i64(name, value)?,
			crate::ConfigValue::Bool(value) => config.set_bool(name, value)?,
		}
		Ok(())
	})
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn storage_stats(repo: &Path) -> Result<StorageStats> {
	Repo::run_read(repo, DummyCreds, |repo| Ok(repo.collect_storage_stats()?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn gc(repo: &Path, opts: GcOptions) -> Result<()> {
	Repo::run_write(repo, DummyCreds, "gc", |repo| Ok(repo.gc(opts)?))
}

#[tracing::instrument(target = TAG, fields(repo = %repo.short()), ret)]
pub fn lfs_prune(repo: &Path) -> Result<usize> {
	Repo::run_write(repo, DummyCreds, "lfs_prune", |repo| Ok(repo.lfs_prune()?))
}

#[tracing::instrument]
pub fn get_all_cancel_tokens() -> Result<Vec<usize>> {
	Ok(Repo::<AccessTokenCreds>::get_all_ids().into_iter().map(|id| id.get()).collect())
}

pub fn reset_repo() {
	crate::cache::reset_repo()
}

pub fn set_bare(repo: &Path, bare: bool) -> Result<bool> {
	crate::cache::set_bare(repo, bare)
}

pub fn reset_file_lock(repo: &Path) {
	crate::cache::reset_file_lock(repo)
}

use git2::*;

use std::borrow::Cow;
use std::path::Path;

use crate::creds::*;
use crate::prelude::BranchEntry;

use crate::error::OrUtf8Err;
use crate::error::Result;

use crate::refmut::RefOrMut;

pub use git2::BranchType;

const TAG: &str = "git";

#[cfg(not(target_family = "wasm"))]
#[inline(always)]
fn set_mwindow_file_limit_once() {
	const FILE_LIMIT: i32 = 8192;

	static SET_OPT: std::sync::Once = std::sync::Once::new();

	SET_OPT.call_once(|| unsafe {
		let result = git2::raw::git_libgit2_opts(git2::raw::GIT_OPT_SET_MWINDOW_FILE_LIMIT as i32, FILE_LIMIT);

		if result != 0 {
			error!("failed to set GIT_OPT_SET_MWINDOW_FILE_LIMIT to {FILE_LIMIT}; result code {result}");
		}
	});
}

/// Memory of a wasm module never shrinks: whatever libgit2 maps or caches stays in the page's footprint. The defaults
/// for a 32-bit target (256 MB of pack windows, 256 MB of object cache) took the web's git worker to 0.86 GB on the
/// RSHB catalogs.
#[cfg(target_family = "wasm")]
#[inline(always)]
fn bound_memory_once() {
	const MAPPED_LIMIT: usize = 32 * 1024 * 1024;
	const WINDOW_SIZE: usize = 8 * 1024 * 1024;
	const CACHE_MAX_SIZE: isize = 16 * 1024 * 1024;

	static SET_OPT: std::sync::Once = std::sync::Once::new();

	SET_OPT.call_once(|| unsafe {
		let results = [
			git2::opts::set_mwindow_mapped_limit(MAPPED_LIMIT),
			git2::opts::set_mwindow_size(WINDOW_SIZE),
			git2::opts::set_cache_max_size(CACHE_MAX_SIZE),
		];
		for err in results.into_iter().filter_map(|result| result.err()) {
			error!("failed to bound libgit2 memory: {err}");
		}
	});
}

/// Bounds every socket read and write of libgit2, so a server that stops answering mid-transfer
/// (or mid TLS handshake) fails the operation instead of blocking the thread — and the repository
/// lock it holds — forever. The connect timeout stays at libgit2's default (0, the OS limit): a
/// non-zero one makes libgit2 give up on the first unreachable address instead of trying the next.
#[cfg(not(target_family = "wasm"))]
#[inline(always)]
fn set_server_timeout_once() {
	const DEFAULT_SERVER_TIMEOUT_MS: i32 = 60_000;
	const TIMEOUT_ENV: &str = "GRAMAX_GIT_SERVER_TIMEOUT_MS";

	static SET_OPT: std::sync::Once = std::sync::Once::new();

	SET_OPT.call_once(|| {
		let timeout = match std::env::var(TIMEOUT_ENV) {
			Ok(value) => match value.parse::<i32>() {
				Ok(parsed) if parsed >= 0 => parsed,
				_ => {
					warn!("{TIMEOUT_ENV}={value:?} is not a number of milliseconds; using {DEFAULT_SERVER_TIMEOUT_MS}");
					DEFAULT_SERVER_TIMEOUT_MS
				}
			},
			Err(_) => DEFAULT_SERVER_TIMEOUT_MS,
		};

		if let Err(err) = unsafe { git2::opts::set_server_timeout_in_milliseconds(timeout) } {
			error!("failed to set libgit2 server timeout to {timeout} ms: {err}");
		}
	});
}

/// Called before any libgit2 network operation: `Repo::open`, `Repo::init` and `Clone::clone`
/// cover every path, since the timeout is process-wide. Public for the integration test.
#[inline(always)]
pub fn init_network_timeouts() {
	#[cfg(not(target_family = "wasm"))]
	set_server_timeout_once();
}

pub struct Repo<'r, C: Creds>(pub(crate) RefOrMut<'r, git2::Repository>, pub(crate) C);

impl<'r, C: Creds> Repo<'r, C> {
	pub fn repo(&self) -> &git2::Repository {
		self.0.as_ref()
	}

	pub fn repo_mut(&mut self) -> &mut git2::Repository {
		self.0.as_mut().expect("repo is not mutable")
	}

	pub fn open<P: AsRef<Path>>(path: P, creds: C) -> Result<Self> {
		#[cfg(not(target_family = "wasm"))]
		set_mwindow_file_limit_once();
		#[cfg(target_family = "wasm")]
		bound_memory_once();

		init_network_timeouts();

		crate::ext::lfs::lfs_init_once();

		let repo = git2::Repository::open(path)?;
		let repo = if crate::cache::opens_as_bare(repo.path()) {
			let repo = git2::Repository::open_ext(repo.path(), RepositoryOpenFlags::BARE, std::iter::empty::<&Path>())?;
			// libgit2 consults the index for attributes even when the repository is bare.
			let mut index = git2::Index::new()?;
			repo.set_index(&mut index)?;
			repo
		} else {
			repo
		};

		#[cfg(target_family = "wasm")]
		if repo.config()?.get_bool("core.fileMode")? {
			repo.config()?.set_bool("core.fileMode", false)?;
		}

		let is_bare = repo.is_bare();
		let repo = Self(RefOrMut::Owned(repo), creds);
		if !is_bare {
			if let Err(err) = repo.ensure_trash_ignored() {
				warn!(target: TAG, "can't write trash patterns to .git/info/exclude: {err}");
			}
		}

		Ok(repo)
	}

	pub fn reopen(&mut self) -> Result<()> {
		*self = Self::open(self.0.path(), self.1.clone())?;
		Ok(())
	}

	pub fn init<P: AsRef<Path>>(path: P, creds: C) -> Result<Self> {
		init_network_timeouts();

		crate::ext::lfs::lfs_init_once();

		let repo = Self(RefOrMut::Owned(git2::Repository::init(path)?), creds);
		repo.ensure_objects_dir_exists()?;
		repo.ensure_trash_ignored()?;

		{
			let mut index = repo.0.index()?;
			let signature = repo.1.signature()?;
			let workdir = repo.0.workdir().ok_or(crate::error::Error::NoWorkdir)?;
			index.add_all(["."], IndexAddOption::DEFAULT, Some(&mut crate::actions::add::skip_unstageable(workdir)))?;
			index.write()?;
			let oid = index.write_tree()?;
			if let Ok(parent) = repo.0.head().and_then(|head| head.peel_to_commit()) {
				repo
					.0
					.commit(Some("HEAD"), &signature, &signature, "init", &repo.0.find_tree(oid)?, &[&parent])?;
			} else {
				repo
					.0
					.commit(Some("HEAD"), &signature, &signature, "init", &repo.0.find_tree(oid)?, &[])?;
			}
		}

		Ok(repo)
	}

	pub fn set_head(&self, refname: &str) -> Result<()> {
		let refname = if refname.starts_with("refs/heads/") {
			Cow::Borrowed(refname)
		} else {
			Cow::Owned(format!("refs/heads/{refname}"))
		};

		if !self.0.find_reference(&refname)?.is_branch() {
			let error = git2::Error::new(
				git2::ErrorCode::Invalid,
				git2::ErrorClass::Reference,
				"Switch head to non-branch is not allowed",
			);

			return Err(error.into());
		}

		self.0.set_head(&refname)?;
		Ok(())
	}
}

impl<C: Creds> Repo<'_, C> {
	pub fn resolve_branch_entry<'b>(&'b self, branch: (git2::Branch<'b>, BranchType)) -> Result<BranchEntry<'b>> {
		let refname = branch.0.name()?.or_utf8_err()?;
		let commit = self.0.resolve_reference_from_short_name(refname)?.peel_to_commit()?;
		Ok((branch, commit).into())
	}

	pub(crate) fn creds(&self) -> &C {
		&self.1
	}

	pub(crate) fn ensure_head_exists(&self) -> Result<()> {
		let Err(err) = self.0.head() else { return Ok(()) };

		if !(err.code() == ErrorCode::UnbornBranch && err.class() == ErrorClass::Reference) {
			return Err(err.into());
		}

		match self.1.signature() {
			Ok(sig) => {
				let tree = self.0.treebuilder(None)?.write()?;
				self.0.commit(Some("HEAD"), &sig, &sig, "init", &self.0.find_tree(tree)?, &[])?;
			}
			Err(err) => {
				error!(target: TAG, "failed to get signature: {err}; skip creating head");
			}
		}

		Ok(())
	}

	pub(crate) fn ensure_trash_ignored(&self) -> Result<()> {
		use std::fs::File;
		use std::io::Write;

		const TRASH: [&str; 1] = ["**/.DS_Store"];

		let exclude_file_path = self.0.path().join("info/exclude");
		let exclude = match std::fs::read_to_string(&exclude_file_path) {
			Ok(content) => content,
			Err(err) if err.kind() == std::io::ErrorKind::NotFound => String::new(),
			Err(err) => return Err(err.into()),
		};

		let mut append_exclude = String::new();

		for pattern in TRASH {
			if !exclude.lines().any(|line| line == pattern) {
				append_exclude.push('\n');
				append_exclude.push_str(pattern);
			}
		}

		if !append_exclude.is_empty() {
			append_exclude.push('\n');
			std::fs::create_dir_all(exclude_file_path.parent().unwrap())?;
			let mut file = File::options().append(true).create(true).open(&exclude_file_path)?;
			info!(target: TAG, "writing trash patterns {TRASH:?} to .git/info/exclude:\n{append_exclude}");
			file.write_all(append_exclude.as_bytes())?;
		}

		Ok(())
	}

	pub(crate) fn ensure_crlf_configured(&self) -> Result<()> {
		let mut config = self.0.config()?.open_level(ConfigLevel::Local)?;

		if !config.get_entry("core.autocrlf").map(|v| v.has_value()).unwrap_or_default() {
			config.set_str("core.autocrlf", "input")?;
		}

		if !config.get_entry("core.safecrlf").map(|v| v.has_value()).unwrap_or_default() {
			config.set_bool("core.safecrlf", false)?;
		}

		Ok(())
	}

	pub(crate) fn ensure_remote_has_postfix<'r>(&'r self, remote: git2::Remote<'r>) -> Result<git2::Remote<'r>> {
		let Some(url) = remote.url() else { return Ok(remote) };
		let Some(name) = remote.name() else { return Ok(remote) };

		if url.ends_with(".git") || url.ends_with(".git/") || !url.starts_with("http") {
			return Ok(remote);
		}

		let url = format!("{}.git", url.trim_end_matches('/'));

		info!(target: TAG, "setting remote {name} url to {url}");

		self.0.remote_set_pushurl(name, Some(url.as_str()))?;
		self.0.remote_set_url(name, url.as_str())?;

		let remote = self.0.find_remote(name)?;

		Ok(remote)
	}

	pub(crate) fn ensure_objects_dir_exists(&self) -> Result<()> {
		let objects_dir = self.0.path().join("objects");
		std::fs::create_dir_all(objects_dir.join("pack"))?;
		std::fs::create_dir_all(objects_dir.join("info"))?;
		Ok(())
	}
}

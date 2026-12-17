use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;
use std::time::Instant;

use git2::build::CheckoutBuilder;
use git2::build::RepoBuilder;
use git2::*;

use crate::cancel_token::CancelToken;
use crate::creds::ActualCreds;
use crate::ext::lfs::Lfs;
use crate::refmut::RefOrMut;

use crate::file_lock::*;
use crate::remote_callback::*;

use crate::error::{Error as RepoError, Result};
use crate::prelude::*;
use crate::time_now;

use crate::remote_progress::*;

const TAG: &str = "git:clone";

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CloneOptions {
	pub url: String,
	pub to: PathBuf,
	pub branch: Option<String>,
	pub depth: Option<i32>,
	pub cancel_token: usize,
	#[serde(default)]
	pub allow_non_empty_dir: bool,
	#[serde(default)]
	pub is_bare: bool,
	#[serde(default)]
	pub skip_lfs_pull: bool,
}

pub trait Clone<C: ActualCreds> {
	fn clone(creds: C, options: CloneOptions, callback: RemoteProgressCallback) -> Result<()>;
	fn cancel(id: usize) -> Result<bool>;
}

impl<C: ActualCreds> Clone<C> for Repo<'_, C> {
	fn clone(creds: C, opts: CloneOptions, callback: RemoteProgressCallback) -> Result<()> {
		crate::repo::init_network_timeouts();
		crate::ext::lfs::lfs_init_once();

		let lock_file_ctx = opts.clone();
		let lock_path = opts.to.join(".git").join(FILE_LOCK_PATH);

		let CloneOptions {
			url,
			to,
			branch,
			depth,
			is_bare,
			allow_non_empty_dir,
			cancel_token,
			skip_lfs_pull,
		} = opts;

		let workdir = to;
		let to = if is_bare { workdir.join(".git") } else { workdir.clone() };

		// The cleanup removes `to`, so it is armed only once the folder is known to be ours: a cancel that lands
		// between the take-over and the check below must not delete a folder the user already had.
		let cleanup_armed = std::cell::Cell::new(false);
		let cancel_token = take_over_clone(
			cancel_token,
			to.as_path(),
			Box::new(|| {
				if cleanup_armed.get() {
					cleanup(to.as_path())
				}
			}),
		)?;
		if cancel_token.is_cancelled() {
			return Err(cancelled_clone_error());
		}
		// Declared after the token so it drops first: the lock file is gone before the id is freed, and a clone
		// waiting to take over never has its own lock file removed by this one.
		let lock_file = std::sync::OnceLock::new();

		if !allow_non_empty_dir && workdir.exists() && std::fs::read_dir(&workdir)?.next().is_some() {
			let err = git2::Error::new(
				ErrorCode::Exists,
				ErrorClass::Invalid,
				format!("dir `{}` is not empty", workdir.display()),
			);

			return Err(err.into());
		}

		cleanup_armed.set(true);

		info!(
			target: TAG,
			"cloning {} into {}; branch {}; depth {}; {}",
			url,
			to.as_path().display(),
			branch.as_deref().unwrap_or("<default>"),
			depth.unwrap_or(0),
			if is_bare { "bare" } else { "workdir" }
		);

		let cbs = creds.create_remote_transfer_callbacks(cancel_token.clone(), callback.clone());

		let mut fetch_opts = FetchOptions::new();
		fetch_opts
			.remote_callbacks(cbs)
			.update_fetchhead(true)
			.follow_redirects(RemoteRedirect::All)
			.prune(FetchPrune::On)
			.download_tags(AutotagOption::All)
			.proxy_options(create_proxy_options());

		fetch_opts.add_credentials_headers(&creds);

		if let Some(depth) = depth {
			fetch_opts.depth(depth);
		}

		let repo = {
			let mut checkout_opts_none = CheckoutBuilder::new();
			checkout_opts_none.dry_run();
			let mut builder = RepoBuilder::new();
			builder.fetch_options(fetch_opts).bare(is_bare).with_checkout(checkout_opts_none);
			if let Some(branch) = branch {
				builder.branch(&branch);
			}

			builder.remote_create(|repo, name, url| {
				lock_file
					.get_or_init(|| {
						FileLock::lock_with_ctx(
							lock_path.clone(),
							FileLockData {
								cmd: "clone",
								ctx: &lock_file_ctx,
							},
						)
					})
					.as_ref()
					.map_err(|e| Error::from_str(&e.to_string()))?;

				repo.remote(name, url)
			});
			builder
				.clone(url.as_ref(), to.as_path())
				.map_err(|error| clone_error(error, &cancel_token))?
		};

		let mut last_checkout_callback = time_now() - CHUNK_TIME_SPAN;

		let mut checkout_opts = CheckoutBuilder::new();
		checkout_opts.force();

		checkout_opts.progress(|_, checkouted, total| {
			if time_now() - last_checkout_callback < CHUNK_TIME_SPAN {
				return;
			}

			last_checkout_callback = time_now();
			callback(RemoteProgress::checkout_progress(cancel_token.id(), checkouted, total));
		});

		checkout_opts.notify_on(CheckoutNotificationType::all());
		checkout_opts.notify(|_, _, _, _, _| !cancel_token.is_cancelled());

		let repo = Self(RefOrMut::Owned(repo), creds);

		match repo.0.head().and_then(|h| h.peel_to_tree()) {
			Ok(tree) => {
				if !skip_lfs_pull {
					repo
						.pull_lfs_objects_by_tree(&tree, make_lfs_callback(callback.clone(), cancel_token.clone()), cancel_token.clone())
						.map_err(|error| clone_error(error, &cancel_token))?;
				} else {
					repo.set_lazy_lfs_enabled(true)?;
				}

				if !is_bare {
					repo
						.0
						.checkout_tree(tree.as_object(), Some(&mut checkout_opts))
						.map_err(|error| clone_error(error, &cancel_token))?;
				}
			}
			Err(e) => {
				error!(target: TAG, "cloned repository has no head; skipping checkout and lfs pull; original error: {}", e);
			}
		}

		drop(checkout_opts);

		if cancel_token.is_cancelled() {
			return Err(cancelled_clone_error());
		}

		if !repo.can_push()? && repo.1.access_token().is_empty() {
			info!(target: TAG, "access token wasn't provided, deleting the remote `origin`");
			repo.0.remote_delete("origin")?;
		}

		info!(target: TAG, "clone completed");

		repo.ensure_head_exists()?;
		repo.ensure_crlf_configured()?;
		repo.ensure_trash_ignored()?;

		drop(lock_file);
		drop(cancel_token);
		Ok(())
	}

	fn cancel(id: usize) -> Result<bool> {
		let waiting = cancel_waiting_clones(id);
		Ok(CancelToken::cancel_active(id) || waiting)
	}
}

const PREVIOUS_CLONE_WAIT: Duration = Duration::from_secs(30);
const PREVIOUS_CLONE_POLL: Duration = Duration::from_millis(50);
static WAITING_CLONES: LazyLock<Mutex<HashMap<usize, Vec<Arc<AtomicBool>>>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn cancelled_clone_error() -> RepoError {
	git2::Error::new(ErrorCode::User, ErrorClass::Callback, "clone aborted").into()
}

fn clone_error(error: impl Into<RepoError>, cancel_token: &CancelToken<'_>) -> RepoError {
	if cancel_token.is_cancelled() {
		cancelled_clone_error()
	} else {
		error.into()
	}
}

struct CloneAttempt {
	id: usize,
	cancelled: Arc<AtomicBool>,
}

impl CloneAttempt {
	fn new(id: usize) -> Self {
		let cancelled = Arc::new(AtomicBool::new(false));
		if id != 0 {
			WAITING_CLONES.lock().unwrap().entry(id).or_default().push(cancelled.clone());
		}
		Self { id, cancelled }
	}

	fn is_cancelled(&self) -> bool {
		self.cancelled.load(Ordering::SeqCst)
	}
}

impl Drop for CloneAttempt {
	fn drop(&mut self) {
		let mut waiting = WAITING_CLONES.lock().unwrap();
		if let Some(attempts) = waiting.get_mut(&self.id) {
			attempts.retain(|attempt| !Arc::ptr_eq(attempt, &self.cancelled));
			if attempts.is_empty() {
				waiting.remove(&self.id);
			}
		}
	}
}

fn cancel_waiting_clones(id: usize) -> bool {
	if id == 0 {
		return false;
	}
	let waiting = WAITING_CLONES.lock().unwrap();
	let Some(attempts) = waiting.get(&id) else { return false };
	for attempt in attempts {
		attempt.store(true, Ordering::SeqCst);
	}
	true
}

/// A clone into the same path owns the same token id. It is cancelled and waited for, so its cleanup
/// cannot remove this clone's directory; a clone stuck past the wait is reported, not skipped.
fn take_over_clone<'a>(id: usize, to: &std::path::Path, mut on_cleanup: Box<dyn Fn() + 'a>) -> Result<CancelToken<'a>> {
	let attempt = CloneAttempt::new(id);
	let started = Instant::now();
	let mut cancelled_previous = false;

	loop {
		if attempt.is_cancelled() {
			return Err(cancelled_clone_error());
		}
		on_cleanup = match CancelToken::try_new_with_cleanup(id, on_cleanup) {
			Ok(token) => {
				if attempt.is_cancelled() {
					token.cancel();
					return Err(cancelled_clone_error());
				}
				return Ok(token);
			}
			Err(on_cleanup) => on_cleanup,
		};

		if !cancelled_previous {
			warn!(target: TAG, "repo at {} is already cloning; cancelling previous clone", to.display());
			cancelled_previous = true;
		}
		// Every round, not once: another waiter may take the id after the first holder stops, and it has to stop too.
		CancelToken::cancel_active(id);

		if started.elapsed() >= PREVIOUS_CLONE_WAIT {
			let err = git2::Error::new(
				ErrorCode::Locked,
				ErrorClass::Invalid,
				format!(
					"previous clone into `{}` did not stop within {} s",
					to.display(),
					PREVIOUS_CLONE_WAIT.as_secs()
				),
			);
			return Err(err.into());
		}

		std::thread::sleep(PREVIOUS_CLONE_POLL);
	}
}

fn cleanup(path: &std::path::Path) {
	match std::fs::exists(path) {
		Ok(true) => {
			if let Err(err) = std::fs::remove_dir_all(path) {
				error!(target: TAG, "failed to cleanup clone on {}, {}", path.display(), err);
			}
		}
		Ok(false) => {
			warn!(target: TAG, "called cleanup clone on {}, but the path was not found", path.display());
		}
		Err(e) => error!(target: TAG, "failed to cleanup clone on {}, {}", path.display(), e),
	}
}

#[cfg(test)]
mod tests {
	use std::path::Path;
	use std::rc::Rc;
	use std::time::Duration;
	use std::time::Instant;

	use super::*;
	use crate::creds::AccessTokenCreds;

	fn source_repo(path: &Path) -> String {
		let repo = git2::Repository::init(path).unwrap();
		std::fs::write(path.join("README.md"), "tools").unwrap();
		let mut index = repo.index().unwrap();
		index.add_path(Path::new("README.md")).unwrap();
		let tree = repo.find_tree(index.write_tree().unwrap()).unwrap();
		let sig = git2::Signature::now("test", "test@test.com").unwrap();
		repo.commit(Some("HEAD"), &sig, &sig, "init", &tree, &[]).unwrap();
		path.to_string_lossy().into_owned()
	}

	fn clone_with_progress(url: String, to: PathBuf, cancel_token: usize, callback: RemoteProgressCallback) -> Result<()> {
		let creds = AccessTokenCreds::new("test", "test@test.com", "", None, None);
		let opts = CloneOptions {
			url,
			to,
			branch: None,
			depth: None,
			cancel_token,
			allow_non_empty_dir: false,
			is_bare: false,
			skip_lfs_pull: true,
		};
		Repo::<AccessTokenCreds>::clone(creds, opts, callback)
	}

	fn clone_into(url: String, to: PathBuf, cancel_token: usize) -> std::result::Result<(), String> {
		clone_with_progress(url, to, cancel_token, Rc::new(|_| {})).map_err(|e| e.to_string())
	}

	#[rstest::rstest]
	#[case(false)]
	#[case(true)]
	fn cancelled_clone_returns_structured_error(#[case] during_checkout: bool) {
		let sandbox = tempfile::tempdir().unwrap();
		let source = source_repo(&sandbox.path().join("source"));
		let url = url::Url::from_file_path(source).unwrap().to_string();
		let to = sandbox.path().join("tools");
		let id = if during_checkout { 0x7005_c10e } else { 0x7004_c10e };
		let cancelled = std::cell::Cell::new(false);
		let callback = Rc::new(|progress| {
			let at_phase = if during_checkout {
				matches!(progress, RemoteProgress::Checkout { .. })
			} else {
				matches!(progress, RemoteProgress::ChunkedTransfer { .. })
			};
			if at_phase {
				cancelled.set(true);
				assert!(CancelToken::cancel_active(id));
			}
		});

		let error = clone_with_progress(url, to.clone(), id, callback).unwrap_err();

		assert!(cancelled.get(), "the clone never reached the cancellation phase");
		assert_eq!(error.subset(), 1);
		assert_eq!(error.class(), Some(26));
		assert_eq!(error.code(), Some(7));
		assert!(error.to_string().starts_with("clone aborted"));
		assert!(!to.exists(), "the cancelled clone left its repository behind");
		assert!(!CancelToken::is_active(id));
	}

	#[test]
	fn lfs_clone_error_is_cancelled_only_when_its_token_is_cancelled() {
		let token = CancelToken::new(0x7006_c10e);
		let failure = || {
			git2_lfs::Error::Git2(git2::Error::new(
				ErrorCode::GenericError,
				ErrorClass::Callback,
				"indexer progress callback returned -1",
			))
		};

		let error = clone_error(failure(), &token);
		assert_eq!(error.subset(), 2);
		assert_eq!(error.class(), Some(26));
		assert_eq!(error.code(), Some(1));

		token.cancel();
		let error = clone_error(failure(), &token);
		assert_eq!(error.subset(), 1);
		assert_eq!(error.class(), Some(26));
		assert_eq!(error.code(), Some(7));
		assert!(error.to_string().starts_with("clone aborted"));
	}

	#[test]
	fn clone_takes_over_a_running_clone_into_the_same_path() {
		let sandbox = tempfile::tempdir().unwrap();
		let url = source_repo(&sandbox.path().join("source"));
		let to = sandbox.path().join("tools");
		let id = 0x7001_c10e;

		let previous = CancelToken::new(id);
		let second = std::thread::spawn({
			let to = to.clone();
			move || clone_into(url, to, id)
		});

		let started = Instant::now();
		while !previous.is_cancelled() && !second.is_finished() && started.elapsed() < Duration::from_secs(5) {
			std::thread::sleep(Duration::from_millis(10));
		}

		assert!(
			previous.is_cancelled(),
			"the second clone did not cancel the running one; it finished: {}, .git exists: {}",
			second.is_finished(),
			to.join(".git").exists()
		);

		drop(previous);
		second.join().unwrap().unwrap();
		assert!(to.join(".git").exists(), "the clone that took over left no repository");
	}

	#[test]
	fn cancel_stops_a_clone_waiting_to_take_over() {
		let sandbox = tempfile::tempdir().unwrap();
		let url = source_repo(&sandbox.path().join("source"));
		let to = sandbox.path().join("tools");
		let id = 0x7003_c10e;

		let previous = CancelToken::new(id);
		let second = std::thread::spawn({
			let to = to.clone();
			move || clone_into(url, to, id)
		});

		let started = Instant::now();
		while !previous.is_cancelled() && !second.is_finished() && started.elapsed() < Duration::from_secs(5) {
			std::thread::sleep(Duration::from_millis(10));
		}
		assert!(previous.is_cancelled(), "the second clone did not start waiting");
		assert!(Repo::<AccessTokenCreds>::cancel(id).unwrap());

		drop(previous);
		assert!(second.join().unwrap().unwrap_err().contains("clone aborted"));
		assert!(!to.exists(), "the cancelled waiting clone created a repository");
		assert_eq!(cancelled_clone_error().code(), Some(7));
		assert_eq!(cancelled_clone_error().class(), Some(26));
	}

	#[test]
	fn cancel_keeps_the_running_clone_registered() {
		let id = 0x7002_c10e;
		let running = CancelToken::new(id);

		assert!(Repo::<AccessTokenCreds>::cancel(id).unwrap());
		assert!(running.is_cancelled());
		assert!(CancelToken::is_active(id), "a cancelled clone must stay registered until it stops");
	}
}

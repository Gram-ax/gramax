use std::cell::Cell;
use std::cell::RefCell;
use std::collections::HashMap;
use std::collections::HashSet;
use std::io::ErrorKind;
use std::path::Path;
use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::MutexGuard;
use std::sync::RwLock;

use serde::Serialize;

use crate::creds::Creds;
use crate::creds::DummyCreds;
use crate::error::Error;
use crate::ext::walk::Walk;
use crate::file_lock::*;
use crate::prelude::AssumeUnchanged;
use crate::prelude::Gc;
use crate::prelude::HealthcheckError;
use crate::refmut::RefOrMut;
use crate::repo::Repo;

use crate::commands::Result;

struct SafeRepository(git2::Repository);

unsafe impl Send for SafeRepository {}
unsafe impl Sync for SafeRepository {}

static GLOBAL_CACHE: Mutex<GlobalCache> = Mutex::new(None);

static CACHE_GENERATION: AtomicU64 = AtomicU64::new(0);

// An opening policy for this process only. It survives cache resets and never changes core.bare on disk.
static BARE_REPOSITORIES: RwLock<Option<HashSet<PathBuf>>> = RwLock::new(None);

pub(crate) fn opens_as_bare(git_dir: &Path) -> bool {
	BARE_REPOSITORIES
		.read()
		.unwrap_or_else(|e| e.into_inner())
		.as_ref()
		.is_some_and(|paths| paths.contains(&canonical_path(git_dir)))
}

pub fn set_bare(repo_path: &Path, bare: bool) -> Result<bool> {
	let remote = remote_lock(repo_path);
	let _remote = remote.lock().unwrap_or_else(|e| e.into_inner());
	let lock = repo_lock(repo_path);
	let _exclusive = lock.write().unwrap_or_else(|e| e.into_inner());
	let opened = git2::Repository::open(repo_path).and_then(|repo| {
		if bare {
			repo.head()?.peel_to_tree()?;
		}
		Ok(repo)
	});
	let repo = match opened {
		Ok(repo) => repo,
		Err(error)
			if matches!(
				error.class(),
				git2::ErrorClass::Repository
					| git2::ErrorClass::Config
					| git2::ErrorClass::Reference
					| git2::ErrorClass::Odb
					| git2::ErrorClass::Object
					| git2::ErrorClass::Tree
			) =>
		{
			return Ok(false);
		}
		Err(error) => return Err(error.into()),
	};
	if repo.is_bare() {
		return Ok(true);
	}
	let git_dir = canonical_path(repo.path());
	let changed = {
		let mut paths = BARE_REPOSITORIES.write().unwrap_or_else(|e| e.into_inner());
		let paths = paths.get_or_insert_with(HashSet::new);
		if bare {
			paths.insert(git_dir)
		} else {
			paths.remove(&git_dir)
		}
	};
	if changed {
		reset_repo();
	}
	Ok(true)
}

type GlobalCache = Option<HashMap<PathBuf, SafeRepository>>;

/// One lock per repository: readers share it, a writer holds it alone.
///
/// Every command runs on a pool thread of its own, and until now a read ran alongside whatever
/// write was in flight. The index is not rewritten in place but replaced — a temporary file
/// renamed over it — so a status or a count that opened the old file while an add renamed the
/// new one into place read a descriptor that no longer existed. Taken before the global cache
/// mutex and never inside it, so the two cannot wait for each other.
static REPO_LOCKS: LockMap<RwLock<()>> = Mutex::new(None);

/// One exchange with the remote at a time per repository. A fetch waiting on the network holds no
/// repository lock, and a fetch, a push or a recover alongside it prunes and rewrites the same remote
/// refs — one drops what the other has just written, or fails to lock it.
static REMOTE_LOCKS: LockMap<Mutex<()>> = Mutex::new(None);

type LockMap<L> = Mutex<Option<HashMap<PathBuf, Arc<L>>>>;

fn canonical_path(repo_path: &Path) -> PathBuf {
	repo_path.canonicalize().unwrap_or_else(|_| repo_path.to_path_buf())
}

fn lock_of<L: Default>(locks: &LockMap<L>, repo_path: &Path) -> Arc<L> {
	let mut locks = locks.lock().unwrap_or_else(|e| e.into_inner());
	locks
		.get_or_insert_with(HashMap::new)
		.entry(canonical_path(repo_path))
		.or_default()
		.clone()
}

fn repo_lock(repo_path: &Path) -> Arc<RwLock<()>> {
	lock_of(&REPO_LOCKS, repo_path)
}

/// Taken before the repository lock, never under it.
pub(crate) fn remote_lock(repo_path: &Path) -> Arc<Mutex<()>> {
	lock_of(&REMOTE_LOCKS, repo_path)
}

fn lock_global_cache() -> MutexGuard<'static, GlobalCache> {
	GLOBAL_CACHE.lock().unwrap_or_else(|e| e.into_inner())
}

thread_local! {
	static LOCAL_CACHE: RefCell<HashMap<PathBuf, git2::Repository>> = RefCell::new(HashMap::new());
	static LOCAL_GENERATION: Cell<u64> = const { Cell::new(0) };
}

fn check_and_clear_local_cache() {
	let global_gen = CACHE_GENERATION.load(Ordering::Acquire);
	LOCAL_GENERATION.with(|local_gen| {
		if local_gen.get() != global_gen {
			LOCAL_CACHE.with_borrow_mut(|cache| cache.clear());
			local_gen.set(global_gen);
		}
	});
}

fn with_local_repo<P, F, R>(repo_path: P, f: F) -> Result<R>
where
	P: AsRef<Path>,
	R: Serialize,
	F: FnOnce(&mut git2::Repository) -> Result<R>,
{
	check_and_clear_local_cache();

	let canonical_path = canonical_path(repo_path.as_ref());

	LOCAL_CACHE.with_borrow_mut(|cache| {
		if !cache.contains_key(&canonical_path) {
			let repo = Repo::open(repo_path.as_ref(), DummyCreds)?;
			cache.insert(canonical_path.clone(), repo.0.take().unwrap());
		}

		let repo = cache.get_mut(&canonical_path).unwrap();
		f(repo)
	})
}

fn with_global_repo<P, F, R>(repo_path: P, f: F) -> Result<R>
where
	P: AsRef<Path>,
	R: Serialize,
	F: FnOnce(&mut git2::Repository) -> Result<R>,
{
	let canonical_path = canonical_path(repo_path.as_ref());

	let mut cache = lock_global_cache();
	let map = cache.get_or_insert_with(HashMap::new);

	if !map.contains_key(&canonical_path) {
		let repo = Repo::open(repo_path.as_ref(), DummyCreds)?;
		map.insert(canonical_path.clone(), SafeRepository(repo.0.take().unwrap()));
	}

	let repo = map.get_mut(&canonical_path).unwrap();
	f(&mut repo.0)
}

impl<'r, C: Creds + Clone> Repo<'r, C> {
	pub fn run_read<P, F, R>(repo_path: P, creds: C, f: F) -> Result<R>
	where
		P: AsRef<Path>,
		R: Serialize,
		F: FnOnce(Repo<'_, C>) -> Result<R>,
	{
		let lock = repo_lock(repo_path.as_ref());
		let _shared = lock.read().unwrap_or_else(|e| e.into_inner());

		let lock_path = repo_path.as_ref().join(".git").join(FILE_LOCK_PATH);

		if FileLock::get_locked_ctx(&lock_path)?.is_some() {
			healthcheck_if_locked(&repo_path, &lock_path, &creds)?;
		}

		with_local_repo(&repo_path, |repo| f(Repo(RefOrMut::Ref(repo), creds)))
	}

	/// A read that waits on a remote. Holding the repository lock through it holds every write of that
	/// repository behind the network for as long as the remote takes to answer — a minute on a bad link.
	/// It touches refs, objects and working files, never the index, so it is not the reader the lock is for.
	///
	/// Without the lock only the remote lock keeps a recover away, and a recover deletes every ref and
	/// object. A caller that does not hold the remote lock reads them in `local` of `run_remote_read_after`.
	pub fn run_remote_read<P, F, R>(repo_path: P, creds: C, f: F) -> Result<R>
	where
		P: AsRef<Path>,
		R: Serialize,
		F: FnOnce(Repo<'_, C>) -> Result<R>,
	{
		Self::run_remote_read_after(repo_path, creds, |_| Ok(()), |repo, ()| f(repo))
	}

	/// `run_remote_read` that first reads the repository: `local` — trees, blobs, refs — runs under the
	/// shared lock, so a recover, which holds the lock exclusive while it deletes the objects, waits for it
	/// or runs before it. The lock goes before `remote` talks to the network.
	pub fn run_remote_read_after<P, L, T, F, R>(repo_path: P, creds: C, local: L, remote: F) -> Result<R>
	where
		P: AsRef<Path>,
		R: Serialize,
		L: FnOnce(&Repo<'_, C>) -> Result<T>,
		F: FnOnce(Repo<'_, C>, T) -> Result<R>,
	{
		let lock = repo_lock(repo_path.as_ref());
		let shared = lock.read().unwrap_or_else(|e| e.into_inner());

		let lock_path = repo_path.as_ref().join(".git").join(FILE_LOCK_PATH);

		if FileLock::get_locked_ctx(&lock_path)?.is_some() {
			healthcheck_if_locked(&repo_path, &lock_path, &creds)?;
		}

		with_local_repo(&repo_path, |repo| {
			let repo = Repo(RefOrMut::Ref(repo), creds);
			let input = local(&repo)?;
			drop(shared);
			remote(repo, input)
		})
	}

	pub fn run_read_no_lock<P, F, R>(repo_path: P, creds: C, f: F) -> Result<R>
	where
		P: AsRef<Path>,
		R: Serialize,
		F: FnOnce(Repo<'_, C>) -> Result<R>,
	{
		let lock = repo_lock(repo_path.as_ref());
		let _shared = lock.read().unwrap_or_else(|e| e.into_inner());

		with_local_repo(&repo_path, |repo| f(Repo(RefOrMut::Ref(repo), creds)))
	}

	pub fn run_write<P, F, R>(repo_path: P, creds: C, context: &str, f: F) -> Result<R>
	where
		P: AsRef<Path>,
		R: Serialize,
		F: FnOnce(Repo<'_, C>) -> Result<R>,
	{
		let lock = repo_lock(repo_path.as_ref());
		let _exclusive = lock.write().unwrap_or_else(|e| e.into_inner());

		let result = with_global_repo(&repo_path, |repo| {
			let lock_path = repo.path().join(FILE_LOCK_PATH);
			if let Some(data) = FileLock::get_locked_ctx(&lock_path)? {
				warn!(path = ?repo.path(), ?data, "lock file is locked; healthchecking");

				let repo_wrapper = Repo(RefOrMut::Mut(repo), creds.clone());
				let bad_objects = repo_wrapper.healthcheck()?;

				if bad_objects.is_empty() {
					info!("healthcheck passed; unlocking stuck lock file");
					FileLock::unlock(&lock_path)?;
				} else {
					let prev_log = repo_wrapper.last_gc()?;
					let err = HealthcheckError {
						bad_objects: Some(bad_objects),
						inner: Some(git2::Error::from_str(&data)),
						prev_log,
					};
					return Err(Error::FileLockHealthcheckFailed(err).into());
				}
			}

			let file_lock = create_file_lock(repo, lock_path, context)?;

			// Before the operation, not after: the mark is what makes the operation cheap, and the first
			// one of a session is the one the user is waiting on. Best-effort — a repository that cannot
			// be marked is a repository that works as it always did, only slower.
			{
				let marker = Repo(RefOrMut::Mut(repo), creds.clone());
				if let Err(error) = marker.assume_unchanged_if_sole_writer() {
					warn!(?error, "could not mark the index assume-unchanged");
				}
			}

			let result = f(Repo(RefOrMut::Mut(repo), creds));
			drop(file_lock);
			result
		});

		if result.is_ok() {
			invalidate_local_caches();
		}

		result
	}

	pub fn run_write_no_lock<P, F, R>(repo_path: P, creds: C, f: F) -> Result<R>
	where
		P: AsRef<Path>,
		R: Serialize,
		F: FnOnce(Repo<'_, C>) -> Result<R>,
	{
		let lock = repo_lock(repo_path.as_ref());
		let _exclusive = lock.write().unwrap_or_else(|e| e.into_inner());

		with_global_repo(&repo_path, |repo| f(Repo(RefOrMut::Mut(repo), creds)))
	}
}

fn healthcheck_if_locked<P, C>(repo_path: P, lock_path: &Path, creds: &C) -> Result<()>
where
	P: AsRef<Path>,
	C: Creds + Clone,
{
	with_global_repo(&repo_path, |repo| {
		let Some(data) = FileLock::get_locked_ctx(lock_path)? else {
			return Ok(());
		};

		warn!(repo_path = ?repo.path(), ?data, "lock file is locked; healthchecking");

		let repo_wrapper = Repo(RefOrMut::Mut(repo), creds.clone());
		let bad_objects = repo_wrapper.healthcheck()?;

		if bad_objects.is_empty() {
			info!("healthcheck passed; unlocking stuck lock file");
			FileLock::unlock(lock_path)?;
			return Ok(());
		}

		let prev_log = repo_wrapper.last_gc()?;
		let err = HealthcheckError {
			bad_objects: Some(bad_objects),
			inner: Some(git2::Error::from_str(&data)),
			prev_log,
		};
		Err(Error::FileLockHealthcheckFailed(err).into())
	})
}

fn create_file_lock(_repo: &git2::Repository, lock_path: PathBuf, cmd: &str) -> Result<FileLock> {
	match FileLock::lock_with_ctx(lock_path.clone(), FileLockData { cmd, ctx: &() }) {
		Ok(lock) => Ok(lock),
		Err(FileLockError::WouldBlock(data)) => {
			warn!(%data, "lock file would block; forcing unlock");
			FileLock::unlock(&lock_path)?;
			Ok(FileLock::lock_with_ctx(lock_path, FileLockData { cmd, ctx: &() })?)
		}
		Err(FileLockError::Other(e)) if e.kind() == ErrorKind::PermissionDenied => Ok(FileLock::dummy()),
		Err(e) => Err(e.into()),
	}
}

fn invalidate_local_caches() {
	CACHE_GENERATION.fetch_add(1, Ordering::Release);
}

pub fn reset_file_lock(repo_path: &Path) {
	let lock_path = repo_path.join(".git").join(FILE_LOCK_PATH);
	info!(path = %lock_path.display(), "unlocking lock file");
	if let Err(e) = FileLock::unlock(&lock_path) {
		warn!(err = %e, path = %lock_path.display(), "failed to unlock lock file");
	}
}

pub fn reset_repo() {
	invalidate_local_caches();

	let mut cache = lock_global_cache();
	*cache = None;

	LOCAL_CACHE.with_borrow_mut(|cache| cache.clear());
	LOCAL_GENERATION.with(|gen| gen.set(CACHE_GENERATION.load(Ordering::Acquire)));
}

#[cfg(test)]
mod tests {
	use tempfile::tempdir;

	use super::*;
	use std::sync::atomic::AtomicBool;
	use std::sync::mpsc;
	use std::thread;
	use std::time::Duration;

	/// The cases below share `GLOBAL_CACHE` and `CACHE_GENERATION`, and cargo runs them at once. One
	/// filling the global cache while another asserts it is empty fails a test that is not wrong —
	/// and the assert holds the lock as it panics, so the poisoned mutex takes a third case with it.
	/// Held for the length of each case, they take turns instead.
	static TEST_LOCK: Mutex<()> = Mutex::new(());

	/// A guard that a poisoned lock still hands over: the poison belongs to whichever case panicked,
	/// and reporting it again in every case after that hides which one it was.
	fn exclusive() -> MutexGuard<'static, ()> {
		let guard = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
		reset_repo();
		guard
	}

	fn global_cache_contains(path: &Path) -> bool {
		let cache = lock_global_cache();
		cache.as_ref().is_some_and(|m| m.contains_key(path))
	}

	fn global_cache_is_empty() -> bool {
		lock_global_cache().is_none()
	}

	#[test]
	fn bare_open_policy_invalidates_handles_and_survives_reset() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		let disk = git2::Repository::init(tmp.path()).unwrap();
		let tree_id = disk.treebuilder(None).unwrap().write().unwrap();
		let tree = disk.find_tree(tree_id).unwrap();
		let signature = git2::Signature::now("Test", "test@example.com").unwrap();
		disk.commit(Some("HEAD"), &signature, &signature, "initial", &tree, &[]).unwrap();
		let git_dir = disk.path().to_path_buf();
		std::fs::write(tmp.path().join("staged.txt"), "staged").unwrap();
		let mut disk_index = disk.index().unwrap();
		disk_index.add_path(Path::new("staged.txt")).unwrap();
		disk_index.write().unwrap();
		let index_path = git_dir.join("index");
		let index_bytes = std::fs::read(&index_path).unwrap();
		assert!(!Repo::run_read(tmp.path(), DummyCreds, |repo| Ok(repo.repo().is_bare())).unwrap());
		assert!(!Repo::run_write(tmp.path(), DummyCreds, "test", |repo| Ok(repo.repo().is_bare())).unwrap());

		set_bare(tmp.path(), true).unwrap();
		assert!(Repo::run_read(tmp.path(), DummyCreds, |repo| Ok(repo.repo().is_bare())).unwrap());
		assert!(Repo::run_write(tmp.path(), DummyCreds, "test", |repo| Ok(repo.repo().is_bare())).unwrap());
		reset_repo();
		let mut repo = Repo::open(&git_dir, DummyCreds).unwrap();
		repo.reopen().unwrap();
		assert!(repo.repo().is_bare());
		assert!(repo.repo().workdir().is_none());
		let mut memory_index = repo.repo().index().unwrap();
		assert!(memory_index.path().is_none());
		assert!(memory_index.is_empty());
		assert!(memory_index.write().is_err());
		assert_eq!(std::fs::read(&index_path).unwrap(), index_bytes);
		std::fs::write(&index_path, "damaged index").unwrap();
		repo.reopen().unwrap();
		assert!(repo.repo().index().unwrap().is_empty());
		assert_eq!(std::fs::read(&index_path).unwrap(), b"damaged index");
		std::fs::write(&index_path, &index_bytes).unwrap();
		assert!(!git2::Repository::open(tmp.path()).unwrap().is_bare());
		assert!(!disk.config().unwrap().get_bool("core.bare").unwrap());

		set_bare(tmp.path(), false).unwrap();
		assert!(!Repo::run_read(tmp.path(), DummyCreds, |repo| Ok(repo.repo().is_bare())).unwrap());
		assert_eq!(Repo::run_read(tmp.path(), DummyCreds, |repo| Ok(repo.repo().index()?.len())).unwrap(), 1);
	}

	#[test]
	fn test_read_uses_local_cache() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();

		let _ = Repo::run_read(&path, DummyCreds, |_| Ok(()));

		LOCAL_CACHE.with_borrow(|cache| {
			let canonical = path.canonicalize().unwrap();
			assert!(cache.contains_key(&canonical), "Read should cache locally");
		});
	}

	#[test]
	fn test_write_uses_global_cache() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();
		let canonical = path.canonicalize().unwrap();

		let _ = Repo::run_write(&path, DummyCreds, "test", |_| Ok(()));

		assert!(global_cache_contains(&canonical), "Write should cache globally");
	}

	#[test]
	fn test_reset_clears_all_caches() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();
		let canonical = path.canonicalize().unwrap();

		let _ = Repo::run_read(&path, DummyCreds, |_| Ok(()));
		let _ = Repo::run_write(&path, DummyCreds, "test", |_| Ok(()));

		reset_repo();

		LOCAL_CACHE.with_borrow(|cache| {
			assert!(!cache.contains_key(&canonical), "Local cache should be cleared");
		});

		assert!(global_cache_is_empty(), "Global cache should be cleared");
	}

	/// A reset on one thread empties the cache another thread is holding.
	///
	/// The two threads hand over explicitly rather than sleeping past each other: the reader has to
	/// have cached something before the reset, and has to check after it. Timed with sleeps, a loaded
	/// machine reorders the two and the test fails while the code is right.
	#[test]
	fn test_generation_invalidates_other_threads() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();

		let (cached, wait_for_cached) = mpsc::channel();
		let (reset_done, wait_for_reset) = mpsc::channel();

		let path_clone = path.clone();
		let handle = thread::spawn(move || {
			let _ = Repo::run_read(&path_clone, DummyCreds, |_| Ok(()));
			cached.send(()).unwrap();

			wait_for_reset.recv().unwrap();
			check_and_clear_local_cache();

			LOCAL_CACHE.with_borrow(|cache| {
				let canonical = path_clone.canonicalize().unwrap();
				assert!(!cache.contains_key(&canonical), "Local cache should be invalidated by reset");
			});
		});

		wait_for_cached.recv().unwrap();
		reset_repo();
		reset_done.send(()).unwrap();

		handle.join().unwrap();
	}

	#[test]
	fn test_concurrent_read_lock_free() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();

		let handles: Vec<_> = (0..10)
			.map(|_| {
				let p = path.clone();
				thread::spawn(move || {
					for _ in 0..100 {
						let result = Repo::run_read(&p, DummyCreds, |_| Ok(42));
						assert_eq!(result.unwrap(), 42);
					}
				})
			})
			.collect();

		for h in handles {
			h.join().unwrap();
		}
	}

	#[test]
	fn test_read_waits_for_write() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();
		let writing = Arc::new(AtomicBool::new(false));
		let (started_tx, started_rx) = mpsc::channel();

		let writer = {
			let path = path.clone();
			let writing = writing.clone();
			thread::spawn(move || {
				Repo::run_write(&path, DummyCreds, "test", |_| {
					writing.store(true, Ordering::SeqCst);
					started_tx.send(()).unwrap();
					thread::sleep(Duration::from_millis(300));
					writing.store(false, Ordering::SeqCst);
					Ok(())
				})
			})
		};
		started_rx.recv().unwrap();

		let saw_writer = Repo::run_read(&path, DummyCreds, |_| Ok(writing.load(Ordering::SeqCst))).unwrap();
		writer.join().unwrap().unwrap();

		assert!(!saw_writer, "a read ran while a write held the repository");
	}

	#[test]
	fn test_reads_share_the_repository() {
		let _guard = exclusive();
		let tmp = tempdir().unwrap();
		git2::Repository::init(tmp.path()).unwrap();

		let path = tmp.path().to_path_buf();
		let (inside_tx, inside_rx) = mpsc::channel();
		let (second_tx, second_rx) = mpsc::channel();

		// The first read stays inside until the second one signals from inside its own closure: with
		// shared reads the signal comes, with exclusive ones the second read cannot start and the wait
		// runs out.
		let reader = {
			let path = path.clone();
			thread::spawn(move || {
				Repo::run_read(&path, DummyCreds, |_| {
					inside_tx.send(()).unwrap();
					Ok(second_rx.recv_timeout(Duration::from_secs(5)).is_ok())
				})
			})
		};
		inside_rx.recv().unwrap();

		Repo::run_read(&path, DummyCreds, |_| Ok(second_tx.send(()).is_ok())).unwrap();
		let overlapped = reader.join().unwrap().unwrap();

		assert!(overlapped, "a read waited for another read");
	}
}

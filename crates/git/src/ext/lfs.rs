use git2::build::CheckoutBuilder;
use git2::*;
use git2_lfs::ext::RepoLfsExt;
use git2_lfs::Pointer;
use url::Url;

use std::collections::HashSet;
use std::ffi::OsStr;
use std::path::Path;
use std::path::PathBuf;
use std::sync::PoisonError;
use std::sync::RwLock;
use std::time::Duration;

use serde::Serialize;

use crate::cancel_token::CancelToken;
use crate::prelude::Branch;
use crate::prelude::*;
use crate::Result;

const TAG: &str = "git:lfs";

#[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
const CONCURRENCY_LIMIT: usize = 16;

#[cfg(target_family = "wasm")]
const CONCURRENCY_LIMIT: usize = 2;

type OnProgress<'a> = Option<Box<git2_lfs::remote::OnProgress<'a>>>;

const CHUNK_TIME_SPAN: Duration = Duration::from_millis(500);

static EAGER_PULL_SKIPPED_EXTENSIONS: RwLock<Vec<String>> = RwLock::new(Vec::new());

/// File extensions (no dot, any case) whose LFS objects the eager pull of a whole tree leaves on the
/// remote, process-wide. A pull of an exact path still downloads them. Empty by default.
pub fn set_eager_lfs_pull_skipped_extensions(extensions: Vec<String>) {
	*EAGER_PULL_SKIPPED_EXTENSIONS.write().unwrap_or_else(PoisonError::into_inner) = extensions;
}

fn eager_lfs_pull_skipped_extensions() -> Vec<String> {
	EAGER_PULL_SKIPPED_EXTENSIONS.read().unwrap_or_else(PoisonError::into_inner).clone()
}

fn has_extension(name: &str, extensions: &[String]) -> bool {
	Path::new(name)
		.extension()
		.and_then(OsStr::to_str)
		.is_some_and(|extension| extensions.iter().any(|skipped| skipped.eq_ignore_ascii_case(extension)))
}

/// Where the LFS pointers of the requested paths are read from.
#[derive(Clone, Copy)]
pub enum PointerSource<'t> {
	/// Working copy — in a bare repo, the HEAD tree.
	Workdir,
	/// Tree of a specific commit, e.g. a historical version. The working copy is never touched.
	Tree(&'t Tree<'t>),
}

/// An LFS object available on the local disk.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LfsObjectFile {
	pub oid: String,
	pub size: usize,
	pub path: PathBuf,
}

/// Reads the blob only when it has the size of a pointer: a plain blob may be the whole video.
pub(crate) fn pointer_of_blob(repo: &Repository, id: Oid) -> Result<Option<Pointer>> {
	let (size, kind) = repo.odb()?.read_header(id)?;
	if kind != ObjectType::Blob || !git2_lfs::POINTER_ROUGH_LEN.contains(&size) {
		return Ok(None);
	}
	Ok(Pointer::from_str_short(repo.find_blob(id)?.content()))
}

pub trait Lfs {
	fn push_lfs_objects(&self, remote: &git2::Remote<'_>, callback: OnProgress, cancel: CancelToken) -> Result<()>;

	/// The pointers of `paths` in `source` whose objects are not in `.git/lfs/objects` yet. Reads the
	/// repository only — the tree, its blobs, the working copy; the network is `pull_lfs_objects`.
	fn missing_lfs_pointers(&self, paths: &[PathBuf], source: PointerSource) -> Vec<Pointer>;

	/// Pulls the objects of exactly `paths`. Paths without a pointer in `source` are skipped.
	fn pull_lfs_objects_exact(&self, paths: &[PathBuf], source: PointerSource, callback: OnProgress, cancel: CancelToken) -> Result<()>;

	/// LFS objects absent locally that the files of `tree` need, files with `skipped_extensions` aside.
	fn find_eager_pull_lfs_objects(&self, tree: &Tree, skipped_extensions: &[String]) -> Result<Vec<Pointer>>;

	fn pull_lfs_objects_by_tree(&self, tree: &Tree, callback: OnProgress, cancel: CancelToken) -> Result<()>;

	fn pull_lfs_objects_by_head(&self, callback: OnProgress, cancel: CancelToken) -> Result<()>;

	fn pull_lfs_objects(&self, objects: &[Pointer], callback: OnProgress, cancel: CancelToken) -> Result<()>;

	/// The local file of the LFS object of `pointer`, the one at `path`, pulled first when it is absent.
	fn lfs_object_file(&self, pointer: &Pointer, path: &Path, cancel: CancelToken) -> Result<LfsObjectFile>;

	/// Re-checks `paths` out of HEAD so the pulled objects replace their pointers in the working copy.
	/// Rewrites the index for those paths: a write, to run after the pull that read the repository.
	fn checkout_lfs_paths(&self, paths: &[PathBuf]) -> Result<()>;

	fn is_lazy_lfs_enabled(&self) -> Result<bool>;

	fn set_lazy_lfs_enabled(&self, enabled: bool) -> Result<()>;
}

pub(crate) fn lfs_init_once() {
	static ONCE: std::sync::Once = std::sync::Once::new();

	ONCE.call_once(|| {
		git2_lfs::LfsBuilder::default().install("filter=lfs").unwrap();
	});
}

/// reqwest sends credentials found in the URL as an `Authorization` header of its own, and a token on
/// top of them makes a second one, which the server rejects (GitLab behind nginx: 400 Bad Request). A
/// URL with a password -- a CI clone, `https://gitlab-ci-token:<token>@host/...` -- authorizes the
/// request itself; a bare username is dropped so that the token does.
fn lfs_access_token(url: &mut Url, access_token: &str) -> Option<String> {
	if url.password().is_some() {
		return None;
	}
	_ = url.set_username("");
	Some(access_token.to_string())
}

pub(crate) fn make_lfs_callback<'a>(callback: RemoteProgressCallback<'a>, cancel: CancelToken<'a>) -> OnProgress<'a> {
	use crate::time_now;
	use std::cell::RefCell;

	let now = RefCell::new(time_now() - CHUNK_TIME_SPAN);
	let bytes_handled = RefCell::new(0);

	let callback = Box::new(move |progress: git2_lfs::remote::Progress| {
		if time_now() - *now.borrow() < CHUNK_TIME_SPAN {
			return;
		}

		let prev_time = now.replace(time_now());
		let prev_bytes_handled = bytes_handled.replace(progress.bytes_handled());

		let delta_time = (*now.borrow() - prev_time).as_secs_f64();
		let delta_bytes = progress.bytes_handled() - prev_bytes_handled;

		let download_speed_bytes = (delta_bytes as f64 / delta_time) as usize;

		callback(RemoteProgress::Lfs {
			id: cancel.id(),
			is_cancelled: cancel.is_cancelled(),
			download_speed_bytes,
			data: progress,
		});
	});

	Some(callback)
}

impl<C: ActualCreds> Repo<'_, C> {
	fn missing_lfs_pointers_in_workdir(&self, paths: &[PathBuf]) -> Vec<Pointer> {
		self.retain_missing(paths.iter().filter_map(|path| self.0.try_get_dangling_pointer(path).ok().flatten()))
	}

	fn missing_lfs_pointers_in_tree(&self, tree: &Tree, paths: &[PathBuf]) -> Vec<Pointer> {
		self.retain_missing(paths.iter().filter_map(|path| match self.pointer_at(tree, path) {
			Ok(pointer) => pointer,
			Err(err) => {
				info!(target: TAG, "no pointer at {} in tree: {err}; skip", path.display());
				None
			}
		}))
	}

	fn retain_missing(&self, pointers: impl Iterator<Item = Pointer>) -> Vec<Pointer> {
		let lfs_objects_dir = self.lfs_objects_dir();
		pointers.filter(|pointer| !pointer.is_object_present(&lfs_objects_dir)).collect()
	}

	fn lfs_objects_dir(&self) -> PathBuf {
		self.0.path().join("lfs/objects")
	}

	pub(crate) fn pointer_at(&self, tree: &Tree, path: &Path) -> Result<Option<Pointer>> {
		self.pointer_by_id(tree.get_path(path)?.id())
	}

	fn pointer_by_id(&self, id: Oid) -> Result<Option<Pointer>> {
		pointer_of_blob(&self.0, id)
	}
}

impl<C: ActualCreds> Lfs for Repo<'_, C> {
	fn checkout_lfs_paths(&self, paths: &[PathBuf]) -> Result<()> {
		let Some(workdir) = self.0.workdir() else {
			warn!(target: TAG, "workdir not found; skipping checkout even if `checkout` is true");
			return Ok(());
		};

		let mut checkout_opts = CheckoutBuilder::new();
		checkout_opts.force();
		paths.iter().for_each(|path| {
			_ = std::fs::remove_file(workdir.join(path)).inspect_err(|err| warn!(target: TAG, "failed to remove file {}: {}", path.display(), err));
			checkout_opts.path(path);
		});

		self
			.0
			.checkout_tree(self.0.head()?.peel_to_tree()?.as_object(), Some(&mut checkout_opts))?;
		Ok(())
	}

	fn is_lazy_lfs_enabled(&self) -> Result<bool> {
		Ok(
			self
				.0
				.config()?
				.open_level(ConfigLevel::Local)?
				.get_bool("lfs.lazy")
				.ok()
				.is_none_or(|l| l),
		)
	}

	fn set_lazy_lfs_enabled(&self, enabled: bool) -> Result<()> {
		self.0.config()?.open_level(ConfigLevel::Local)?.set_bool("lfs.lazy", enabled)?;
		Ok(())
	}

	fn push_lfs_objects(&self, remote: &git2::Remote<'_>, callback: OnProgress, cancel: CancelToken) -> Result<()> {
		let local_branch = self.branch_by_head()?;

		let upstream = local_branch
			.upstream()
			.inspect_err(
				|e| warn!(target: TAG, "push: can not find upstream for branch {}: {}", local_branch.name().unwrap_or_default().unwrap_or_default(), e),
			)
			.ok();

		let head = local_branch.get();

		let objects_to_push = match upstream {
			Some(upstream) => self.0.find_lfs_objects_to_push(head, Some(upstream.get()), 100)?,
			None => {
				// What the server already holds; a clone keeps no local copy of the default branch until it is checked out.
				let default_branch = self
					.default_branch_name()?
					.and_then(|name| self.branch_by_name(name, Some(BranchType::Remote)).ok());
				self.0.find_lfs_objects_to_push(head, default_branch.as_ref().map(|b| b.get()), 50)?
			}
		};

		if objects_to_push.is_empty() {
			info!(target: TAG, "no lfs objects to push; skip");
			return Ok(());
		}

		info!(target: TAG, "found {} objects to push", objects_to_push.len());

		let Some(mut url) = remote.url().and_then(|u| u.parse::<Url>().ok()) else {
			error!(target: TAG, "remote has no url; skipping lfs pull");
			return Ok(());
		};

		url
			.path_segments_mut()
			.map_err(|_| git2::Error::from_str("invalid url"))?
			.push("info")
			.push("lfs");

		#[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
		reqwest::push(
			&self.0,
			url,
			Some(self.1.access_token().to_string()),
			reqwest::make_proxy_batch_headers(&self.1),
			&objects_to_push,
			callback,
			cancel,
		)?;

		#[cfg(target_family = "wasm")]
		wasm::push(&self.0, url, Some(self.1.access_token().to_string()), &objects_to_push, callback, cancel)?;

		Ok(())
	}

	fn missing_lfs_pointers(&self, paths: &[PathBuf], source: PointerSource) -> Vec<Pointer> {
		let missing = match source {
			PointerSource::Workdir => self.missing_lfs_pointers_in_workdir(paths),
			PointerSource::Tree(tree) => self.missing_lfs_pointers_in_tree(tree, paths),
		};

		info!(target: TAG, paths = ?paths, missing = ?missing, "resolved {} pointers needing pull of {} provided paths", missing.len(), paths.len());

		missing
	}

	fn pull_lfs_objects_exact(&self, paths: &[PathBuf], source: PointerSource, callback: OnProgress, cancel: CancelToken) -> Result<()> {
		let missing = self.missing_lfs_pointers(paths, source);
		self.pull_lfs_objects(&missing, callback, cancel)
	}

	fn lfs_object_file(&self, pointer: &Pointer, path: &Path, cancel: CancelToken) -> Result<LfsObjectFile> {
		let lfs_objects_dir = self.lfs_objects_dir();
		if !pointer.is_object_present(&lfs_objects_dir) {
			self.pull_lfs_objects(std::slice::from_ref(pointer), None, cancel)?;
		}
		if !pointer.is_object_present(&lfs_objects_dir) {
			let message = format!("lfs object {} of {} was not pulled", pointer.hex(), path.display());
			return Err(git2::Error::new(ErrorCode::NotFound, ErrorClass::Odb, message).into());
		}

		Ok(LfsObjectFile {
			oid: pointer.hex(),
			size: pointer.size(),
			path: lfs_objects_dir.join(pointer.path()),
		})
	}

	fn pull_lfs_objects_by_head(&self, callback: OnProgress, cancel: CancelToken) -> Result<()> {
		let head = self.0.head()?;
		let upstream = self
			.branch_by_head()?
			.upstream()
			.inspect_err(|e| warn!(target: TAG, "pull: can not find upstream for branch {}: {}", head.shorthand().unwrap_or_default(), e));

		if let Ok(upstream) = upstream {
			let tree = upstream.get().peel_to_tree()?;
			self.pull_lfs_objects_by_tree(&tree, callback, cancel)
		} else {
			Ok(())
		}
	}

	fn find_eager_pull_lfs_objects(&self, tree: &Tree, skipped_extensions: &[String]) -> Result<Vec<Pointer>> {
		let lfs_objects_dir = self.lfs_objects_dir();
		let mut missing = HashSet::new();

		tree.walk(TreeWalkMode::PreOrder, |dir, entry| {
			let name = entry.name().unwrap_or_default();
			if entry.kind() != Some(ObjectType::Blob) || has_extension(name, skipped_extensions) {
				return TreeWalkResult::Ok;
			}
			match self.pointer_by_id(entry.id()) {
				Ok(Some(pointer)) if !pointer.is_object_present(&lfs_objects_dir) => _ = missing.insert(pointer),
				Ok(_) => (),
				Err(err) => warn!(target: TAG, "blob {} ({dir}{name}) is unreadable: {err}", entry.id()),
			}
			TreeWalkResult::Ok
		})?;

		Ok(missing.into_iter().collect())
	}

	fn pull_lfs_objects_by_tree(&self, tree: &Tree, callback: OnProgress, cancel: CancelToken) -> Result<()> {
		let missing = self.find_eager_pull_lfs_objects(tree, &eager_lfs_pull_skipped_extensions())?;

		if missing.is_empty() {
			return Ok(());
		}

		info!(target: TAG, "found {} missing LFS objects; pulling", missing.len());

		self.pull_lfs_objects(&missing, callback, cancel)
	}

	fn pull_lfs_objects(&self, objects: &[Pointer], callback: OnProgress, cancel: CancelToken) -> Result<()> {
		if objects.is_empty() {
			return Ok(());
		}

		let remote = self.0.find_remote("origin")?;
		let remote = self.ensure_remote_has_postfix(remote)?;

		let Some(mut url) = remote.url().and_then(|u| u.parse::<Url>().ok()) else {
			error!(target: TAG, "remote has no url; skipping lfs pull");
			return Ok(());
		};

		url
			.path_segments_mut()
			.map_err(|_| git2::Error::from_str("invalid url"))?
			.push("info")
			.push("lfs");

		let access_token = lfs_access_token(&mut url, self.1.access_token());

		#[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
		reqwest::pull(
			&self.0,
			url,
			access_token,
			reqwest::make_proxy_batch_headers(&self.1),
			&objects,
			callback,
			cancel,
		)?;

		#[cfg(target_family = "wasm")]
		wasm::pull(&self.0, url, access_token, objects, callback, cancel)?;

		Ok(())
	}
}

#[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
mod reqwest {
	use ::reqwest::header::{HeaderMap, HeaderName, HeaderValue};
	use git2_lfs::remote::reqwest::ReqwestLfsClient;
	use git2_lfs::remote::LfsClient;
	use git2_lfs::Pointer;
	use url::Url;

	use crate::cancel_token::CancelToken;
	use crate::prelude::ActualCreds;
	use crate::Result;

	use super::OnProgress;

	pub fn make_proxy_batch_headers<C: ActualCreds>(creds: &C) -> HeaderMap {
		let mut headers = HeaderMap::new();

		if !creds.access_token().is_empty() {
			headers.insert(
				HeaderName::from_static("x-private-token"),
				HeaderValue::from_str(creds.access_token()).expect("access token header value must be valid"),
			);
		}

		headers.insert(
			HeaderName::from_static("x-git-username"),
			HeaderValue::from_str(creds.username()).expect("username header value must be valid"),
		);

		if let Some(protocol) = creds.protocol() {
			headers.insert(
				HeaderName::from_static("x-protocol"),
				HeaderValue::from_str(protocol).expect("protocol header value must be valid"),
			);
		}

		headers
	}

	pub fn pull(
		repo: &git2::Repository,
		url: Url,
		access_token: Option<String>,
		headers: HeaderMap,
		missing: &[Pointer],
		callback: OnProgress,
		cancel: CancelToken,
	) -> Result<()> {
		let client = ReqwestLfsClient::new(url, access_token).headers(headers);
		let lfs_client = LfsClient::new(repo, client)
			.concurrency_limit(super::CONCURRENCY_LIMIT)
			.on_progress(callback);

		tokio::task::block_in_place(|| {
			tokio::runtime::Handle::current().block_on(async {
				tokio::select! {
					result = lfs_client.pull(missing) => result,
					_ = async {
						while !cancel.is_cancelled() {
							tokio::time::sleep(tokio::time::Duration::from_millis(150)).await;
						}
					} => Ok(())
				}
			})
		})
		.map_err(git2_lfs::Error::from)?;

		Ok(())
	}

	pub fn push(
		repo: &git2::Repository,
		url: Url,
		access_token: Option<String>,
		headers: HeaderMap,
		objects: &[Pointer],
		callback: OnProgress,
		cancel: CancelToken,
	) -> Result<()> {
		let client = ReqwestLfsClient::new(url, access_token).headers(headers);
		let lfs_client = LfsClient::new(repo, client)
			.concurrency_limit(super::CONCURRENCY_LIMIT)
			.on_progress(callback);

		tokio::task::block_in_place(|| {
			tokio::runtime::Handle::current().block_on(async {
				tokio::select! {
					result = lfs_client.push(objects) => result,
					_ = async {
						while !cancel.is_cancelled() {
							tokio::time::sleep(tokio::time::Duration::from_millis(150)).await;
						}
					} => Ok(())
				}
			})
		})
		.map_err(git2_lfs::Error::from)?;

		Ok(())
	}
}

#[cfg(target_family = "wasm")]
pub mod wasm {
	use std::ffi::c_char;
	use std::str::FromStr;
	use std::sync::Mutex;

	use git2_lfs::remote::BatchObject;
	use git2_lfs::remote::BatchRequest;
	use git2_lfs::remote::BatchResponse;
	use git2_lfs::remote::LfsClient;
	use git2_lfs::Pointer;

	use git2_lfs::remote::ObjectAction;
	use git2_lfs::remote::RemoteError;
	use git2_lfs::remote::UploadProgress;
	use git2_lfs::remote::Write;

	use git2_lfs::sha2::Digest;
	use git2_lfs::sha2::Sha256;
	use url::Url;

	use super::OnProgress;

	use crate::cancel_token::CancelToken;

	const USER_AGENT: &str = "gx-lfs/0.0.0";

	extern "C" {
		fn em_lfs_http_init(url: *const c_char, buf_size: usize, method: *const c_char, access_token: *const c_char) -> i32;
		fn em_lfs_http_set_header(id: i32, header: *const c_char, value: *const c_char);
		fn em_lfs_http_upload_start(id: i32, body: *const c_char, len: usize);
		fn em_lfs_http_upload_wait(id: i32) -> i32;
		fn em_lfs_http_upload_sent(id: i32) -> f64;
		fn em_http_read(id: i32, ptr: *const u8, len: usize) -> i32;
		fn em_http_free(id: i32);
	}

	/// Sends the request and waits for its end without reporting progress: connId on success, a negative code otherwise.
	fn send(conn_id: i32, body: &[u8]) -> i32 {
		unsafe { em_lfs_http_upload_start(conn_id, body.as_ptr().cast(), body.len()) };
		loop {
			let res = unsafe { em_lfs_http_upload_wait(conn_id) };
			if res != 0 {
				return res;
			}
		}
	}

	pub struct WasmLfsClient {
		url: Url,
		access_token: Option<String>,

		active_conn_id: Mutex<i32>,
	}

	impl WasmLfsClient {
		pub fn new(url: Url, access_token: Option<String>) -> Self {
			Self {
				url,
				access_token,
				active_conn_id: Mutex::new(0),
			}
		}

		fn free_current_conn(&self) {
			let mut active_conn_id = self.active_conn_id.lock().unwrap();
			if *active_conn_id > 0 {
				unsafe { em_http_free(*active_conn_id) };
				*active_conn_id = 0;
			}
		}
	}

	impl Drop for WasmLfsClient {
		fn drop(&mut self) {
			self.free_current_conn();
		}
	}

	#[async_trait::async_trait]
	impl git2_lfs::remote::LfsRemote for WasmLfsClient {
		async fn batch(&self, req: BatchRequest) -> Result<BatchResponse, RemoteError> {
			const BUF_SIZE: usize = 1024;

			let mut batch_url = self.url.clone();

			batch_url
				.path_segments_mut()
				.map_err(|_| RemoteError::UrlParse(url::ParseError::RelativeUrlWithoutBase))?
				.pop_if_empty()
				.push("objects")
				.push("batch");

			let token = self.access_token.clone();

			let batch_url_cstr = std::ffi::CString::new(batch_url.as_str()).unwrap();
			let method_cstr = std::ffi::CString::new("POST").unwrap();
			let access_token_cstr = std::ffi::CString::new(token.as_deref().unwrap_or("")).unwrap();

			let body = serde_json::to_string(&req).map_err(|e| RemoteError::Custom(Box::new(e)))?;

			let conn_id = unsafe { em_lfs_http_init(batch_url_cstr.as_ptr(), BUF_SIZE, method_cstr.as_ptr(), access_token_cstr.as_ptr()) };

			if conn_id <= 0 {
				let err = std::io::Error::other("failed to initialize http connection");
				return Err(RemoteError::Custom(Box::new(err)));
			}

			*self.active_conn_id.lock().unwrap() = conn_id;

			handle_http_error(send(conn_id, body.as_bytes()))?;

			let mut total = Vec::new();
			let mut buf = [0; BUF_SIZE];
			let mut read = unsafe { em_http_read(conn_id, buf.as_mut_ptr(), buf.len()) };

			while read > 0 {
				total.extend_from_slice(&buf[..read as usize]);
				read = unsafe { em_http_read(conn_id, buf.as_mut_ptr(), buf.len()) };
				handle_http_error(read)?;
			}

			self.free_current_conn();

			let res = String::from_utf8(total).map_err(|e| RemoteError::Custom(Box::new(e)))?;
			let res = serde_json::from_str::<BatchResponse>(&res).map_err(|e| RemoteError::Custom(Box::new(e)))?;

			Ok(res)
		}

		async fn download(&self, action: &ObjectAction, to: &mut Write) -> Result<Pointer, RemoteError> {
			const BUF_SIZE: usize = 1024 * 1024;

			let url_cstr = std::ffi::CString::from_str(&action.href).unwrap();

			let access_token_cstr = std::ffi::CString::new(self.access_token.as_deref().unwrap_or("")).unwrap();
			let method_cstr = std::ffi::CString::new("GET").unwrap();

			let conn_id = unsafe { em_lfs_http_init(url_cstr.as_ptr(), BUF_SIZE, method_cstr.as_ptr(), access_token_cstr.as_ptr()) } as i32;

			if conn_id <= 0 {
				let err = std::io::Error::other("failed to initialize http connection");
				return Err(RemoteError::Custom(Box::new(err)));
			}

			for (header, value) in action.header.iter() {
				let header_cstr = std::ffi::CString::from_str(header).unwrap();
				let value_cstr = std::ffi::CString::from_str(value).unwrap();
				unsafe { em_lfs_http_set_header(conn_id, header_cstr.as_ptr(), value_cstr.as_ptr()) };
			}

			send(conn_id, &[]);
			handle_http_error(conn_id)?;

			let mut buf = [0u8; BUF_SIZE];
			let mut size = 0;
			let mut read = unsafe { em_http_read(conn_id, buf.as_mut_ptr(), buf.len()) };

			let mut checksum = Sha256::new();

			while read > 0 {
				size += read;
				checksum.update(&buf[..read as usize]);
				to.write(&buf[..read as usize]).map_err(|e| RemoteError::Io(std::io::Error::other(e)))?;
				read = unsafe { em_http_read(conn_id, buf.as_mut_ptr(), buf.len()) };
				handle_http_error(read)?;
			}

			let checksum = checksum.finalize();

			self.free_current_conn();

			Ok(Pointer::from_parts(&checksum, size as usize))
		}

		async fn upload(&self, action: &ObjectAction, blob: &[u8], progress: UploadProgress) -> Result<(), RemoteError> {
			const BUF_SIZE: usize = 1024;

			let url_cstr = std::ffi::CString::from_str(&action.href).unwrap();
			let access_token_cstr = std::ffi::CString::new(self.access_token.as_deref().unwrap_or("")).unwrap();
			let method_cstr = std::ffi::CString::new("PUT").unwrap();

			let conn_id = unsafe { em_lfs_http_init(url_cstr.as_ptr(), BUF_SIZE, method_cstr.as_ptr(), access_token_cstr.as_ptr()) };

			if conn_id <= 0 {
				let err = std::io::Error::other("failed to initialize http connection");
				return Err(RemoteError::Custom(Box::new(err)));
			}

			for (header, value) in action.header.iter() {
				let header_cstr = std::ffi::CString::from_str(header).unwrap();
				let value_cstr = std::ffi::CString::from_str(value).unwrap();
				unsafe { em_lfs_http_set_header(conn_id, header_cstr.as_ptr(), value_cstr.as_ptr()) };
			}

			unsafe { em_lfs_http_upload_start(conn_id, blob.as_ptr().cast(), blob.len()) };

			// The wait is synchronous to Rust: yielding after each report lets the push pass it on, and lets
			// the other upload run, so this one frees its own connection rather than `active_conn_id`.
			let res = loop {
				let res = unsafe { em_lfs_http_upload_wait(conn_id) };
				if res != 0 {
					break res;
				}
				progress.sent_and_yield(unsafe { em_lfs_http_upload_sent(conn_id) } as usize).await;
			};

			unsafe { em_http_free(conn_id) };
			handle_http_error(res)
		}

		async fn verify(&self, action: &ObjectAction, pointer: &Pointer) -> Result<(), RemoteError> {
			const BUF_SIZE: usize = 1024;

			let url_cstr = std::ffi::CString::from_str(&action.href).unwrap();
			let access_token_cstr = std::ffi::CString::new(self.access_token.as_deref().unwrap_or("")).unwrap();
			let method_cstr = std::ffi::CString::new("POST").unwrap();

			let conn_id = unsafe { em_lfs_http_init(url_cstr.as_ptr(), BUF_SIZE, method_cstr.as_ptr(), access_token_cstr.as_ptr()) };

			if conn_id <= 0 {
				let err = std::io::Error::other("failed to initialize http connection");
				return Err(RemoteError::Custom(Box::new(err)));
			}

			*self.active_conn_id.lock().unwrap() = conn_id;

			for (header, value) in action.header.iter() {
				let header_cstr = std::ffi::CString::from_str(header).unwrap();
				let value_cstr = std::ffi::CString::from_str(value).unwrap();
				unsafe { em_lfs_http_set_header(conn_id, header_cstr.as_ptr(), value_cstr.as_ptr()) };
			}

			unsafe {
				em_lfs_http_set_header(
					conn_id,
					std::ffi::CString::new("User-Agent").unwrap().as_ptr(),
					std::ffi::CString::new(USER_AGENT).unwrap().as_ptr(),
				)
			};

			let body = serde_json::to_string(&BatchObject {
				oid: pointer.hex(),
				size: pointer.size() as u64,
			})
			.map_err(|e| RemoteError::Custom(Box::new(e)))?;

			handle_http_error(send(conn_id, body.as_bytes()))?;

			self.free_current_conn();

			Ok(())
		}
	}

	fn handle_http_error(res: i32) -> Result<(), RemoteError> {
		if res == -403 || res == -401 {
			return Err(RemoteError::AccessDenied);
		}

		if res == -404 {
			return Err(RemoteError::NotFound);
		}

		if res < 0 {
			let err = std::io::Error::other(format!("failed to send http request: {}", res));
			return Err(RemoteError::Custom(Box::new(err)));
		}

		Ok(())
	}

	pub fn pull(
		repo: &git2::Repository,
		url: Url,
		access_token: Option<String>,
		missing: &[Pointer],
		callback: OnProgress,
		_cancel: CancelToken,
	) -> crate::Result<()> {
		let client = WasmLfsClient::new(url, access_token);
		let lfs_remote = LfsClient::new(repo, client)
			.concurrency_limit(super::CONCURRENCY_LIMIT)
			.on_progress(callback);

		futures::executor::block_on(lfs_remote.pull(missing)).map_err(git2_lfs::Error::from)?;

		Ok(())
	}

	pub fn push(
		repo: &git2::Repository,
		url: Url,
		access_token: Option<String>,
		objects: &[Pointer],
		callback: OnProgress,
		cancel: CancelToken,
	) -> crate::Result<()> {
		let client = WasmLfsClient::new(url, access_token);
		let lfs_remote = LfsClient::new(repo, client)
			.concurrency_limit(super::CONCURRENCY_LIMIT)
			.on_progress(callback);

		let result = futures::executor::block_on(lfs_remote.push(objects));
		// As on the native side: the git push after it reports the cancel, not the aborted upload.
		if cancel.is_cancelled() {
			return Ok(());
		}
		result.map_err(git2_lfs::Error::from)?;

		Ok(())
	}
}

#[cfg(test)]
mod tests {
	use super::lfs_access_token;
	use url::Url;

	#[test]
	fn lfs_request_has_one_authorization_source() {
		let mut ci = Url::parse("https://gitlab-ci-token:job@host/group/repo.git/info/lfs").unwrap();
		assert_eq!(lfs_access_token(&mut ci, "token"), None);
		assert_eq!(ci.as_str(), "https://gitlab-ci-token:job@host/group/repo.git/info/lfs");

		let mut user_only = Url::parse("https://pavel@host/group/repo.git/info/lfs").unwrap();
		assert_eq!(lfs_access_token(&mut user_only, "token"), Some("token".to_string()));
		assert_eq!(user_only.as_str(), "https://host/group/repo.git/info/lfs");

		let mut plain = Url::parse("https://host/group/repo.git/info/lfs").unwrap();
		assert_eq!(lfs_access_token(&mut plain, "token"), Some("token".to_string()));
	}
}

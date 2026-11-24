//! A read that waits on a remote must not hold the repository's writers behind it: a background fetch
//! stuck on a silent server kept `git add` of a new article waiting until the fetch timed out. Fetches
//! still take turns — two of them prune and rewrite the same remote refs.

#![cfg(not(target_family = "wasm"))]

use std::io::Read;
use std::io::Write;
use std::net::TcpListener;
use std::path::Path;
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Duration;

use gramaxgit::actions::remote::RemoteOptions;
use gramaxgit::commands::TreeReadScope;
use gramaxgit::creds::AccessTokenCreds;
use gramaxgit::ext::merge_requests::CreateMergeRequest;

const SERVER_TIMEOUT_MS: u64 = 6_000;
const WITHIN: Duration = Duration::from_secs(3);
const ADVERTISEMENT_DELAY: Duration = Duration::from_millis(1_500);
const LFS_PULL: usize = 7;

#[test]
fn reads_stuck_on_the_network() {
	// SAFETY: the only test in this binary, and no thread has been started yet.
	unsafe {
		std::env::set_var("GRAMAX_GIT_SERVER_TIMEOUT_MS", SERVER_TIMEOUT_MS.to_string());
		for proxy in ["http_proxy", "HTTP_PROXY", "https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"] {
			std::env::remove_var(proxy);
		}
	}

	let (port, accepted) = spawn_silent_server();
	let url = format!("http://127.0.0.1:{port}/repo.git");

	write_does_not_wait_for_them(&url, &accepted);
	fetch_waits_for_the_fetch_in_flight(&url, &accepted);
	push_waits_for_the_fetch_in_flight(&url, &accepted);
	merge_request_push_waits_for_the_fetch_in_flight(&url, &accepted);
	default_branch_waits_for_the_recover_in_flight();
}

fn write_does_not_wait_for_them(url: &str, accepted: &mpsc::Receiver<()>) {
	forget_earlier_connections(accepted);
	let fetch = |path: PathBuf| {
		let _ = gramaxgit::commands::fetch(&path, creds(), RemoteOptions::default(), false);
	};
	let default_branch = |path: PathBuf| {
		let _ = gramaxgit::commands::default_branch(&path, creds());
	};
	let lfs_object_file = |path: PathBuf| {
		let runtime = tokio::runtime::Builder::new_multi_thread().enable_all().build().expect("tokio runtime");
		let _ =
			runtime.block_on(async { gramaxgit::commands::lfs_object_file(&path, creds(), TreeReadScope::Head, Path::new("clip.mp4"), LFS_PULL.into()) });
	};

	for (name, read) in [
		("default_branch", &default_branch as &(dyn Fn(PathBuf) + Sync)),
		("fetch", &fetch),
		("lfs_object_file", &lfs_object_file),
	] {
		let dir = tempfile::tempdir().expect("temp dir");
		init_repo_with_origin(dir.path(), url);
		commit_lfs_pointer(dir.path());
		std::fs::write(dir.path().join("article.md"), "\n\n").expect("write article");

		std::thread::scope(|scope| {
			let path = dir.path().to_path_buf();
			scope.spawn(move || read(path));
			accepted.recv_timeout(Duration::from_secs(10)).expect("the read never reached the server");

			let (done, wait_done) = mpsc::channel();
			let path = dir.path().to_path_buf();
			scope.spawn(move || {
				let _ = done.send(gramaxgit::commands::add(&path, vec![PathBuf::from("article.md")], false));
			});

			let added = wait_done.recv_timeout(WITHIN);
			assert!(added.is_ok(), "{name}: add waited for a read stuck on the network");
			added.unwrap().expect("add");
			// The LFS client has no timeout of its own: without this the pull waits out the silent server.
			let _ = gramaxgit::commands::cancel(LFS_PULL);
		});
	}
}

fn fetch_waits_for_the_fetch_in_flight(url: &str, accepted: &mpsc::Receiver<()>) {
	forget_earlier_connections(accepted);
	let dir = tempfile::tempdir().expect("temp dir");
	init_repo_with_origin(dir.path(), url);

	std::thread::scope(|scope| {
		for lock in [false, true] {
			let path = dir.path().to_path_buf();
			scope.spawn(move || gramaxgit::commands::fetch(&path, creds(), RemoteOptions::default(), lock));
			if !lock {
				accepted
					.recv_timeout(Duration::from_secs(10))
					.expect("the first fetch never reached the server");
			}
		}

		let overlapped = accepted.recv_timeout(WITHIN).is_ok();
		assert!(!overlapped, "a second fetch reached the server while the first one was in flight");
	});
}

/// A push writes the remote refs the fetch is pruning: started alongside, the fetch drops the ref the
/// push has just created, or one of the two fails to lock it.
fn push_waits_for_the_fetch_in_flight(url: &str, accepted: &mpsc::Receiver<()>) {
	forget_earlier_connections(accepted);
	let dir = tempfile::tempdir().expect("temp dir");
	init_repo_with_origin(dir.path(), url);
	commit_file(dir.path());

	std::thread::scope(|scope| {
		let path = dir.path().to_path_buf();
		scope.spawn(move || gramaxgit::commands::fetch(&path, creds(), RemoteOptions::default(), false));
		accepted
			.recv_timeout(Duration::from_secs(10))
			.expect("the fetch never reached the server");

		let path = dir.path().to_path_buf();
		scope.spawn(move || gramaxgit::commands::push(&path, creds(), RemoteOptions::default(), std::rc::Rc::new(|_| {})));

		let overlapped = accepted.recv_timeout(WITHIN).is_ok();
		assert!(!overlapped, "a push reached the server while a fetch was in flight");
	});
}

/// Creating a merge request into a branch the remote lacks pushes that branch first — the same remote
/// refs the fetch is pruning.
fn merge_request_push_waits_for_the_fetch_in_flight(url: &str, accepted: &mpsc::Receiver<()>) {
	forget_earlier_connections(accepted);
	let dir = tempfile::tempdir().expect("temp dir");
	init_repo_with_origin(dir.path(), url);
	commit_file(dir.path());
	let target = checkout_new_branch(dir.path(), "feature");

	std::thread::scope(|scope| {
		let path = dir.path().to_path_buf();
		scope.spawn(move || gramaxgit::commands::fetch(&path, creds(), RemoteOptions::default(), false));
		accepted
			.recv_timeout(Duration::from_secs(10))
			.expect("the fetch never reached the server");

		let path = dir.path().to_path_buf();
		scope.spawn(move || {
			let mr = CreateMergeRequest {
				target_branch_ref: target,
				..Default::default()
			};
			gramaxgit::commands::create_or_update_merge_request(&path, mr, creds())
		});

		let overlapped = accepted.recv_timeout(WITHIN).is_ok();
		assert!(
			!overlapped,
			"creating a merge request pushed its target branch while a fetch was in flight"
		);
	});
}

/// `default_branch` asks the remote for the branch name without the repository lock, then reads that
/// branch and its commit. A recover started meanwhile deletes every ref and object under the exclusive
/// lock: the read must wait for it, not look them up halfway through it.
fn default_branch_waits_for_the_recover_in_flight() {
	let dir = tempfile::tempdir().expect("temp dir");
	let (port, accepted) = spawn_advertising_server(&corrupt_repo(dir.path()));
	init_origin(dir.path(), &format!("http://127.0.0.1:{port}/repo.git"));

	std::thread::scope(|scope| {
		let (done, wait_done) = mpsc::channel();

		let path = dir.path().to_path_buf();
		let finished = done.clone();
		scope.spawn(move || {
			let _ = gramaxgit::commands::default_branch(&path, creds());
			let _ = finished.send("default_branch");
		});
		accepted
			.recv_timeout(Duration::from_secs(10))
			.expect("default_branch never reached the server");

		let path = dir.path().to_path_buf();
		scope.spawn(move || {
			let _ = gramaxgit::commands::recover(&path, creds(), 0.into(), std::rc::Rc::new(|_| {}));
			let _ = done.send("recover");
		});
		accepted
			.recv_timeout(Duration::from_secs(10))
			.expect("the recover never reached the server");

		let first = wait_done
			.recv_timeout(Duration::from_millis(SERVER_TIMEOUT_MS * 3))
			.expect("neither finished");
		assert_eq!(first, "recover", "default_branch read the refs and objects of a recover in flight");
	});
}

/// Two commits with the first one's object deleted: the healthcheck fails, so a recover deletes the refs
/// and objects and fetches them again. Returns the head commit.
fn corrupt_repo(path: &Path) -> git2::Oid {
	let repo = git2::Repository::init(path).expect("init repo");
	commit_file(path);
	let first = repo.head().expect("head").peel_to_commit().expect("first commit").id();
	std::fs::write(path.join("article.md"), "\n\n\n").expect("write article");
	let mut index = repo.index().expect("index");
	index.add_path(Path::new("article.md")).expect("add");
	index.write().expect("write index");
	let tree = repo.find_tree(index.write_tree().expect("tree")).expect("find tree");
	let sig = git2::Signature::now("test", "test@test.com").expect("signature");
	let parent = repo.find_commit(first).expect("first commit");
	let head = repo.commit(Some("HEAD"), &sig, &sig, "article", &tree, &[&parent]).expect("commit");

	let hex = first.to_string();
	std::fs::remove_file(path.join(".git/objects").join(&hex[..2]).join(&hex[2..])).expect("delete the first commit");
	head
}

fn init_origin(path: &Path, url: &str) {
	let repo = git2::Repository::open(path).expect("open repo");
	repo.remote("origin", url).expect("add origin");
}

/// Answers the ref advertisement — `master` at `head`, the default branch — after a pause long enough
/// for a recover to start, and never answers a fetch's pack request.
fn spawn_advertising_server(head: &git2::Oid) -> (u16, mpsc::Receiver<()>) {
	fn pkt(line: &str) -> String {
		format!("{:04x}{line}", line.len() + 4)
	}

	let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback listener");
	let port = listener.local_addr().expect("listener address").port();
	let (accepted, wait_accepted) = mpsc::channel();
	let body = format!(
		"{}0000{}{}0000",
		pkt("# service=git-upload-pack\n"),
		pkt(&format!("{head} HEAD\0symref=HEAD:refs/heads/master multi_ack side-band-64k ofs-delta\n")),
		pkt(&format!("{head} refs/heads/master\n")),
	);

	std::thread::spawn(move || {
		for stream in listener.incoming() {
			let Ok(mut stream) = stream else { continue };
			let body = body.clone();
			let accepted = accepted.clone();
			std::thread::spawn(move || {
				let mut request = [0u8; 4096];
				let read = stream.read(&mut request).unwrap_or(0);
				if !request[..read].starts_with(b"GET ") {
					std::thread::sleep(Duration::from_millis(SERVER_TIMEOUT_MS * 4));
					return;
				}

				let _ = accepted.send(());
				std::thread::sleep(ADVERTISEMENT_DELAY);
				let _ = write!(
					stream,
					"HTTP/1.1 200 OK\r\nContent-Type: application/x-git-upload-pack-advertisement\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
					body.len()
				);
			});
		}
	});

	(port, wait_accepted)
}

/// Checks out a new branch `name` at `HEAD` and returns the branch it left.
fn checkout_new_branch(path: &Path, name: &str) -> String {
	let repo = git2::Repository::open(path).expect("open repo");
	let head = repo.head().expect("head");
	let previous = head.shorthand().expect("head name").to_string();
	repo.branch(name, &head.peel_to_commit().expect("head commit"), false).expect("branch");
	repo.set_head(&format!("refs/heads/{name}")).expect("set head");
	previous
}

/// Commits `clip.mp4` as the pointer of an LFS object the repository does not have.
fn commit_lfs_pointer(path: &Path) {
	let pointer = format!("version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize 9\n", "c".repeat(64));
	std::fs::write(path.join("clip.mp4"), pointer).expect("write pointer");
	let repo = git2::Repository::open(path).expect("open repo");
	let mut index = repo.index().expect("index");
	index.add_path(Path::new("clip.mp4")).expect("add");
	index.write().expect("write index");
	let tree = repo.find_tree(index.write_tree().expect("tree")).expect("find tree");
	let sig = git2::Signature::now("test", "test@test.com").expect("signature");
	repo.commit(Some("HEAD"), &sig, &sig, "clip", &tree, &[]).expect("commit");
}

fn commit_file(path: &Path) {
	let repo = git2::Repository::open(path).expect("open repo");
	std::fs::write(path.join("article.md"), "\n\n").expect("write article");
	let mut index = repo.index().expect("index");
	index.add_path(Path::new("article.md")).expect("add");
	index.write().expect("write index");
	let tree = repo.find_tree(index.write_tree().expect("tree")).expect("find tree");
	let sig = git2::Signature::now("test", "test@test.com").expect("signature");
	repo.commit(Some("HEAD"), &sig, &sig, "article", &tree, &[]).expect("commit");
}

/// A read the previous case left waiting reaches the server after its turn — that is not this case's.
fn forget_earlier_connections(accepted: &mpsc::Receiver<()>) {
	while accepted.try_recv().is_ok() {}
}

fn creds() -> AccessTokenCreds {
	AccessTokenCreds::new("test", "test@test.com", "token", None, None)
}

/// Accepts every connection, reports it, reads the request and never answers.
fn spawn_silent_server() -> (u16, mpsc::Receiver<()>) {
	let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback listener");
	let port = listener.local_addr().expect("listener address").port();
	let (accepted, wait_accepted) = mpsc::channel();

	std::thread::spawn(move || {
		for stream in listener.incoming() {
			let Ok(mut stream) = stream else { continue };
			let _ = accepted.send(());
			std::thread::spawn(move || {
				let _ = stream.read(&mut [0u8; 1024]);
				std::thread::sleep(Duration::from_millis(SERVER_TIMEOUT_MS * 4));
			});
		}
	});

	(port, wait_accepted)
}

fn init_repo_with_origin(path: &Path, url: &str) {
	let repo = git2::Repository::init(path).expect("init repo");
	repo.remote("origin", url).expect("add origin");
}

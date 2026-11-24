//! A server that accepts the connection and then goes silent must fail the fetch with
//! `GIT_TIMEOUT`, not block it forever — over plain http and over TLS, where the hang was seen.

#![cfg(not(target_family = "wasm"))]

use std::io::Read;
use std::net::TcpListener;
use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;
use std::time::Instant;

use gramaxgit::actions::remote::RemoteOptions;
use gramaxgit::commands::ErrorInfo;
use gramaxgit::creds::AccessTokenCreds;

const TEST_TIMEOUT_MS: u64 = 1_500;
const GIVE_UP_AFTER: Duration = Duration::from_secs(30);

const GIT_TIMEOUT: i32 = 37;
const NET_CLASS: u32 = 12;

#[test]
fn fetch_from_silent_server_fails_by_timeout() {
	// SAFETY: the only test in this binary, and no thread has been started yet.
	unsafe {
		std::env::set_var("GRAMAX_GIT_SERVER_TIMEOUT_MS", TEST_TIMEOUT_MS.to_string());
		for proxy in ["http_proxy", "HTTP_PROXY", "https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"] {
			std::env::remove_var(proxy);
		}
	}

	let port = spawn_silent_server();

	for scheme in ["http", "https"] {
		let started = Instant::now();
		let err = fetch_in_background(&format!("{scheme}://127.0.0.1:{port}/repo.git"));

		assert_eq!(
			(err.code, err.class),
			(Some(GIT_TIMEOUT), Some(NET_CLASS)),
			"{scheme}: expected GIT_TIMEOUT, got {err}"
		);
		assert!(started.elapsed() < GIVE_UP_AFTER, "{scheme}: fetch took {:?}", started.elapsed());
	}
}

/// Accepts every connection, reads the first bytes (a request or a TLS ClientHello) and never answers.
fn spawn_silent_server() -> u16 {
	let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback listener");
	let port = listener.local_addr().expect("listener address").port();

	std::thread::spawn(move || {
		for stream in listener.incoming() {
			let Ok(mut stream) = stream else { continue };
			std::thread::spawn(move || {
				let _ = stream.read(&mut [0u8; 1024]);
				std::thread::sleep(GIVE_UP_AFTER * 2);
			});
		}
	});

	port
}

/// Runs the production fetch on its own thread, so a missing timeout fails the test instead of hanging it.
fn fetch_in_background(url: &str) -> ErrorInfo {
	let dir = tempfile::tempdir().expect("temp dir");
	init_repo_with_origin(dir.path(), url);

	let (tx, rx) = mpsc::channel();
	let path = dir.path().to_path_buf();

	std::thread::spawn(move || {
		let creds = AccessTokenCreds::new("test", "test@test.com", "token", None, None);
		let _ = tx.send(gramaxgit::commands::fetch(&path, creds, RemoteOptions::default(), false));
	});

	match rx.recv_timeout(GIVE_UP_AFTER) {
		Ok(result) => result.expect_err("fetch from a silent server must fail"),
		Err(_) => panic!("{url}: fetch did not return within {GIVE_UP_AFTER:?} — the libgit2 timeout is not in effect"),
	}
}

fn init_repo_with_origin(path: &Path, url: &str) {
	let repo = git2::Repository::init(path).expect("init repo");
	repo.remote("origin", url).expect("add origin");
}

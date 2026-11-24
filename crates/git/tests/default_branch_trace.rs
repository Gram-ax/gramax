#![cfg(not(target_family = "wasm"))]

use std::io::{Read, Seek, Write};
use std::net::{TcpListener, TcpStream};

use gramaxgit::commands::default_branch;
use gramaxgit::creds::AccessTokenCreds;

fn default_branch_log(response: &'static [u8]) -> String {
	let directory = tempfile::tempdir().expect("temporary directory");
	let git = git2::Repository::init(directory.path()).expect("create repository");
	let listener = TcpListener::bind("127.0.0.1:0").expect("listen for Git requests");
	let address = listener.local_addr().expect("listener address");
	git.remote("origin", &format!("http://{address}/test.git")).expect("configure origin");

	let server = std::thread::spawn(move || {
		for connection in listener.incoming() {
			let mut socket = connection.expect("accept request");
			let mut request = [0; 4096];
			if socket.read(&mut request).expect("read request") == 0 {
				break;
			}
			socket.write_all(response).expect("send response");
		}
	});

	let mut log = tempfile::tempfile().expect("temporary log");
	let writer = log.try_clone().expect("clone log handle");
	let subscriber = tracing_subscriber::fmt()
		.with_ansi(false)
		.with_max_level(tracing::Level::WARN)
		.with_writer(move || writer.try_clone().expect("write trace"))
		.finish();
	let credentials = AccessTokenCreds::new("Test", "test@example.test", "autopull-test-token", None, None);
	let branch = tracing::subscriber::with_default(subscriber, || default_branch(directory.path(), credentials));

	drop(TcpStream::connect(address).expect("stop test server"));
	server.join().expect("server finished");
	assert!(branch.expect("lookup").is_none());

	log.rewind().expect("rewind log");
	let mut output = String::new();
	log.read_to_string(&mut output).expect("read log");
	assert!(!output.contains("autopull-test-token"), "{output}");
	output
}

#[test]
fn logs_http_status_when_default_branch_lookup_is_forbidden() {
	let log = default_branch_log(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
	assert!(log.contains("default_branch{repo="), "{log}");
	assert!(!log.contains("default-branch-lookup-failed{"), "{log}");
	assert!(log.contains("default-branch-lookup-failed"), "{log}");
	assert!(log.contains("stage=\"connect\""), "{log}");
	assert!(log.contains("http_status=403"), "{log}");
}

#[test]
fn logs_http_retry_limit_when_default_branch_lookup_repeatedly_gets_unauthorized() {
	let log = default_branch_log(
		b"HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm=\"fixture\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
	);
	assert!(log.contains("default-branch-lookup-failed"), "{log}");
	assert!(log.contains("http_retry_limit_reached=true"), "{log}");
}

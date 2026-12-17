#![cfg(target_os = "macos")]

use std::collections::HashSet;

// A test binary of its own: git2's init sets SSL_CERT_FILE for the whole process.
#[test]
fn keychain_roots_are_the_ones_rustls_native_certs_finds_whatever_ssl_cert_file_says() {
	std::env::remove_var("SSL_CERT_FILE");
	std::env::remove_var("SSL_CERT_DIR");
	let expected: HashSet<Vec<u8>> = rustls_native_certs::load_native_certs().certs.iter().map(|cert| cert.to_vec()).collect();
	assert!(!expected.is_empty());

	std::env::set_var("SSL_CERT_FILE", "/nonexistent/cert.pem");
	let roots: HashSet<Vec<u8>> = gramaxgit::tls::keychain_roots().into_iter().collect();

	assert_eq!(roots, expected);
}

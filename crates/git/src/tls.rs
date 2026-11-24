use std::ffi::c_int;
use std::ffi::c_long;

/// libgit2's `GIT_OPT_ADD_SSL_X509_CERT`; git2 has no wrapper for it.
const GIT_OPT_ADD_SSL_X509_CERT: c_int = 45;

/// Adds DER-encoded root certificates to the OpenSSL store libgit2 verifies HTTPS servers against,
/// on top of the default CA paths. Returns how many were added.
pub fn add_tls_roots<'a>(roots: impl IntoIterator<Item = &'a [u8]>) -> usize {
	// Runs git2's init first: it points OpenSSL at the default CA paths, read when the store is created.
	let _ = unsafe { git2::opts::get_mwindow_size() };

	let mut added = 0;
	for der in roots {
		let mut input = der.as_ptr();
		let cert = unsafe { openssl_sys::d2i_X509(std::ptr::null_mut(), &mut input, der.len() as c_long) };
		if cert.is_null() {
			continue;
		}
		// The store takes its own reference to the certificate.
		if unsafe { git2::raw::git_libgit2_opts(GIT_OPT_ADD_SSL_X509_CERT, cert) } == 0 {
			added += 1;
		}
		unsafe { openssl_sys::X509_free(cert) };
	}
	added
}

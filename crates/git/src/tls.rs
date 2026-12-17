use std::ffi::c_int;
use std::ffi::c_long;
use std::sync::Mutex;

/// libgit2's `GIT_OPT_ADD_SSL_X509_CERT`; git2 has no wrapper for it.
const GIT_OPT_ADD_SSL_X509_CERT: c_int = 45;

type ReadRoots = fn() -> Vec<Vec<u8>>;

static PENDING_ROOTS: Mutex<Option<ReadRoots>> = Mutex::new(None);

/// Reading the Keychain takes long enough to delay the app's window, and a session may never connect.
pub fn add_tls_roots_on_first_connection(read: ReadRoots) {
	*PENDING_ROOTS.lock().unwrap() = Some(read);
}

/// Called before anything connects. Holds the lock while reading, so a concurrent connection waits for the roots.
pub fn ensure_tls_roots() {
	let mut pending = PENDING_ROOTS.lock().unwrap();
	if let Some(read) = pending.take() {
		add_tls_roots(read().iter().map(Vec::as_slice));
	}
}

/// The roots the Keychain trusts for TLS. Not `rustls_native_certs::load_native_certs`: by the first connection
/// git2 has set SSL_CERT_FILE, and that function then reads the file instead of the Keychain.
#[cfg(target_os = "macos")]
pub fn keychain_roots() -> Vec<Vec<u8>> {
	use security_framework::trust_settings::Domain;
	use security_framework::trust_settings::TrustSettings;
	use security_framework::trust_settings::TrustSettingsForCertificate;
	use std::collections::HashMap;

	// A user's setting overrides an admin's, an admin's overrides the system's: the first one seen stays.
	let mut trust_by_cert = HashMap::new();
	for domain in [Domain::User, Domain::Admin, Domain::System] {
		let settings = TrustSettings::new(domain);
		let Ok(certs) = settings.iter() else { continue };
		for cert in certs {
			let Ok(trust) = settings.tls_trust_settings_for_certificate(&cert) else {
				continue;
			};
			// No settings of its own means the certificate is trusted as a root.
			let trust = trust.unwrap_or(TrustSettingsForCertificate::TrustRoot);
			trust_by_cert.entry(cert.to_der()).or_insert(trust);
		}
	}

	let is_root =
		|trust: &TrustSettingsForCertificate| matches!(trust, TrustSettingsForCertificate::TrustRoot | TrustSettingsForCertificate::TrustAsRoot);
	trust_by_cert
		.into_iter()
		.filter(|(_, trust)| is_root(trust))
		.map(|(cert, _)| cert)
		.collect()
}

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

#[cfg(test)]
mod test {
	use super::*;
	use std::sync::atomic::AtomicUsize;
	use std::sync::atomic::Ordering;

	#[test]
	fn roots_are_read_once_and_only_when_a_connection_needs_them() {
		static READS: AtomicUsize = AtomicUsize::new(0);
		fn read() -> Vec<Vec<u8>> {
			READS.fetch_add(1, Ordering::SeqCst);
			vec![]
		}

		add_tls_roots_on_first_connection(read);
		assert_eq!(READS.load(Ordering::SeqCst), 0, "registering reads nothing");

		ensure_tls_roots();
		ensure_tls_roots();
		assert_eq!(READS.load(Ordering::SeqCst), 1, "two connections read once");
	}
}

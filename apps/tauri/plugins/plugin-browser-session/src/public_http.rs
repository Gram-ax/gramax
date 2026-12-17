use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::CryptoProvider;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{CertificateError, DigitallySignedStruct, Error as TlsError, SignatureScheme};
use rustls_platform_verifier::Verifier;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::Response;
use url::Url;

type Fingerprint = [u8; 32];

fn cert_fingerprint(cert: &CertificateDer<'_>) -> Fingerprint {
	Sha256::digest(cert.as_ref()).into()
}

fn parse_fingerprint(input: &str) -> Option<Fingerprint> {
	let mut out = [0u8; 32];
	hex::decode_to_slice(input, &mut out).ok()?;
	Some(out)
}

fn is_overridable_cert_error(error: &CertificateError) -> bool {
	matches!(
		error,
		CertificateError::UnknownIssuer
			| CertificateError::Expired
			| CertificateError::ExpiredContext { .. }
			| CertificateError::NotValidYet
			| CertificateError::NotValidYetContext { .. }
			| CertificateError::NotValidForName
			| CertificateError::NotValidForNameContext { .. }
			| CertificateError::Other(_)
	)
}

#[derive(Debug)]
struct CertRejection {
	server_name: ServerName<'static>,
	fingerprint: Option<String>,
	reason: String,
}

impl std::fmt::Display for CertRejection {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		f.write_str(&self.reason)
	}
}

impl std::error::Error for CertRejection {}

fn extract_cert_rejection<'a>(error: &'a (dyn std::error::Error + 'static)) -> Option<&'a CertRejection> {
	let mut current: Option<&'a (dyn std::error::Error + 'static)> = Some(error);
	while let Some(err) = current {
		if let Some(rejection) = err.downcast_ref::<CertRejection>() {
			return Some(rejection);
		}
		if let Some(TlsError::InvalidCertificate(CertificateError::Other(other))) = err.downcast_ref::<TlsError>() {
			if let Some(rejection) = other.0.downcast_ref::<CertRejection>() {
				return Some(rejection);
			}
		}
		if let Some(inner) = err.downcast_ref::<std::io::Error>().and_then(std::io::Error::get_ref) {
			if let Some(rejection) = extract_cert_rejection(inner) {
				return Some(rejection);
			}
		}
		current = err.source();
	}
	None
}

#[derive(Debug)]
struct ExceptionScope {
	expected_name: ServerName<'static>,
	allowed: HashSet<Fingerprint>,
	used: Arc<Mutex<Option<Fingerprint>>>,
}

#[derive(Debug)]
struct PublicVerifier {
	strict: Arc<dyn ServerCertVerifier>,
	exception: Option<ExceptionScope>,
}

impl ServerCertVerifier for PublicVerifier {
	fn verify_server_cert(
		&self,
		cert: &CertificateDer<'_>,
		chain: &[CertificateDer<'_>],
		name: &ServerName<'_>,
		ocsp: &[u8],
		now: UnixTime,
	) -> Result<ServerCertVerified, TlsError> {
		let error = match self.strict.verify_server_cert(cert, chain, name, ocsp, now) {
			Err(TlsError::InvalidCertificate(error)) => error,
			result => return result,
		};
		let overridable = is_overridable_cert_error(&error);
		let digest = overridable.then(|| cert_fingerprint(cert));
		if let (Some(scope), Some(digest)) = (&self.exception, digest) {
			if name == &scope.expected_name && scope.allowed.contains(&digest) {
				*scope.used.lock().unwrap() = Some(digest);
				return Ok(ServerCertVerified::assertion());
			}
		}
		let rejection = CertRejection {
			server_name: name.to_owned(),
			fingerprint: digest.map(hex::encode),
			reason: error.to_string(),
		};
		Err(TlsError::InvalidCertificate(CertificateError::Other(rustls::OtherError(Arc::new(
			rejection,
		)))))
	}

	fn verify_tls12_signature(
		&self,
		message: &[u8],
		cert: &CertificateDer<'_>,
		signature: &DigitallySignedStruct,
	) -> Result<HandshakeSignatureValid, TlsError> {
		self.strict.verify_tls12_signature(message, cert, signature)
	}

	fn verify_tls13_signature(
		&self,
		message: &[u8],
		cert: &CertificateDer<'_>,
		signature: &DigitallySignedStruct,
	) -> Result<HandshakeSignatureValid, TlsError> {
		self.strict.verify_tls13_signature(message, cert, signature)
	}

	fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
		self.strict.supported_verify_schemes()
	}
}

struct SharedHttp {
	provider: Arc<CryptoProvider>,
	verifier: Arc<dyn ServerCertVerifier>,
	strict_client: reqwest::Client,
}

#[derive(Clone, Default)]
pub(crate) struct PublicHttpState {
	shared: Arc<Mutex<Option<Arc<SharedHttp>>>>,
	exceptions: Arc<Mutex<HashSet<(String, Fingerprint)>>>,
}

impl PublicHttpState {
	fn shared(&self) -> Result<Arc<SharedHttp>, PublicHttpError> {
		let mut guard = self.shared.lock().unwrap();
		if let Some(shared) = guard.as_ref() {
			return Ok(Arc::clone(shared));
		}
		let provider = Arc::new(rustls::crypto::ring::default_provider());
		let verifier: Arc<dyn ServerCertVerifier> = Arc::new(Verifier::new(Arc::clone(&provider)).map_err(PublicHttpError::request)?);
		let strict_client = build_client(
			Arc::clone(&provider),
			Arc::new(PublicVerifier {
				strict: Arc::clone(&verifier),
				exception: None,
			}),
		)?;
		let shared = Arc::new(SharedHttp {
			provider,
			verifier,
			strict_client,
		});
		*guard = Some(Arc::clone(&shared));
		Ok(shared)
	}
}

fn build_client(provider: Arc<CryptoProvider>, verifier: Arc<dyn ServerCertVerifier>) -> Result<reqwest::Client, PublicHttpError> {
	let tls = rustls::ClientConfig::builder_with_provider(provider)
		.with_safe_default_protocol_versions()
		.map_err(PublicHttpError::request)?
		.dangerous()
		.with_custom_certificate_verifier(verifier)
		.with_no_client_auth();
	reqwest::Client::builder()
		.tls_backend_preconfigured(tls)
		.redirect(reqwest::redirect::Policy::none())
		.connect_timeout(Duration::from_secs(10))
		.timeout(Duration::from_secs(120))
		.build()
		.map_err(PublicHttpError::request)
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum PublicHttpError {
	Certificate { fingerprint: Option<String>, reason: String },
	Request { message: String },
}

impl PublicHttpError {
	fn request(error: impl std::fmt::Display) -> Self {
		Self::Request { message: error.to_string() }
	}
}

#[tracing::instrument(name = "agent-public-http", skip_all)]
pub(crate) async fn public_get(
	state: &PublicHttpState,
	url: String,
	approved_fingerprints: Vec<String>,
	probe: bool,
	allow_exceptions: bool,
) -> Result<Response, PublicHttpError> {
	let url = Url::parse(&url).map_err(PublicHttpError::request)?;
	if !matches!(url.scheme(), "https" | "http") || !url.username().is_empty() || url.password().is_some() {
		return Err(PublicHttpError::request("Expected a public HTTP(S) URL without credentials"));
	}

	// Redirects are resolved by the caller. Requests send no cookies or credentials.
	let origin = url.origin().ascii_serialization();
	let expected_name = match url.host() {
		Some(url::Host::Domain(name)) => ServerName::try_from(name.to_owned()).map_err(PublicHttpError::request)?,
		Some(url::Host::Ipv4(ip)) => ServerName::from(std::net::IpAddr::from(ip)),
		Some(url::Host::Ipv6(ip)) => ServerName::from(std::net::IpAddr::from(ip)),
		None => return Err(PublicHttpError::request("The URL has no host")),
	};
	let eligible = allow_exceptions && url.scheme() == "https" && url.query().is_none_or(str::is_empty);
	let mut allowed = HashSet::new();
	let mut pending_approvals = Vec::new();
	if eligible {
		allowed.extend(
			state
				.exceptions
				.lock()
				.unwrap()
				.iter()
				.filter_map(|(site, fp)| (site == &origin).then_some(*fp)),
		);
		for fp in approved_fingerprints.iter().filter_map(|raw| parse_fingerprint(raw)) {
			if allowed.insert(fp) {
				pending_approvals.push(fp);
			}
		}
	}

	let shared = state.shared()?;
	let used = (!allowed.is_empty()).then(|| Arc::new(Mutex::new(None)));
	let client = if let Some(used_flag) = &used {
		let verifier = PublicVerifier {
			strict: Arc::clone(&shared.verifier),
			exception: Some(ExceptionScope {
				expected_name: expected_name.clone(),
				allowed,
				used: Arc::clone(used_flag),
			}),
		};
		build_client(Arc::clone(&shared.provider), Arc::new(verifier))?
	} else {
		shared.strict_client.clone()
	};

	let mut response = client.get(url).send().await.map_err(|error| {
		if let Some(rejection) = extract_cert_rejection(&error).filter(|r| r.server_name == expected_name) {
			return PublicHttpError::Certificate {
				fingerprint: rejection.fingerprint.clone(),
				reason: rejection.reason.clone(),
			};
		}
		PublicHttpError::request(error.without_url())
	})?;

	let used_fingerprint = used.and_then(|flag| *flag.lock().unwrap());
	if !pending_approvals.is_empty() && used_fingerprint.is_some() {
		let mut exceptions = state.exceptions.lock().unwrap();
		exceptions.extend(pending_approvals.into_iter().map(|fp| (origin.clone(), fp)));
	}

	let status = response.status();
	let header = |name| response.headers().get(name).and_then(|value| value.to_str().ok());
	let download = header("content-disposition").is_some_and(|value| value.to_ascii_lowercase().starts_with("attachment"))
		|| header("content-type").is_some_and(|value| {
			let mime = value.split(';').next().unwrap_or_default().trim().to_ascii_lowercase();
			mime.starts_with("application/") && !matches!(mime.as_str(), "application/xhtml+xml" | "application/json")
		});
	let metadata = serde_json::json!({
		"download": download,
		"status": status.as_u16(),
		"statusText": status.canonical_reason(),
		"location": header("location"),
		"contentType": header("content-type"),
		"contentDisposition": header("content-disposition"),
		"exceptionUsed": used_fingerprint.is_some(),
	});
	let mut data = serde_json::to_vec(&metadata).map_err(PublicHttpError::request)?;
	data.push(b'\n');
	if status.is_redirection() || (probe && used_fingerprint.is_none() && (!download || !status.is_success())) {
		return Ok(Response::new(data));
	}

	const LIMIT: usize = 100 * 1024 * 1024;
	while let Some(chunk) = response.chunk().await.map_err(PublicHttpError::request)? {
		if data.len() + chunk.len() > LIMIT {
			return Err(PublicHttpError::request("Response exceeds 100 MB"));
		}
		data.extend_from_slice(&chunk);
	}
	Ok(Response::new(data))
}

#[cfg(test)]
mod tests {
	use super::*;

	#[derive(Debug)]
	struct FailingVerifier(CertificateError);

	impl ServerCertVerifier for FailingVerifier {
		fn verify_server_cert(
			&self,
			_cert: &CertificateDer<'_>,
			_chain: &[CertificateDer<'_>],
			_name: &ServerName<'_>,
			_ocsp: &[u8],
			_now: UnixTime,
		) -> Result<ServerCertVerified, TlsError> {
			Err(TlsError::InvalidCertificate(self.0.clone()))
		}

		fn verify_tls12_signature(&self, _: &[u8], _: &CertificateDer<'_>, _: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, TlsError> {
			Ok(HandshakeSignatureValid::assertion())
		}

		fn verify_tls13_signature(&self, _: &[u8], _: &CertificateDer<'_>, _: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, TlsError> {
			Ok(HandshakeSignatureValid::assertion())
		}

		fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
			Vec::new()
		}
	}

	#[test]
	fn classifies_overridable_errors_and_roundtrips_fingerprints() {
		let cert = CertificateDer::from(b"leaf-cert-bytes".to_vec());
		let fp = cert_fingerprint(&cert);
		let encoded = hex::encode(fp);
		assert_eq!(parse_fingerprint(&encoded), Some(fp));
		assert_eq!(parse_fingerprint(&encoded.to_uppercase()), Some(fp));
		assert_eq!(parse_fingerprint("not-a-sha256"), None);

		let platform_other = CertificateError::Other(rustls::OtherError(Arc::from(Box::from(
			"“Russian Trusted Root CA” certificate is not trusted: -67843",
		))));
		assert!(is_overridable_cert_error(&CertificateError::UnknownIssuer));
		assert!(is_overridable_cert_error(&platform_other));
		assert!(!is_overridable_cert_error(&CertificateError::Revoked));
		assert!(!is_overridable_cert_error(&CertificateError::BadSignature));
	}

	#[test]
	fn strict_verifier_preserves_fingerprint_through_io_error_chain() {
		let cert = CertificateDer::from(b"untrusted-leaf".to_vec());
		let name = ServerName::try_from("www.sngb.ru").unwrap();
		let verifier = PublicVerifier {
			strict: Arc::new(FailingVerifier(CertificateError::UnknownIssuer)),
			exception: None,
		};

		let tls_err = verifier.verify_server_cert(&cert, &[], &name, &[], UnixTime::now()).unwrap_err();
		let wrapped = std::io::Error::other(std::io::Error::new(std::io::ErrorKind::InvalidData, tls_err));
		let rejection = extract_cert_rejection(&wrapped).expect("rejection should be extracted");

		assert_eq!(rejection.server_name, name);
		assert_eq!(rejection.fingerprint, Some(hex::encode(cert_fingerprint(&cert))));
	}

	#[test]
	fn exception_verifier_pins_origin_and_leaf_fingerprint_and_rejects_revoked() {
		let allowed_cert = CertificateDer::from(b"approved-leaf".to_vec());
		let other_cert = CertificateDer::from(b"substituted-leaf".to_vec());
		let expected_name = ServerName::try_from("www.sngb.ru").unwrap();
		let other_name = ServerName::try_from("other.example").unwrap();
		let used = Arc::new(Mutex::new(None));
		let verifier = PublicVerifier {
			strict: Arc::new(FailingVerifier(CertificateError::UnknownIssuer)),
			exception: Some(ExceptionScope {
				expected_name: expected_name.clone(),
				allowed: HashSet::from([cert_fingerprint(&allowed_cert)]),
				used: Arc::clone(&used),
			}),
		};

		assert!(verifier
			.verify_server_cert(&other_cert, &[], &expected_name, &[], UnixTime::now())
			.is_err());
		assert!(verifier
			.verify_server_cert(&allowed_cert, &[], &other_name, &[], UnixTime::now())
			.is_err());
		assert!(used.lock().unwrap().is_none());

		assert!(verifier
			.verify_server_cert(&allowed_cert, &[], &expected_name, &[], UnixTime::now())
			.is_ok());
		assert_eq!(*used.lock().unwrap(), Some(cert_fingerprint(&allowed_cert)));

		let revoked = PublicVerifier {
			strict: Arc::new(FailingVerifier(CertificateError::Revoked)),
			exception: Some(ExceptionScope {
				expected_name: expected_name.clone(),
				allowed: HashSet::from([cert_fingerprint(&allowed_cert)]),
				used: Arc::new(Mutex::new(None)),
			}),
		};
		let err = revoked
			.verify_server_cert(&allowed_cert, &[], &expected_name, &[], UnixTime::now())
			.unwrap_err();
		assert_eq!(extract_cert_rejection(&err).expect("rejection").fingerprint, None);
	}
}

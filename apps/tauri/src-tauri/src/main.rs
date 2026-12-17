#![cfg(not(target_family = "wasm"))]
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
	#[cfg(target_os = "linux")]
	force_x11_in_appimage();

	#[cfg(target_os = "macos")]
	add_keychain_roots_to_git();

	gramax::run()
}

// libgit2 uses vendored OpenSSL, which trusts only the stale /etc/ssl/cert.pem: newer public roots and CAs trusted
// only in the Keychain fail.
#[cfg(target_os = "macos")]
fn add_keychain_roots_to_git() {
	gramaxgit::tls::add_tls_roots_on_first_connection(gramaxgit::tls::keychain_roots);
}

// tauri-bundler 2.10 stopped exporting GDK_BACKEND=x11 in the AppImage GTK hook; as a native Wayland client the
// window loses focus on a GNOME layout switch. Must run before GTK starts and before any thread exists.
#[cfg(target_os = "linux")]
fn force_x11_in_appimage() {
	if std::env::var_os("APPIMAGE").is_some() && std::env::var_os("GDK_BACKEND").is_none() {
		std::env::set_var("GDK_BACKEND", "x11");
	}
}

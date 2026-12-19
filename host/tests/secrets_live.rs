//! Opt-in: the real system keychain. On Linux this needs a running Secret Service, e.g.
//!   dbus-run-session -- sh -c 'echo test | gnome-keyring-daemon --unlock --components=secrets >/dev/null;
//!     cargo test --test secrets_live -- --ignored --nocapture'
use submotif_host::secrets::Keychain;

#[test]
#[ignore]
fn system_keychain_round_trip() {
    let k = Keychain::system().unwrap_or_else(|e| panic!("{}", e.message));
    k.set("openverse_client_id", "round-trip-test-value").unwrap();
    assert_eq!(k.get("openverse_client_id").unwrap().as_deref(), Some("round-trip-test-value"));
    // a second handle (as after an app restart) sees the same entry
    assert!(Keychain::system().unwrap().is_set("openverse_client_id").unwrap());
    k.delete("openverse_client_id").unwrap();
    assert_eq!(k.get("openverse_client_id").unwrap(), None);
    eprintln!("system keychain: set, read, re-open, delete OK");
}

#[test]
#[ignore]
fn no_keychain_is_reported_not_panicked() {
    // run without a session bus: DBUS_SESSION_BUS_ADDRESS= cargo test --test secrets_live -- --ignored no_keychain
    if std::env::var("DBUS_SESSION_BUS_ADDRESS").map(|v| v.is_empty()).unwrap_or(true) {
        let e = Keychain::system().err().expect("no store without a session bus");
        eprintln!("reported: {}", e.message);
    }
}

use std::{
    fs,
    net::{TcpListener, TcpStream},
    process::Command,
    thread,
    time::{Duration, Instant},
};

// A browser can keep the local bridge alive for the entire time its tab is open.
#[test]
fn uninstall_drains_an_open_settings_connection() {
    let root = std::env::temp_dir().join(format!("16c-bridge-test-{}", uuid::Uuid::new_v4()));
    let socket = (49152..=65535)
        .find_map(|p| TcpListener::bind(("127.0.0.1", p)).ok())
        .unwrap();
    let port = socket.local_addr().unwrap().port();
    drop(socket);
    let mut command = Command::new(env!("CARGO_BIN_EXE_competitive16-web-helper"));
    command
        .env("LOCALAPPDATA", &root)
        .env("XDG_CONFIG_HOME", &root)
        .args([
            "--local-settings",
            &port.to_string(),
            &"a".repeat(64),
            "https://16competitive.papamo.dev",
        ]);
    let mut bridge = command.spawn().unwrap();
    let path = root.join("16competitive/helper-uninstall.lock");
    let deadline = Instant::now() + Duration::from_secs(8);
    while !path.is_file() {
        assert!(bridge.try_wait().unwrap().is_none() && Instant::now() < deadline);
        thread::sleep(Duration::from_millis(25));
    }
    let browser = TcpStream::connect(("127.0.0.1", port)).unwrap();
    thread::sleep(Duration::from_millis(300));
    let remover = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(path)
        .unwrap();
    fs2::FileExt::try_lock_exclusive(&remover).unwrap();
    thread::sleep(Duration::from_millis(300));
    assert!(
        bridge.try_wait().unwrap().is_none(),
        "uninstall interrupted a settings request"
    );
    drop(browser);
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        if let Some(status) = bridge.try_wait().unwrap() {
            assert!(status.success());
            break;
        }
        assert!(
            Instant::now() < deadline,
            "idle browser bridge blocked uninstall"
        );
        thread::sleep(Duration::from_millis(25));
    }
    drop(remover);
    fs::remove_dir_all(root).unwrap();
}

use std::path::PathBuf;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use discord_rich_presence::activity::{Activity, Assets, Button, Timestamps};
use discord_rich_presence::{DiscordIpc, DiscordIpcClient};

use solace_common::constants::DISCORD_CLIENT_ID;

const RECONNECT_BACKOFF: Duration = Duration::from_secs(60);

const IDLE_POLL: Duration = Duration::from_secs(3600);

const LARGE_IMAGE: &str = "solace";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpcStrings {
    pub idle_details: String,
    pub playing_details: String,
    pub idle_state: String,
    pub website_button: String,
}

/// Shown until the app pushes its locale
impl Default for RpcStrings {
    fn default() -> Self {
        Self {
            idle_details: "Idle".into(),
            playing_details: "Playing Minecraft".into(),
            idle_state: "In the launcher".into(),
            website_button: "Website".into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Presence {
    #[default]
    Idle,
    Playing {
        cluster: String,
        mc_version: String,
        /// The instance's game folder. The Solace in-game mod writes
        /// `solace-status.json` here so Discord can show singleplayer or
        /// multiplayer. `None` (or no mod) keeps the plain "Playing" text.
        game_dir: Option<PathBuf>,
    },
}

/// What the in-game mod reports it is doing.
#[derive(Debug, Clone, PartialEq, Eq)]
enum GameMode {
    Menu,
    Singleplayer,
    Multiplayer(String),
}

const STATUS_FILE: &str = "solace-status.json";
const STATUS_POLL: Duration = Duration::from_secs(5);

fn read_game_mode(game_dir: &std::path::Path) -> Option<GameMode> {
    let raw = std::fs::read_to_string(game_dir.join(STATUS_FILE)).ok()?;
    let value: serde_json::Value = serde_json::from_str(&raw).ok()?;
    match value.get("mode")?.as_str()? {
        "menu" => Some(GameMode::Menu),
        "singleplayer" => Some(GameMode::Singleplayer),
        "multiplayer" => Some(GameMode::Multiplayer(
            value
                .get("server")
                .and_then(|s| s.as_str())
                .unwrap_or_default()
                .to_owned(),
        )),
        _ => None,
    }
}

enum Command {
    SetPresence(Presence),
    SetStrings(RpcStrings),
    SetEnabled(bool),
    Shutdown,
}

#[derive(Clone)]
pub struct DiscordRpc {
    tx: Sender<Command>,
}

impl DiscordRpc {
    pub fn spawn(enabled: bool) -> Self {
        let (tx, rx) = mpsc::channel();

        std::thread::Builder::new()
            .name("discord-rpc".to_owned())
            .spawn(move || Worker::new(enabled).run(&rx))
            .expect("failed to spawn the Discord RPC thread");

        Self { tx }
    }

    pub fn set_presence(&self, presence: Presence) {
        self.send(Command::SetPresence(presence));
    }

    pub fn set_strings(&self, strings: RpcStrings) {
        self.send(Command::SetStrings(strings));
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.send(Command::SetEnabled(enabled));
    }

    pub fn shutdown(&self) {
        self.send(Command::Shutdown);
    }

    fn send(&self, command: Command) {
        if self.tx.send(command).is_err() {
            tracing::debug!("Discord RPC worker is gone; dropping command");
        }
    }
}

struct Worker {
    client: DiscordIpcClient,
    enabled: bool,
    connected: bool,
    ever_connected: bool,
    presence: Presence,
    strings: RpcStrings,
    presence_since: i64,
    next_attempt: Instant,
    game_mode: Option<GameMode>,
}

impl Worker {
    fn new(enabled: bool) -> Self {
        Self {
            client: DiscordIpcClient::new(DISCORD_CLIENT_ID),
            enabled,
            connected: false,
            ever_connected: false,
            presence: Presence::Idle,
            strings: RpcStrings::default(),
            presence_since: chrono::Utc::now().timestamp(),
            next_attempt: Instant::now(),
            game_mode: None,
        }
    }

    fn run(mut self, rx: &mpsc::Receiver<Command>) {
        self.publish();

        loop {
            match rx.recv_timeout(self.poll_interval()) {
                Ok(Command::SetPresence(presence)) => self.set_presence(presence),
                Ok(Command::SetStrings(strings)) => self.set_strings(strings),
                Ok(Command::SetEnabled(enabled)) => self.set_enabled(enabled),
                Ok(Command::Shutdown) | Err(RecvTimeoutError::Disconnected) => break,
                Err(RecvTimeoutError::Timeout) => {
                    self.refresh_game_mode();
                    self.publish();
                }
            }
        }

        self.disconnect();
    }

    fn poll_interval(&self) -> Duration {
        if self.enabled && matches!(&self.presence, Presence::Playing { game_dir: Some(_), .. }) {
            return STATUS_POLL;
        }
        if !self.enabled || self.connected {
            return IDLE_POLL;
        }

        self.next_attempt
            .saturating_duration_since(Instant::now())
            .max(Duration::from_millis(100))
    }

    /// Re-reads the mod's status file. Returns whether the mode changed.
    fn refresh_game_mode(&mut self) -> bool {
        let mode = match &self.presence {
            Presence::Playing {
                game_dir: Some(dir),
                ..
            } => read_game_mode(dir),
            _ => None,
        };
        if mode == self.game_mode {
            return false;
        }
        self.game_mode = mode;
        true
    }

    fn set_presence(&mut self, presence: Presence) {
        if self.presence == presence {
            return;
        }

        self.presence = presence;
        self.game_mode = None;
        self.refresh_game_mode();
        self.presence_since = chrono::Utc::now().timestamp();
        self.publish();
    }

    fn set_strings(&mut self, strings: RpcStrings) {
        if self.strings == strings {
            return;
        }

        self.strings = strings;
        self.publish();
    }

    fn set_enabled(&mut self, enabled: bool) {
        if self.enabled == enabled {
            return;
        }

        self.enabled = enabled;

        if enabled {
            self.next_attempt = Instant::now();
            self.publish();
        } else {
            self.disconnect();
        }
    }

    fn publish(&mut self) {
        if !self.enabled || !self.ensure_connected() {
            return;
        }

        let (details, state): (String, String) = match (&self.presence, &self.game_mode) {
            (Presence::Idle, _) => (
                self.strings.idle_details.clone(),
                self.strings.idle_state.clone(),
            ),
            (
                Presence::Playing {
                    cluster,
                    mc_version,
                    ..
                },
                mode,
            ) => {
                let version = format!("{cluster} ({mc_version})");
                match mode {
                    Some(GameMode::Singleplayer) => ("Playing Singleplayer".into(), version),
                    Some(GameMode::Multiplayer(server)) if !server.is_empty() => {
                        ("Playing Multiplayer".into(), format!("on {server}"))
                    }
                    Some(GameMode::Multiplayer(_)) => ("Playing Multiplayer".into(), version),
                    Some(GameMode::Menu) => ("In the main menu".into(), version),
                    None => (self.strings.playing_details.clone(), version),
                }
            }
        };

        let activity = Activity::new()
            .details(&details)
            .state(&state)
            .timestamps(Timestamps::new().start(self.presence_since))
            .assets(
                Assets::new()
                    .large_image(LARGE_IMAGE)
                    .large_text("Solace Client"),
            )
            .buttons(vec![Button::new(
                self.strings.website_button.as_str(),
                "https://github.com/ominusfgas7-bit/SolaceClient",
            )]);

        if let Err(err) = self.client.set_activity(activity) {
            tracing::warn!("Discord RPC set_activity failed: {err}");
            self.drop_connection();
        }
    }

    fn ensure_connected(&mut self) -> bool {
        if self.connected {
            return true;
        }

        if Instant::now() < self.next_attempt {
            return false;
        }
        self.next_attempt = Instant::now() + RECONNECT_BACKOFF;

        let result = if self.ever_connected {
            self.client.reconnect()
        } else {
            self.client.connect()
        };

        match result {
            Ok(()) => {
                tracing::info!("Discord RPC connected");
                self.connected = true;
                self.ever_connected = true;
                true
            }
            Err(err) => {
                tracing::debug!("Discord RPC connect failed (is Discord running?): {err}");
                false
            }
        }
    }

    fn drop_connection(&mut self) {
        self.connected = false;
        self.next_attempt = Instant::now() + RECONNECT_BACKOFF;
    }

    fn disconnect(&mut self) {
        if !self.connected {
            return;
        }

        let _ = self.client.clear_activity();
        let _ = self.client.close();
        self.connected = false;
    }
}

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod words;

use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::TcpStream;
use std::path::PathBuf;
#[cfg(target_os = "macos")]
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Mutex, Once};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::menu::{CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, Submenu, SubmenuBuilder};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, ShortcutState};
use xcap::image::{imageops, RgbaImage};

const HOTKEY: &str = "ctrl+alt+c";
const VOICE_HOTKEY: &str = "ctrl+alt+v";
const ASK_HOTKEY: &str = "ctrl+alt+a";
#[cfg(target_os = "macos")]
const HANDS_HOTKEY: &str = "ctrl+alt+h";
#[cfg(target_os = "macos")]
const UPDATE: &str = "Update Chalktalk";
/// The voices in the menu: how config.json calls each, its name, and what the menu says. voice.ts knows the first two.
/// The first speaks until another is picked. Phonon's name for it is Hadley.
const VOICES: [(&str, &str, &str); 3] = [("hadley", "Navi", "Navi"), ("easton", "Easton", "Easton"), ("elevenlabs", "ElevenLabs", "ElevenLabs (lessons only)")];

/// There is an update, and our icon says so.
static NEWER: AtomicBool = AtomicBool::new(false);

struct Tray {
    icon: TrayIcon,
    voice: Submenu<tauri::Wry>,
    voices: Vec<CheckMenuItem<tauri::Wry>>,
    #[cfg(target_os = "macos")]
    menu: Menu<tauri::Wry>,
    #[cfg(target_os = "macos")]
    update: MenuItem<tauri::Wry>,
    #[cfg(target_os = "macos")]
    hands: Option<CheckMenuItem<tauri::Wry>>,
    #[cfg(target_os = "macos")]
    mine: MenuItem<tauri::Wry>,
}

fn config_path() -> PathBuf {
    screens_dir().parent().map(|p| p.join("config.json")).unwrap_or_else(|| PathBuf::from("config.json"))
}

fn read_config() -> Value {
    std::fs::read_to_string(config_path()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_else(|| json!({}))
}

fn current_voice() -> usize {
    let config = read_config();
    let picked = config["voice"].as_str().unwrap_or_default();
    VOICES.iter().position(|(id, _, _)| id.eq_ignore_ascii_case(picked)).unwrap_or(0)
}

fn voice_label(voice: usize) -> String {
    let key = if cfg!(target_os = "macos") { "⌃⌥V" } else { "Ctrl+Alt+V" };
    format!("Voice: {}  ({key} switches)", VOICES[voice].1)
}

fn pick_voice(app: &AppHandle, voice: usize) {
    let mut config = read_config();
    if !config.is_object() {
        config = json!({});
    }
    let (id, name, label) = VOICES[voice];
    config["voice"] = json!(id);
    let path = config_path();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(&path, serde_json::to_string_pretty(&config).unwrap_or_default());
    if let Some(tray) = app.try_state::<Tray>() {
        let _ = tray.voice.set_text(voice_label(voice));
        for (i, item) in tray.voices.iter().enumerate() {
            let _ = item.set_checked(i == voice);
        }
        if !NEWER.load(Ordering::SeqCst) {
            let _ = tray.icon.set_tooltip(Some(format!("Chalktalk · voice: {name}")));
        }
        #[cfg(target_os = "macos")]
        say_by_icon(app, format!("Voice: {name}"));
    }
    if app.state::<Overlay>().showing.load(Ordering::SeqCst) {
        if let Some(window) = overlay(app) {
            let _ = window.eval(&format!(
                "(() => {{ document.getElementById('chalktalk-voice')?.remove(); const d = document.createElement('div'); d.id = 'chalktalk-voice'; d.textContent = 'Voice from now on: {label}'; d.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);padding:10px 18px;border-radius:999px;background:#2c2c2a;color:#fff;font:14px system-ui,sans-serif;z-index:2147483647;box-shadow:0 8px 24px #0004;pointer-events:none'; document.body.append(d); setTimeout(() => d.remove(), 2200); }})()"
            ));
        }
    }
}

/// A few words next to our icon, for as long as it takes to read them.
#[cfg(target_os = "macos")]
fn say_by_icon(app: &AppHandle, words: String) {
    static SHOWN: AtomicU32 = AtomicU32::new(0);
    let _ = app.state::<Tray>().icon.set_title(Some(words));
    let shown = SHOWN.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(2500));
        // Anything said since then stays for just as long.
        if SHOWN.load(Ordering::SeqCst) == shown {
            let updating = UPDATING.load(Ordering::SeqCst).then_some("Updating…");
            let _ = app.state::<Tray>().icon.set_title(updating);
        }
    });
}

fn next_voice(app: &AppHandle) {
    pick_voice(app, (current_voice() + 1) % VOICES.len());
}

const KEPT_FILES: usize = 40;

struct Capture {
    image: Option<RgbaImage>,
    logical_width: f64,
    logical_height: f64,
    monitor_origin: PhysicalPosition<i32>,
    scale: f64,
    app: String,
    window: String,
}

#[derive(Default)]
struct Overlay {
    showing: AtomicBool,
    acting: AtomicBool,
    // An answer is up and nothing is running, so the hotkey asks again instead of closing.
    resting: AtomicBool,
    // The app that was in front when the hotkey was pressed.
    front: AtomicU32,
    capture: Mutex<Option<Capture>>,
    looked: Mutex<Option<Looked>>,
    // When we last clicked or typed for them.
    acted: Mutex<Option<Instant>>,
}

// The last picture the quick model was shown, and the words being read off it meanwhile.
struct Looked {
    picture: RgbaImage,
    reading: Option<JoinHandle<Vec<words::Line>>>,
    lines: Vec<words::Line>,
    // How far the picture was shrunk for the model, and how many of its pixels make a point.
    fit: f64,
    scale: f64,
    offset: (f64, f64),
}

#[derive(Deserialize)]
struct Area {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Deserialize)]
struct Act {
    x: Option<f64>,
    y: Option<f64>,
    text: Option<String>,
    key: Option<String>,
    // Two opens a file, three selects what a field holds.
    clicks: Option<u32>,
    // Lines to scroll, down when positive.
    scroll: Option<i32>,
    // Where the app is that it opens.
    #[cfg(target_os = "macos")]
    open: Option<String>,
}

fn key_for(name: &str) -> Option<Key> {
    Some(match name {
        "Enter" | "Return" => Key::Return,
        "Tab" => Key::Tab,
        "Escape" | "Esc" => Key::Escape,
        "Space" | " " => Key::Space,
        "Backspace" => Key::Backspace,
        _ => {
            let mut chars = name.chars();
            let (Some(c), None) = (chars.next(), chars.next()) else { return None };
            Key::Unicode(c)
        }
    })
}

// Click, type, scroll or press a key for the user, at a point given in overlay points. The overlay
// lets clicks through first, so the app under it gets them. On a Mac this needs Accessibility access;
// the first call asks for it and answers false until it is given. Typing into a password box is refused.
#[tauri::command(async)]
fn act(app: AppHandle, act: Act) -> Result<bool, String> {
    let Some(window) = overlay(&app) else { return Ok(false) };
    let state = app.state::<Overlay>();
    // As if they clicked it in the Dock: one that's open already comes to the front. It takes no permission.
    #[cfg(target_os = "macos")]
    if let Some(path) = act.open {
        return Ok(Command::new("/usr/bin/open").arg("-a").arg(path).status().is_ok_and(|status| status.success()));
    }
    let Ok(mut enigo) = Enigo::new(&Settings::default()) else { return Ok(false) };
    state.acting.store(true, Ordering::SeqCst);
    let _ = window.set_ignore_cursor_events(true);
    std::thread::sleep(Duration::from_millis(40));
    let types = act.text.is_some() || act.key.is_some();
    let mut ok = true;
    if let (Some(x), Some(y)) = (act.x, act.y) {
        let origin = window.outer_position().unwrap_or(PhysicalPosition::new(0, 0));
        let scale = window.scale_factor().unwrap_or(1.0);
        // macOS posts events in points; Windows and X11 in pixels.
        let (gx, gy) = if cfg!(target_os = "macos") {
            (origin.x as f64 / scale + x, origin.y as f64 / scale + y)
        } else {
            (origin.x as f64 + x * scale, origin.y as f64 + y * scale)
        };
        // The panel made Chalktalk the active app, and macOS spends a click on a background
        // window bringing it forward rather than passing it in, so bring it forward first.
        #[cfg(target_os = "macos")]
        activate_app_at(gx, gy);
        ok &= enigo.move_mouse(gx.round() as i32, gy.round() as i32, Coordinate::Abs).is_ok();
        std::thread::sleep(Duration::from_millis(40));
        if let Some(lines) = act.scroll {
            ok &= enigo.scroll(lines, Axis::Vertical).is_ok();
        } else {
            for _ in 0..act.clicks.unwrap_or(1) {
                ok &= enigo.button(Button::Left, Direction::Click).is_ok();
            }
        }
        // The field needs a moment to take the keyboard. A plain click has nothing to wait for.
        if types {
            std::thread::sleep(Duration::from_millis(120));
        }
    }
    let secret = act.text.is_some() && password_box();
    if !secret {
        if let Some(text) = act.text.as_deref() {
            ok &= enigo.text(text).is_ok();
        }
        if let Some(key) = act.key.as_deref().and_then(key_for) {
            ok &= enigo.key(key, Direction::Click).is_ok();
        }
    }
    std::thread::sleep(Duration::from_millis(40));
    state.acting.store(false, Ordering::SeqCst);
    *state.acted.lock().unwrap() = Some(Instant::now());
    if secret { Err("password".into()) } else { Ok(ok) }
}

/// Whether they pressed a key since our last move. Ours count as keys too, but they come before its end.
#[cfg(target_os = "macos")]
#[tauri::command]
fn typed(state: tauri::State<Overlay>) -> bool {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(source: i32, kind: u32) -> f64;
    }
    const HARDWARE: i32 = 1;
    const KEY_DOWN: u32 = 10;
    let pressed = unsafe { CGEventSourceSecondsSinceLastEventType(HARDWARE, KEY_DOWN) };
    state.acted.lock().unwrap().is_some_and(|at| pressed < at.elapsed().as_secs_f64())
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn typed() -> bool {
    false
}

/// macOS turns on secure input while a password box has the keyboard, in any app.
#[cfg(target_os = "macos")]
fn password_box() -> bool {
    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn IsSecureEventInputEnabled() -> u8;
    }
    unsafe { IsSecureEventInputEnabled() != 0 }
}

#[cfg(not(target_os = "macos"))]
fn password_box() -> bool {
    false
}

#[cfg(target_os = "macos")]
struct OnScreen {
    id: u32,
    pid: i64,
    layer: i64,
    bounds: core_graphics::geometry::CGRect,
    app: String,
    title: String,
}

/// Every window on screen, front to back.
#[cfg(target_os = "macos")]
fn on_screen() -> Vec<OnScreen> {
    use core_foundation::base::{CFType, TCFType};
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::number::CFNumber;
    use core_foundation::string::CFString;
    use core_graphics::geometry::CGRect;
    use core_graphics::window::{copy_window_info, kCGNullWindowID, kCGWindowListOptionOnScreenOnly};

    let Some(windows) = copy_window_info(kCGWindowListOptionOnScreenOnly, kCGNullWindowID) else { return Vec::new() };
    windows
        .iter()
        .filter_map(|w| {
            let w = unsafe { CFDictionary::<CFString, CFType>::wrap_under_get_rule(*w as _) };
            let number = |key: &str| w.find(CFString::new(key)).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_i64());
            let words = |key: &str| w.find(CFString::new(key)).and_then(|v| v.downcast::<CFString>()).map(|s| s.to_string()).unwrap_or_default();
            let bounds = w.find(CFString::new("kCGWindowBounds"))?.downcast::<CFDictionary>()?;
            Some(OnScreen {
                id: number("kCGWindowNumber")? as u32,
                pid: number("kCGWindowOwnerPID")?,
                layer: number("kCGWindowLayer")?,
                bounds: CGRect::from_dict_representation(&bounds)?,
                app: words("kCGWindowOwnerName"),
                title: words("kCGWindowName"),
            })
        })
        .collect()
}

/// Activates the app that owns the topmost ordinary window at a global point (in points),
/// skipping Chalktalk's own windows, and waits briefly for it to come forward.
#[cfg(target_os = "macos")]
fn activate_app_at(x: f64, y: f64) {
    const MENU: i64 = 101;
    let me = std::process::id() as i64;
    let mut here = on_screen();
    here.retain(|w| {
        let r = w.bounds;
        w.pid != me && x >= r.origin.x && y >= r.origin.y && x < r.origin.x + r.size.width && y < r.origin.y + r.size.height
    });
    // An open menu belongs to the app in front, and closes when another one comes forward.
    if here.iter().any(|w| w.layer == MENU) {
        return;
    }
    if let Some(w) = here.iter().find(|w| w.layer == 0) {
        activate(w.pid as i32);
    }
}

/// Brings an app forward and waits briefly until it is.
#[cfg(target_os = "macos")]
fn activate(pid: i32) {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};

    let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid) else { return };
    if app.isActive() {
        return;
    }
    #[allow(deprecated)]
    app.activateWithOptions(NSApplicationActivationOptions::empty());
    for _ in 0..25 {
        std::thread::sleep(Duration::from_millis(20));
        if app.isActive() {
            break;
        }
    }
    std::thread::sleep(Duration::from_millis(80));
}

#[cfg(target_os = "macos")]
fn front_app() -> Option<u32> {
    let app = objc2_app_kit::NSWorkspace::sharedWorkspace().frontmostApplication()?;
    Some(app.processIdentifier() as u32).filter(|pid| *pid != std::process::id())
}

/// Hands the keyboard back to the app the user was in: once their question is asked, and again after
/// they press one of our buttons.
#[tauri::command(async)]
fn give_back(window: WebviewWindow, state: tauri::State<Overlay>) {
    let _pid = state.front.load(Ordering::SeqCst);
    set_level(&window, OVER_MENUS);
    #[cfg(target_os = "macos")]
    if _pid != 0 {
        activate(_pid as i32);
    }
}

// An answer can point at the Dock, the menu bar or an open menu, so it is drawn over them. The question
// box stays under them, unless hands-free is on: its sign is in the menu bar.
const OVER_WINDOWS: isize = 3;
const OVER_MENU_BAR: isize = 25;
const OVER_MENUS: isize = 102;

fn set_level(window: &WebviewWindow, _level: isize) {
    #[cfg(target_os = "macos")]
    {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || {
            if let Ok(ns) = w.ns_window() {
                let _: () = unsafe { objc2::msg_send![ns as *mut objc2::runtime::AnyObject, setLevel: _level] };
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = window;
}

#[tauri::command]
fn rest(state: tauri::State<Overlay>, resting: bool) {
    state.resting.store(resting, Ordering::SeqCst);
}

fn screens_dir() -> PathBuf {
    let home = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")).unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join(".chalktalk").join("screens")
}

fn overlay(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("overlay")
}

fn monitor_under(window: &WebviewWindow, cursor: PhysicalPosition<f64>) -> Option<Monitor> {
    let monitors = window.available_monitors().ok()?;
    monitors
        .iter()
        .find(|m| {
            let p = m.position();
            let s = m.size();
            cursor.x >= p.x as f64 && cursor.y >= p.y as f64 && cursor.x < (p.x + s.width as i32) as f64 && cursor.y < (p.y + s.height as i32) as f64
        })
        .cloned()
        .or_else(|| window.primary_monitor().ok().flatten())
}

#[cfg(not(target_os = "macos"))]
fn grab_screen(monitor: &Monitor) -> Option<RgbaImage> {
    let p = monitor.position();
    let scale = monitor.scale_factor();
    let all = xcap::Monitor::all().ok()?;
    let same = |m: &xcap::Monitor| {
        let (x, y) = (m.x().unwrap_or(i32::MIN), m.y().unwrap_or(i32::MIN));
        (x == p.x && y == p.y) || ((x as f64 * scale).round() as i32 == p.x && (y as f64 * scale).round() as i32 == p.y)
    };
    let chosen = all.iter().find(|m| same(m)).or_else(|| all.iter().find(|m| m.is_primary().unwrap_or(false)))?;
    chosen.capture_image().ok()
}

/// The screen without Chalktalk's own drawings: at full sharpness, or one pixel per point.
#[cfg(target_os = "macos")]
fn grab(monitor: &Monitor, sharp: bool) -> Option<RgbaImage> {
    use core_foundation::array::CFArray;
    use core_graphics::display::CGDisplay;
    use core_graphics::geometry::{CGPoint, CGRect, CGSize};
    use core_graphics::window::{kCGWindowImageBestResolution, kCGWindowImageNominalResolution};
    use std::ffi::c_void;

    let scale = monitor.scale_factor();
    let (p, s) = (monitor.position(), monitor.size());
    let bounds = CGRect::new(&CGPoint::new(p.x as f64 / scale, p.y as f64 / scale), &CGSize::new(s.width as f64 / scale, s.height as f64 / scale));
    let me = std::process::id() as i64;
    let ids: Vec<*const c_void> = on_screen().iter().filter(|w| w.pid != me).map(|w| w.id as usize as *const c_void).collect();
    let option = if sharp { kCGWindowImageBestResolution } else { kCGWindowImageNominalResolution };
    let shot = CGDisplay::screenshot_from_windows(bounds, CFArray::from_copyable(&ids).into_untyped(), option)?;
    let (width, height, stride) = (shot.width(), shot.height(), shot.bytes_per_row());
    let data = shot.data();
    let mut pixels = Vec::with_capacity(width * height * 4);
    for row in data.bytes().chunks_exact(stride).take(height) {
        pixels.extend_from_slice(&row[..width * 4]);
    }
    // It comes as blue, green, red.
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
        pixel[3] = 255;
    }
    RgbaImage::from_raw(width as u32, height as u32, pixels)
}

#[cfg(not(target_os = "macos"))]
fn grab(monitor: &Monitor, sharp: bool) -> Option<RgbaImage> {
    let image = grab_screen(monitor)?;
    if sharp {
        return Some(image);
    }
    let scale = monitor.scale_factor();
    Some(imageops::thumbnail(&image, (image.width() as f64 / scale) as u32, (image.height() as f64 / scale) as u32))
}

fn jpeg(picture: RgbaImage) -> Option<Vec<u8>> {
    let mut jpeg = Vec::new();
    let rgb = image::DynamicImage::ImageRgba8(picture).to_rgb8();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 80).encode_image(&rgb).ok()?;
    Some(jpeg)
}

/// Without Screen Recording access macOS hands over the wallpaper and nothing else.
#[cfg(target_os = "macos")]
fn may_look() -> bool {
    let access = core_graphics::access::ScreenCaptureAccess;
    access.preflight() || access.request()
}

#[cfg(not(target_os = "macos"))]
fn may_look() -> bool {
    true
}

/// Asks for both permissions while they are setting things up, not in the middle of a first question.
/// Screen Recording comes last, because macOS restarts the app once that is given.
#[cfg(target_os = "macos")]
fn ask_for_access(app: AppHandle) {
    let quietly = Settings { open_prompt_to_get_permissions: false, ..Settings::default() };
    if Enigo::new(&Settings::default()).is_err() {
        while Enigo::new(&quietly).is_err() {
            std::thread::sleep(Duration::from_secs(1));
        }
    }
    // The first picture brings one more question from macOS, which takes the keyboard. So one is taken now.
    if may_look() {
        if let Ok(Some(monitor)) = app.primary_monitor() {
            grab(&monitor, false);
        }
    }
}

// A blinking cursor is not news.
fn alike<'a>(a: impl Iterator<Item = &'a [u8]>, b: impl Iterator<Item = &'a [u8]>) -> bool {
    let differs = |(p, q): &(&[u8], &[u8])| p.iter().zip(q.iter()).any(|(x, y)| x.abs_diff(*y) > 24);
    a.zip(b).filter(differs).take(81).count() <= 80
}

// Neither is the menu bar's clock.
fn same_picture(a: &RgbaImage, b: &RgbaImage) -> bool {
    let skip = a.width() as usize * 4 * 30;
    a.dimensions() == b.dimensions() && alike(a.as_raw()[skip..].chunks_exact(4), b.as_raw()[skip..].chunks_exact(4))
}

/// Whether the screen is still what the model was shown a second ago: all of it, or just around a
/// place it is about to click. A page can finish loading, or a window open, while the model thinks.
#[tauri::command(async)]
fn same(app: AppHandle, state: tauri::State<Overlay>, x: Option<f64>, y: Option<f64>) -> bool {
    let now = overlay(&app).and_then(|w| w.current_monitor().ok().flatten()).and_then(|m| grab(&m, false));
    let guard = state.looked.lock().unwrap();
    let (Some(now), Some(looked)) = (now, guard.as_ref()) else { return true };
    let then = &looked.picture;
    let (Some(x), Some(y)) = (x, y) else { return same_picture(then, &now) };
    if then.dimensions() != now.dimensions() {
        return false;
    }
    let (w, h) = (then.width() as f64, then.height() as f64);
    let at = |v: f64, offset: f64, reach: f64, end: f64| {
        let middle = (v + offset) * looked.scale;
        let from = (middle - reach * looked.scale).clamp(0.0, end);
        (from as u32, ((middle + reach * looked.scale).clamp(0.0, end) - from) as u32)
    };
    let ((left, wide), (top, high)) = (at(x, looked.offset.0, 60.0, w), at(y, looked.offset.1, 20.0, h));
    let part = |p: &RgbaImage| imageops::crop_imm(p, left, top, wide, high).to_image().into_raw();
    let (a, b) = (part(then), part(&now));
    alike(a.chunks_exact(4), b.chunks_exact(4))
}

/// What the quick model sees: the screen now, one pixel per point where that fits what the model
/// reads without shrinking it. `after` waits for the last click to show and the screen to go still.
#[tauri::command(async)]
fn look(app: AppHandle, after: bool) -> Result<Value, String> {
    if !may_look() {
        return Err("permission".into());
    }
    see(&app, after).ok_or_else(|| "picture".into())
}

fn see(app: &AppHandle, after: bool) -> Option<Value> {
    use base64::Engine;

    let window = overlay(app)?;
    let monitor = window.current_monitor().ok().flatten()?;
    let state = app.state::<Overlay>();
    #[cfg(target_os = "macos")]
    if let Some(pid) = front_app() {
        state.front.store(pid, Ordering::SeqCst);
    }
    let before = state.looked.lock().unwrap().take().map(|l| l.picture);
    let mut picture = grab(&monitor, false)?;
    let mut changed = true;
    if let (true, Some(before)) = (after, before) {
        let start = Instant::now();
        loop {
            std::thread::sleep(Duration::from_millis(60));
            let next = grab(&monitor, false)?;
            let still = same_picture(&picture, &next);
            changed = !same_picture(&before, &next);
            picture = next;
            let waited = start.elapsed();
            if (still && (changed || waited > Duration::from_millis(900))) || waited > Duration::from_millis(1500) {
                break;
            }
        }
    }
    let (w, h) = picture.dimensions();
    // 2,576 pixels on the long side and 4,784 patches of 28 pixels is what Haiku 5.5 sees at full size.
    let patches = |k: f64| ((w as f64 * k / 28.0).ceil() * (h as f64 * k / 28.0).ceil()) as u32;
    let mut fit = (2576.0 / w.max(h) as f64).min(1.0);
    while patches(fit) > 4784 {
        fit *= 0.98;
    }
    let small = (fit < 1.0).then(|| imageops::thumbnail(&picture, (w as f64 * fit) as u32, (h as f64 * fit) as u32));
    let shot = jpeg(small.unwrap_or_else(|| picture.clone()))?;
    let image = base64::engine::general_purpose::STANDARD.encode(&shot);
    let origin = window.outer_position().ok()?;
    let per_point = monitor.scale_factor();
    let scale = w as f64 / (monitor.size().width as f64 / per_point);
    let offset = ((origin.x - monitor.position().x) as f64 / per_point, (origin.y - monitor.position().y) as f64 / per_point);
    *state.looked.lock().unwrap() = Some(Looked {
        reading: Some(std::thread::spawn(move || words::read(&shot, w as f64, h as f64))),
        lines: Vec::new(),
        picture,
        fit,
        scale,
        offset,
    });
    let (front, title) = state.capture.lock().unwrap().as_ref().map(|c| (c.app.clone(), c.window.clone())).unwrap_or_default();
    // A point on the overlay is at (point + offset) * scale on the picture.
    Some(json!({ "image": image, "changed": changed, "app": front, "window": title, "scale": scale * fit, "x": offset.0, "y": offset.1 }))
}

/// Turns the model's place on the picture into a place on the overlay, checked against the words that
/// are really there. Answers null when the place makes no sense and the name is nowhere on screen.
#[tauri::command(async)]
fn aim(state: tauri::State<Overlay>, x: f64, y: f64, name: String, field: bool) -> Option<Value> {
    let mut guard = state.looked.lock().unwrap();
    let looked = guard.as_mut()?;
    if let Some(reading) = looked.reading.take() {
        looked.lines = reading.join().unwrap_or_default();
    }
    let (x, y, label) = words::settle(&looked.lines, &looked.picture, x / looked.fit, y / looked.fit, &name, field)?;
    let across = |x: f64| x / looked.scale - looked.offset.0;
    let down = |y: f64| y / looked.scale - looked.offset.1;
    Some(json!({
        "x": across(x),
        "y": down(y),
        "says": words::under(&looked.lines, x, y),
        "label": label.map(|l| json!({ "left": across(l.left), "top": down(l.top), "right": across(l.right), "bottom": down(l.bottom) })),
    }))
}

/// The app, title and process of the window they are working in. This runs on every hotkey press, so it
/// asks macOS for the windows once.
#[cfg(target_os = "macos")]
fn frontmost_window() -> (String, String, u32) {
    let front = front_app().map(i64::from);
    let mut windows = on_screen();
    windows.retain(|w| w.pid != std::process::id() as i64);
    let theirs = |w: &OnScreen| Some(w.pid) == front;
    // System panels such as Notification Centre are always on top, and nobody works in them.
    let normal = |w: &OnScreen| w.layer == 0;
    let first = |fits: &dyn Fn(&OnScreen) -> bool| windows.iter().find(|w| fits(w));
    let pick = first(&|w| theirs(w) && normal(w)).or_else(|| first(&theirs)).or_else(|| first(&normal));
    pick.map(|w| (w.app.clone(), w.title.clone(), w.pid as u32)).unwrap_or_default()
}

#[cfg(not(target_os = "macos"))]
fn frontmost_window() -> (String, String, u32) {
    let ours = std::process::id();
    let windows = xcap::Window::all().unwrap_or_default();
    let candidates: Vec<&xcap::Window> = windows
        .iter()
        .filter(|w| w.pid().map(|p| p != ours).unwrap_or(true) && !w.is_minimized().unwrap_or(false) && w.width().unwrap_or(0) > 0)
        .collect();
    let top = candidates.iter().min_by_key(|w| w.z().unwrap_or(i32::MAX));
    let pick = candidates.iter().find(|w| w.is_focused().unwrap_or(false)).or(top);
    match pick {
        Some(w) => (w.app_name().unwrap_or_default(), w.title().unwrap_or_default(), w.pid().unwrap_or(0)),
        None => (String::new(), String::new(), 0),
    }
}

/// Goes to the screen their pointer is on.
fn come_over(window: &WebviewWindow) -> Option<Monitor> {
    let cursor = window.cursor_position().unwrap_or(PhysicalPosition::new(0.0, 0.0));
    let monitor = monitor_under(window, cursor)?;
    let _ = window.set_position(*monitor.position());
    let _ = window.set_size(*monitor.size());
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let (mp, ms) = (monitor.position(), monitor.size());
    let top = (area.position.y - mp.y).max(0) as f64 / scale;
    let left = (area.position.x - mp.x).max(0) as f64 / scale;
    let bottom = ((mp.y + ms.height as i32) - (area.position.y + area.size.height as i32)).max(0) as f64 / scale;
    let right = ((mp.x + ms.width as i32) - (area.position.x + area.size.width as i32)).max(0) as f64 / scale;
    let _ = window.eval(&format!("window.__chalktalkSafe = {{ top: {top:.0}, right: {right:.0}, bottom: {bottom:.0}, left: {left:.0} }}"));
    // Newer MacBooks have their camera in the middle of the menu bar, and nothing shows there.
    #[cfg(target_os = "macos")]
    {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || {
            let Ok(ns) = w.ns_window() else { return };
            let screen: Option<objc2::rc::Retained<objc2_app_kit::NSScreen>> = unsafe { objc2::msg_send![ns as *mut objc2::runtime::AnyObject, screen] };
            if screen.is_some_and(|screen| screen.safeAreaInsets().top > 0.0) {
                let _ = w.eval("window.__chalktalkSafe.camera = true");
            }
        });
    }
    Some(monitor)
}

/// Notes what they have in front, and how their screen looks before anything of ours is on it.
fn take_in(app: &AppHandle, monitor: &Monitor) {
    let state = app.state::<Overlay>();
    let (app_name, window_title, pid) = frontmost_window();
    state.front.store(pid, Ordering::SeqCst);
    let image = grab(monitor, true);
    // The Mac takes a second to load its text reader, so that happens while the first question is typed.
    static READER: Once = Once::new();
    let nearby = monitor.clone();
    READER.call_once(|| {
        std::thread::spawn(move || grab(&nearby, false).and_then(jpeg).map(|shot| words::read(&shot, 1.0, 1.0).len()));
    });
    let scale = monitor.scale_factor();
    *state.capture.lock().unwrap() = Some(Capture {
        image,
        logical_width: monitor.size().width as f64 / scale,
        logical_height: monitor.size().height as f64 / scale,
        monitor_origin: *monitor.position(),
        scale,
        app: app_name,
        window: window_title,
    });
}

/// Shows our window. On a Mac, their app stays in front and keeps the keyboard.
fn show_beside(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        let shown = window.clone();
        let _ = window.run_on_main_thread(move || {
            if let Ok(ns) = shown.ns_window() {
                let _: () = unsafe { objc2::msg_send![ns as *mut objc2::runtime::AnyObject, orderFrontRegardless] };
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn show(app: &AppHandle, mode: &str) {
    let Some(window) = overlay(app) else { return };
    let state = app.state::<Overlay>();
    state.resting.store(false, Ordering::SeqCst);
    let Some(monitor) = come_over(&window) else { return };
    take_in(app, &monitor);
    let _ = window.set_ignore_cursor_events(false);
    // The sign of hands-free stays in sight.
    set_level(&window, if listening() { OVER_MENU_BAR } else { OVER_WINDOWS });
    // An answer opens when it's ready. They may be typing somewhere by then.
    if mode == "lesson" {
        show_beside(&window);
    } else {
        let _ = window.show();
        let _ = window.set_focus();
    }
    state.showing.store(true, Ordering::SeqCst);
    let _ = window.eval(&format!("window.__chalktalkMode = {mode:?}; window.__chalktalkStart && window.__chalktalkStart()"));
}

/// Hands-free, no hotkey comes before a question. So this happens when one was heard, and the keyboard stays theirs.
#[tauri::command(async)]
fn attend(app: AppHandle, resting: bool) {
    let Some(window) = overlay(&app) else { return };
    let Some(monitor) = come_over(&window) else { return };
    take_in(&app, &monitor);
    let state = app.state::<Overlay>();
    state.resting.store(resting, Ordering::SeqCst);
    state.showing.store(true, Ordering::SeqCst);
    give_back(window, state);
}

fn hide(app: &AppHandle) {
    let Some(window) = overlay(app) else { return };
    let state = app.state::<Overlay>();
    state.showing.store(false, Ordering::SeqCst);
    if listening() {
        // The sign that the microphone is on stays.
        set_level(&window, OVER_MENU_BAR);
        let _ = window.set_ignore_cursor_events(true);
    } else {
        let _ = window.hide();
        let _ = window.eval("location.reload()");
    }
    // A Mac leaves the keyboard with us after our window closes. If they moved on, it's already elsewhere.
    #[cfg(target_os = "macos")]
    if objc2_app_kit::NSRunningApplication::currentApplication().isActive() {
        let pid = state.front.load(Ordering::SeqCst) as i32;
        std::thread::spawn(move || activate(pid));
    }
}

#[tauri::command]
fn present(app: AppHandle) {
    if !app.state::<Overlay>().showing.load(Ordering::SeqCst) {
        show(&app, "lesson");
    }
}

fn helper() -> Option<TcpStream> {
    TcpStream::connect_timeout(&([127, 0, 0, 1], 47321).into(), Duration::from_millis(500)).ok()
}

/// One of the scripts in the folder we were built in.
#[cfg(target_os = "macos")]
fn script(name: &str) -> Command {
    let mut bun = Command::new(option_env!("CHALKTALK_BUN").unwrap_or("bun"));
    // An app that macOS opens gets a bare PATH. This one is from the shell that built us, and finds claude.
    if let Some(path) = option_env!("CHALKTALK_PATH") {
        bun.env("PATH", path);
    }
    bun.arg(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join(name)).stdin(Stdio::piped()).stderr(Stdio::null());
    bun
}

/// The helper goes when we do: we hold the other end of its stdin, and that closes however we end.
#[cfg(target_os = "macos")]
fn start_helper() -> Option<Child> {
    script("listen.ts").args(["serve", "--hours", "0", "--with-app"]).stdout(Stdio::null()).spawn().ok()
}

/// ears.swift, while hands-free is on. The microphone is on for as long as it runs. It ends when we do, because it
/// watches our end of its stdin.
#[cfg(target_os = "macos")]
static EARS: Mutex<Option<Child>> = Mutex::new(None);

/// Hands-free is on, and another app has the microphone: they are on a call, or it types what they say.
/// Nothing of ours starts to talk then.
static TAKEN: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "macos")]
fn listening() -> bool {
    EARS.lock().unwrap().is_some()
}

#[cfg(not(target_os = "macos"))]
fn listening() -> bool {
    false
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn hands_free() {}

/// Only there when this Mac could build it. It takes macOS 26.
#[cfg(target_os = "macos")]
fn ears() -> Option<PathBuf> {
    Some(std::env::current_exe().ok()?.with_file_name("ears")).filter(|path| path.exists())
}

#[cfg(target_os = "macos")]
#[tauri::command]
fn hands_free(app: AppHandle, on: bool) {
    if on == listening() {
        return;
    }
    if on {
        let _ = start_listening(&app, false);
    } else if let Some(mut child) = EARS.lock().unwrap().take() {
        let _ = child.kill();
        let _ = child.wait();
        tell_page(&app, r#"{"off":true}"#);
    }
    if !on {
        go_on_after_learning(&app);
    }
    if let Some(item) = app.state::<Tray>().hands.as_ref() {
        let _ = item.set_checked(listening());
    }
}

#[cfg(target_os = "macos")]
fn tell_page(app: &AppHandle, event: &str) {
    if let Some(window) = overlay(app) {
        let _ = window.eval(&format!("window.__chalktalkHear({event})"));
    }
}

/// Everything it hears goes to the page, a line for each event.
#[cfg(target_os = "macos")]
fn start_listening(app: &AppHandle, learning: bool) -> Option<()> {
    use std::io::{BufRead, BufReader};
    let window = overlay(app)?;
    let mut child = Command::new(ears()?).args(learning.then_some("learn")).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let (id, heard) = (child.id(), child.stdout.take()?);
    LEARNING.store(learning, Ordering::SeqCst);
    *EARS.lock().unwrap() = Some(child);
    if !app.state::<Overlay>().showing.load(Ordering::SeqCst) {
        come_over(&window);
        let _ = window.set_ignore_cursor_events(true);
        set_level(&window, OVER_MENU_BAR);
        show_beside(&window);
    }
    tell_page(app, if learning { r#"{"learn":true}"# } else { "{}" });
    let app = app.clone();
    std::thread::spawn(move || {
        let mut problem = false;
        for line in BufReader::new(heard).lines().map_while(Result::ok) {
            problem |= line.contains("\"problem\"");
            if line.contains("\"taken\"") {
                TAKEN.store(line.contains("true"), Ordering::SeqCst);
            }
            tell_page(&app, &line);
        }
        TAKEN.store(false, Ordering::SeqCst);
        // It ended by itself: something is wrong, or the screen was locked.
        let mut ears = EARS.lock().unwrap();
        if ears.as_ref().map(Child::id) != Some(id) {
            return;
        }
        let ended = ears.take().and_then(|mut child| child.wait().ok());
        drop(ears);
        if !problem && !ended.is_some_and(|status| status.success()) {
            tell_page(&app, r#"{"problem":"stopped"}"#);
        }
        tell_page(&app, r#"{"off":true}"#);
        if let Some(item) = app.state::<Tray>().hands.as_ref() {
            let _ = item.set_checked(false);
        }
        let _ = app.state::<Tray>().mine.set_text(mine_label());
        go_on_after_learning(&app);
    });
    Some(())
}

/// What voice.swift keeps of their voice. While that's there, hands-free hears nobody else.
#[cfg(target_os = "macos")]
fn my_voice() -> PathBuf {
    config_path().with_file_name("my-voice.json")
}

#[cfg(target_os = "macos")]
fn mine_label() -> &'static str {
    if my_voice().exists() { "Forget my voice" } else { "Learn my voice…" }
}

/// It gets to know their voice right now, and hands-free was on before that.
#[cfg(target_os = "macos")]
static LEARNING: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "macos")]
static WAS_ON: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "macos")]
fn go_on_after_learning(app: &AppHandle) {
    if LEARNING.swap(false, Ordering::SeqCst) && WAS_ON.swap(false, Ordering::SeqCst) {
        hands_free(app.clone(), true);
    }
}

#[cfg(target_os = "macos")]
fn learn_or_forget(app: &AppHandle) {
    let was = listening();
    // They changed their mind.
    let stop = LEARNING.load(Ordering::SeqCst);
    hands_free(app.clone(), false);
    if stop {
        return;
    }
    if my_voice().exists() {
        let _ = std::fs::remove_file(my_voice());
        let _ = app.state::<Tray>().mine.set_text(mine_label());
        hands_free(app.clone(), was);
    } else {
        WAS_ON.store(was, Ordering::SeqCst);
        let _ = start_listening(app, true);
    }
}

#[cfg(target_os = "macos")]
static UPDATING: AtomicBool = AtomicBool::new(false);

/// Puts a blue dot on our icon, so that an update shows without opening the menu.
#[cfg(target_os = "macos")]
fn add_dot(app: &AppHandle) {
    let Some(icon) = app.default_window_icon() else { return };
    let (width, mut rgba) = (icon.width() as usize, icon.rgba().to_vec());
    for (i, pixel) in rgba.chunks_exact_mut(4).enumerate() {
        let (x, y) = ((i % width) as f32 / width as f32, (i / width) as f32 / width as f32);
        let from_middle = (x - 0.82).hypot(y - 0.18);
        if from_middle < 0.17 {
            pixel.copy_from_slice(&[10, 132, 255, 255]);
        } else if from_middle < 0.24 {
            // A gap around it, or it runs into the icon.
            pixel[3] = 0;
        }
    }
    let tray = &app.state::<Tray>().icon;
    let _ = tray.set_icon(Some(tauri::image::Image::new_owned(rgba, icon.width(), icon.height())));
    let _ = tray.set_tooltip(Some("Chalktalk · update available"));
    NEWER.store(true, Ordering::SeqCst);
}

/// Looks for a newer version now and once a day. When there is one, the menu gets the button and our icon the dot.
#[cfg(target_os = "macos")]
fn watch_for_updates(app: AppHandle) {
    const DAY: Duration = Duration::from_secs(24 * 60 * 60);
    let mut asked: Option<SystemTime> = None;
    loop {
        if asked.map_or(true, |at| at.elapsed().map_or(true, |passed| passed >= DAY)) {
            let answer = script("desktop.ts").arg("newest").output().map(|ran| ran.stdout).unwrap_or_default();
            match String::from_utf8_lossy(&answer).trim() {
                "newer" => {
                    let tray = app.state::<Tray>();
                    // Above Quit.
                    let _ = tray.menu.insert(&tray.update, tray.menu.items().map_or(0, |items| items.len() - 1));
                    add_dot(&app);
                    return;
                }
                "current" => asked = Some(SystemTime::now()),
                // Often there is no connection yet right after login, so it asks again soon.
                _ => {}
            }
        }
        // Short, because the hours a Mac sleeps don't count here.
        std::thread::sleep(Duration::from_secs(10 * 60));
    }
}

/// Builds the new version while this one keeps working. It then ends us and starts the new one.
#[cfg(target_os = "macos")]
fn update(app: AppHandle) {
    UPDATING.store(true, Ordering::SeqCst);
    let tray = app.state::<Tray>();
    let _ = tray.update.set_text("Updating…");
    let _ = tray.update.set_enabled(false);
    let _ = tray.icon.set_title(Some("Updating…"));
    let app = app.clone();
    std::thread::spawn(move || {
        let said = run_update(&app).unwrap_or_else(|e| e.to_string());
        // We're still here, so it didn't work.
        UPDATING.store(false, Ordering::SeqCst);
        let tray = app.state::<Tray>();
        let _ = tray.update.set_text(UPDATE);
        let _ = tray.update.set_enabled(true);
        let _ = tray.icon.set_title(None::<String>);
        let show = "display dialog why with title what with icon (POSIX file icon_path) buttons {\"OK\"} default button 1";
        let icon = concat!(env!("CARGO_MANIFEST_DIR"), "/icons/icon.icns");
        let _ = Command::new("/usr/bin/osascript")
            .args(["-e", "on run {what, why, icon_path}", "-e", show, "-e", "end run"])
            .args(["Chalktalk couldn't update", &said, icon])
            .status();
    });
}

/// What the update said, if it comes to an end while we're still here.
#[cfg(target_os = "macos")]
fn run_update(app: &AppHandle) -> std::io::Result<String> {
    use std::io::{BufRead, BufReader, Write};
    use std::os::unix::process::CommandExt;
    // In a group of its own, because macOS ends ours with us.
    let mut run = script("desktop.ts").args(["update", "--with-app"]).stdout(Stdio::piped()).process_group(0).spawn()?;
    let mut said = Vec::new();
    for line in BufReader::new(run.stdout.take().expect("it is piped")).split(b'\n') {
        let line = String::from_utf8_lossy(&line?).into_owned();
        if line != "ready" {
            said.push(line);
            continue;
        }
        while app.state::<Overlay>().showing.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(300));
        }
        run.stdin.take().expect("it is piped").write_all(b"go")?;
    }
    run.wait()?;
    Ok(said.join("\n"))
}

fn helper_status(query: &str) -> Option<Value> {
    use std::io::{Read, Write};
    let mut stream = helper()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    write!(
        stream,
        "GET /status?tab=screen{query} HTTP/1.1\r\nHost: 127.0.0.1:47321\r\nOrigin: tauri://localhost\r\nConnection: close\r\n\r\n"
    )
    .ok()?;
    let mut raw = String::new();
    stream.read_to_string(&mut raw).ok()?;
    let body = raw.split_once("\r\n\r\n")?.1;
    serde_json::from_str(body.get(body.find('{')?..=body.rfind('}')?)?).ok()
}

// The session whose lesson is waiting for the screen, or None. Several sessions can be
// listening at once, in which case the helper answers "choose" and each is asked in turn.
fn waiting_lesson() -> Option<Option<String>> {
    let status = helper_status("")?;
    if status["lesson"] == true {
        return Some(status["session"].as_str().map(str::to_string));
    }
    if status["claude"] != "choose" {
        return None;
    }
    for session in status["sessions"].as_array()? {
        let Some(id) = session["id"].as_str() else { continue };
        if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            continue;
        }
        if helper_status(&format!("&session={id}")).map_or(false, |s| s["lesson"] == true) {
            return Some(Some(id.to_string()));
        }
    }
    None
}

// Polls from Rust rather than from the overlay's page: macOS suspends a hidden web view, so a
// page-side poll never sees a lesson that was sent without a note.
fn watch_for_lessons(app: AppHandle) {
    #[cfg(target_os = "macos")]
    let mut ours: Option<Child> = None;
    loop {
        // Nobody opens a coding session just to have the hotkey work, so on a Mac we keep a helper running.
        #[cfg(target_os = "macos")]
        if helper().is_none() {
            if let Some(mut old) = ours.take() {
                let _ = old.kill();
                let _ = old.wait();
            }
            ours = start_helper();
            std::thread::sleep(Duration::from_secs(3));
        }
        std::thread::sleep(Duration::from_millis(1500));
        if app.state::<Overlay>().showing.load(Ordering::SeqCst) || TAKEN.load(Ordering::SeqCst) {
            continue;
        }
        let Some(session) = waiting_lesson() else { continue };
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let (Some(window), Some(id)) = (overlay(&handle), session) {
                let _ = window.eval(&format!("window.__sketchSession = {};", json!(id)));
            }
            present(handle);
        });
        std::thread::sleep(Duration::from_secs(5));
    }
}

fn toggle(app: &AppHandle) {
    toggle_mode(app, "draw");
}

fn toggle_mode(app: &AppHandle, mode: &str) {
    let state = app.state::<Overlay>();
    if !state.showing.load(Ordering::SeqCst) || state.resting.load(Ordering::SeqCst) {
        show(app, mode);
    } else if let (true, Some(window)) = (listening(), overlay(app)) {
        // The page stays, so it has to clear up first.
        let _ = window.eval("window.__chalktalkScreen.done()");
    } else {
        hide(app);
    }
}

fn save(image: &RgbaImage, name: &str) -> Option<String> {
    let dir = screens_dir();
    std::fs::create_dir_all(&dir).ok()?;
    let path = dir.join(name);
    image.save(&path).ok()?;
    Some(path.to_string_lossy().into_owned())
}

fn prune() {
    let Ok(entries) = std::fs::read_dir(screens_dir()) else { return };
    let mut files: Vec<(PathBuf, SystemTime)> = entries
        .flatten()
        .filter_map(|e| Some((e.path(), e.metadata().ok()?.modified().ok()?)))
        .collect();
    files.sort_by(|a, b| b.1.cmp(&a.1));
    for (path, _) in files.into_iter().skip(KEPT_FILES) {
        let _ = std::fs::remove_file(path);
    }
}

#[tauri::command]
fn capture(window: WebviewWindow, state: tauri::State<Overlay>, area: Option<Area>) -> Value {
    let guard = state.capture.lock().unwrap();
    let Some(cap) = guard.as_ref() else { return json!(null) };
    let (off_x, off_y) = match window.outer_position() {
        Ok(p) => ((p.x - cap.monitor_origin.x) as f64 / cap.scale, (p.y - cap.monitor_origin.y) as f64 / cap.scale),
        Err(_) => (0.0, 0.0),
    };
    let mut result = json!({
        "app": cap.app,
        "window": cap.window,
        "platform": std::env::consts::OS,
        "screenSize": { "w": cap.logical_width.round(), "h": cap.logical_height.round() },
        "windowOffset": { "x": off_x.round(), "y": off_y.round() },
        "screenRecording": cap.image.is_some(),
    });
    let Some(image) = cap.image.as_ref() else { return result };
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    if let Some(path) = save(image, &format!("{stamp}-screen.png")) {
        result["screenshot"] = json!(path);
    }
    if let Some(area) = area {
        let ratio = image.width() as f64 / cap.logical_width;
        let x0 = (area.x + off_x - 40.0).max(0.0);
        let y0 = (area.y + off_y - 40.0).max(0.0);
        let x1 = (area.x + off_x + area.w + 40.0).min(cap.logical_width);
        let y1 = (area.y + off_y + area.h + 40.0).min(cap.logical_height);
        if x1 > x0 && y1 > y0 {
            let crop = imageops::crop_imm(image, (x0 * ratio) as u32, (y0 * ratio) as u32, ((x1 - x0) * ratio) as u32, ((y1 - y0) * ratio) as u32).to_image();
            if let Some(path) = save(&crop, &format!("{stamp}-circle.png")) {
                result["crop"] = json!(path);
                result["cropOrigin"] = json!({ "x": (x0 - off_x).round(), "y": (y0 - off_y).round() });
            }
        }
    }
    prune();
    result
}

#[tauri::command]
fn done(app: AppHandle) {
    hide(&app);
}

#[tauri::command]
fn set_hit(window: WebviewWindow, hit: bool) {
    let _ = window.set_ignore_cursor_events(!hit);
}

fn follow_cursor(app: AppHandle) {
    let mut last = PhysicalPosition::new(0.0, 0.0);
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(33));
        let state = app.state::<Overlay>();
        let showing = state.showing.load(Ordering::SeqCst);
        if !(showing || listening()) || state.acting.load(Ordering::SeqCst) {
            continue;
        }
        let Some(window) = overlay(&app) else { continue };
        let Ok(cursor) = window.cursor_position() else { continue };
        // Hands-free can be on for hours. Then only the sign is up, and nothing changes under a pointer that rests.
        if !showing && cursor == last {
            continue;
        }
        last = cursor;
        let (Ok(origin), Ok(scale)) = (window.outer_position(), window.scale_factor()) else { continue };
        let x = (cursor.x - origin.x as f64) / scale;
        let y = (cursor.y - origin.y as f64) / scale;
        let _ = window.eval(&format!("window.__chalktalkHit && window.__chalktalkHit({x:.1}, {y:.1})"));
    });
}

fn hotkeys() -> Vec<&'static str> {
    let mut hotkeys = vec![HOTKEY, VOICE_HOTKEY, ASK_HOTKEY];
    #[cfg(target_os = "macos")]
    if ears().is_some() {
        hotkeys.push(HANDS_HOTKEY);
    }
    hotkeys
}

/// While our menu is open, macOS holds back every press of a hotkey, and lets them all go at once when it closes: two of
/// them turned hands-free on and right off again. So they rest that long, and the menu's own keys do the same.
#[cfg(target_os = "macos")]
fn rest_hotkeys_under_menu(app: &AppHandle) {
    use objc2_app_kit::{NSMenuDidBeginTrackingNotification, NSMenuDidEndTrackingNotification};
    use objc2_foundation::{NSNotification, NSNotificationCenter};
    for (moment, open) in unsafe { [(NSMenuDidBeginTrackingNotification, true), (NSMenuDidEndTrackingNotification, false)] } {
        let app = app.clone();
        let change = block2::RcBlock::new(move |_: std::ptr::NonNull<NSNotification>| {
            for hotkey in hotkeys() {
                let _ = if open { app.global_shortcut().unregister(hotkey) } else { app.global_shortcut().register(hotkey) };
            }
        });
        // For as long as we run.
        std::mem::forget(unsafe { NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(Some(moment), None, None, &change) });
    }
}

/// Login and a double-click can both open us, and two copies would both answer the hotkey.
fn already_open() -> bool {
    let Ok(lock) = std::fs::File::create(config_path().with_file_name("desktop.lock")) else { return false };
    let taken = matches!(lock.try_lock(), Err(std::fs::TryLockError::WouldBlock));
    // Ours until we end.
    std::mem::forget(lock);
    taken
}

fn main() {
    if already_open() {
        return;
    }
    tauri::Builder::default()
        // This and the window's focused(false) keep us from asking to be in front at the start. macOS remembers
        // either wish until our first submenu opens: then the menu closes and the keyboard leaves their app.
        .activate_ignoring_other_apps(false)
        .manage(Overlay::default())
        .invoke_handler(tauri::generate_handler![capture, done, set_hit, present, act, typed, look, same, aim, give_back, rest, attend, hands_free])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("index.html".into()))
                .title("Chalktalk")
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .visible_on_all_workspaces(true)
                // The app under us has the keyboard, and our buttons should still work on the first click.
                .accept_first_mouse(true)
                .visible(false)
                .focused(false)
                .build()?;

            let poller = app.handle().clone();
            std::thread::spawn(move || watch_for_lessons(poller));
            #[cfg(target_os = "macos")]
            {
                let access = app.handle().clone();
                std::thread::spawn(move || ask_for_access(access));
            }

            // A Mac shows an item's keys itself, and they work while the menu is open.
            let item = |id: &str, label: &str, keys: &str| {
                if cfg!(target_os = "macos") {
                    MenuItemBuilder::with_id(id, label).accelerator(keys).build(app)
                } else {
                    MenuItemBuilder::with_id(id, format!("{label}  {keys}")).build(app)
                }
            };
            let explain = item("explain", "Explain something", "Ctrl+Alt+C")?;
            let ask = item("ask", "Just ask", "Ctrl+Alt+A")?;
            let current = current_voice();
            let voices = VOICES
                .iter()
                .enumerate()
                .map(|(i, (id, _, label))| CheckMenuItemBuilder::with_id(*id, label).checked(i == current).build(app))
                .collect::<Result<Vec<_>, _>>()?;
            let voice = voices.iter().fold(SubmenuBuilder::new(app, voice_label(current)), |menu, item| menu.item(item)).build()?;
            let quit = MenuItemBuilder::with_id("quit", "Quit Chalktalk").build(app)?;
            let mut menu = MenuBuilder::new(app).item(&explain).item(&ask);
            #[cfg(target_os = "macos")]
            let hands = ears().map(|_| CheckMenuItemBuilder::with_id("hands-free", "Hands-free").accelerator("Ctrl+Alt+H").checked(false).build(app)).transpose()?;
            #[cfg(target_os = "macos")]
            let mine = MenuItemBuilder::with_id("my-voice", mine_label()).build(app)?;
            #[cfg(target_os = "macos")]
            if let Some(item) = &hands {
                menu = menu.item(item).item(&mine);
            }
            let menu = menu.item(&voice).separator().item(&quit).build()?;
            let mut tray = TrayIconBuilder::new().menu(&menu).tooltip("Chalktalk");
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            let tray = tray
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "explain" => toggle(app),
                    "ask" => toggle_mode(app, "ask"),
                    "quit" => app.exit(0),
                    #[cfg(target_os = "macos")]
                    "hands-free" => hands_free(app.clone(), !listening()),
                    #[cfg(target_os = "macos")]
                    "my-voice" => learn_or_forget(app),
                    #[cfg(target_os = "macos")]
                    "update" => update(app.clone()),
                    id => {
                        if let Some(voice) = VOICES.iter().position(|(voice, _, _)| *voice == id) {
                            pick_voice(app, voice);
                        }
                    }
                })
                .build(app)?;
            app.manage(Tray {
                icon: tray,
                voice,
                voices,
                #[cfg(target_os = "macos")]
                update: MenuItemBuilder::with_id("update", UPDATE).build(app)?,
                #[cfg(target_os = "macos")]
                menu,
                #[cfg(target_os = "macos")]
                hands,
                #[cfg(target_os = "macos")]
                mine,
            });
            #[cfg(target_os = "macos")]
            {
                if std::env::args().any(|word| word == "updated") {
                    say_by_icon(app.handle(), "Updated".into());
                }
                let looker = app.handle().clone();
                std::thread::spawn(move || watch_for_updates(looker));
            }

            app.handle().plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_handler(|app, shortcut, event| {
                        if event.state() != ShortcutState::Pressed {
                            return;
                        }
                        if shortcut.key == Code::KeyV {
                            next_voice(app);
                        } else if shortcut.key == Code::KeyA {
                            toggle_mode(app, "ask");
                        } else if shortcut.key == Code::KeyH {
                            #[cfg(target_os = "macos")]
                            hands_free(app.clone(), !listening());
                        } else {
                            toggle(app);
                        }
                    })
                    .build(),
            )?;
            for hotkey in hotkeys() {
                app.global_shortcut().register(hotkey)?;
            }
            #[cfg(target_os = "macos")]
            rest_hotkeys_under_menu(app.handle());

            follow_cursor(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("chalktalk failed to start");
}

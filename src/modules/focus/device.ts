import type { FocusMode } from "./domain";

// Điều chỉ thuộc về máy này: kiểu đồng hồ dùng lần trước, và âm báo. Bộ nhớ của trình duyệt có thể bị chặn.

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* lần sau lại là mặc định */ } };

export interface Choice { mode: FocusMode; minutes: number }
/** Kiểu đồng hồ dùng lần trước, để "Học ngay" không phải hỏi. */
export function lastChoice(): Choice {
  const [mode, minutes] = (read("focus-mode") ?? "").split(" ");
  const known = mode === "stopwatch" || mode === "pomodoro" || mode === "countdown", length = Number(minutes);
  return { mode: known ? mode : "countdown", minutes: Number.isInteger(length) && length >= 1 && length <= 240 ? length : 25 };
}
export const keepLastChoice = ({ mode, minutes }: Choice) => write("focus-mode", `${mode} ${minutes}`);

export const soundOn = () => read("focus-sound") !== "off";
export const setSoundOn = (on: boolean) => write("focus-sound", on ? "on" : "off");

let audio: AudioContext | null = null, chime: Promise<AudioBuffer> | null = null;
/** Trình duyệt chỉ cho kêu sau khi người dùng đã bấm vào trang, nên gọi hàm này trong một lần bấm. */
export function allowSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    // Tải sẵn, để lúc hết giờ thì kêu ngay. Lỡ mất mạng thì lần sau tải lại.
    chime ??= fetch("/sounds/timer.wav").then((file) => file.arrayBuffer()).then((bytes) => audio!.decodeAudioData(bytes));
    chime.catch(() => { chime = null; });
  } catch { /* máy không có loa */ }
}

/** Nghe thử: kêu cả khi đang tắt âm báo. */
export function tryRing() {
  allowSound();
  void audio?.resume().then(play, () => {});
}

/** Tiếng chuông. `event` là tên của lần báo: nhiều tab cùng mở thì chỉ một tab kêu. */
export function ring(event?: string) {
  if (!soundOn() || audio?.state !== "running" || (event && read("focus-rung") === event)) return;
  if (event) write("focus-rung", event);
  play();
}

function play() {
  const speaker = audio;
  if (!speaker) return;
  void (chime ?? Promise.reject()).then((buffer) => {
    const sound = speaker.createBufferSource(), volume = speaker.createGain();
    sound.buffer = buffer;
    volume.gain.value = 0.6;
    sound.connect(volume).connect(speaker.destination);
    sound.start();
  }, () => twoNotes(speaker));
}

/** Hai nốt ngắn, khi chưa tải được tiếng chuông. */
function twoNotes(audio: AudioContext) {
  for (const [at, pitch] of [[0, 660], [0.22, 880]] as const) {
    const start = audio.currentTime + at, tone = audio.createOscillator(), volume = audio.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.18, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.62);
  }
}

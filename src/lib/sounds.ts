import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const SOURCES = {
  /** Ketukan tombol dan pilihan. */
  tap: require('@/assets/sounds/tap.wav'),
  /** Jawaban benar. */
  correct: require('@/assets/sounds/correct.wav'),
  /** Jawaban belum tepat. */
  wrong: require('@/assets/sounds/wrong.wav'),
  /** Materi, latihan, atau ujian selesai. */
  complete: require('@/assets/sounds/complete.wav'),
} as const;

export type SoundName = keyof typeof SOURCES;

const players = new Map<SoundName, AudioPlayer>();
let audioModeReady = false;

function setupAudioMode() {
  if (audioModeReady) return;
  audioModeReady = true;
  // Efek suara mengikuti volume media. Dengan playsInSilentMode: false, Android membisukan
  // semua suara saat HP dalam mode getar/senyap, sehingga suara tidak terdengar sama sekali.
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false })
    .catch(() => {});
}

function playerFor(name: SoundName) {
  let player = players.get(name);
  if (!player) {
    player = createAudioPlayer(SOURCES[name]);
    players.set(name, player);
  }
  return player;
}

/** Siapkan semua efek suara lebih awal agar ketukan pertama tidak hilang saat berkas masih dimuat. */
export function preloadSounds() {
  try {
    setupAudioMode();
    (Object.keys(SOURCES) as SoundName[]).forEach(playerFor);
  } catch {
    // Abaikan: suara hanya pelengkap.
  }
}

/** Putar efek suara pendek. Gagal memutar suara tidak boleh mengganggu belajar. */
export function playSound(name: SoundName) {
  try {
    setupAudioMode();
    const player = playerFor(name);
    player.seekTo(0).then(() => player.play(), () => player.play());
  } catch {
    // Abaikan: suara hanya pelengkap.
  }
}

/** Bungkus handler onPress agar bunyi "tik" saat diketuk. */
export function withTap<Args extends unknown[]>(handler?: (...args: Args) => void) {
  return (...args: Args) => {
    playSound('tap');
    handler?.(...args);
  };
}

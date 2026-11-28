import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * The bread slap the loader makes when its slices smack back together.
 *
 * One player is shared app-wide and lives for the app's lifetime (so it is
 * never released). Slaps from several loaders on screen at once are collapsed
 * into one so they don't machine-gun.
 */

const MIN_GAP_MS = 350;

let player: AudioPlayer | null = null;
let lastPlayed = 0;

function getPlayer() {
  if (!player) {
    // Respect the iOS silent switch and mix with whatever the user is listening to.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    player = createAudioPlayer(require('@/assets/sounds/bread-slap.wav'));
    player.volume = 0.6;
  }
  return player;
}

export function playBreadSlap() {
  const now = Date.now();
  if (now - lastPlayed < MIN_GAP_MS) return;
  lastPlayed = now;
  try {
    const p = getPlayer();
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // A missing sound must never break loading UI.
  }
}

import { useState, useCallback } from "react";
import { ScrollView } from "react-native";

import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ScreenHeader } from "@/components/ui/screen-header";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DEBUG_SCREEN } from "@/constants/DebugScreens";
import { OpaqueBackground } from "@/components/ui/background";

import { useQuranAudioStore } from "@/stores/quranAudio";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { audioEngine } from "@/services/audio/audioEngine";
import { AUDIO_OWNER, AUDIO_REPEAT } from "@/constants/AudioEngine";
import { QURAN_LISTEN_MODE, type QuranListenMode } from "@/types/quran-audio";

// Three short Al-Fatiha files, used only by the auto-advance spike below.
const SPIKE_BASE = "https://audio-cdn.tarteel.ai/quran/minshawyMurattal";
const SPIKE_FILES = ["001001", "001002", "001003"];

const QuranAudioDebugScreen = () => {
  const {
    playerState,
    currentSurah,
    currentAyah,
    listenMode,
    readerRecitationId,
    following,
    setListenMode,
  } = useQuranAudioStore();

  const [events, setEvents] = useState<string[]>([]);
  const [spikeRunning, setSpikeRunning] = useState(false);
  const push = useCallback((line: string) => setEvents((prev) => [...prev, line]), []);

  // Loads 3 tracks without repeat, plays the first, and logs each track and
  // state change: the player should advance alone and stop once at the end.
  const runSpike = useCallback(async () => {
    setEvents([]);
    setSpikeRunning(true);
    try {
      const channel = audioEngine.channel(AUDIO_OWNER.DEBUG, {
        onTrack: (i, c) => push(`track → ${i}${c ? ` (${c})` : ""}`),
        onState: (s, c) => push(`state → ${s}${c ? ` (${c})` : ""}`),
      });
      await channel.acquire();
      const tracks = SPIKE_FILES.map((n, i) => ({
        title: `spike ${i}`,
        artist: "spike",
        url: `${SPIKE_BASE}/${n}.mp3`,
      }));
      if (!(await channel.load(tracks, { repeat: AUDIO_REPEAT.OFF }))) {
        push("load replaced by another play");
        return;
      }
      push("loaded 3 tracks, no repeat — playing 0");
      await channel.jumpTo(0);
      await channel.play();
    } catch (e) {
      push(`ERROR: ${(e as Error)?.message}`);
    } finally {
      setSpikeRunning(false);
    }
  }, [push]);

  const modes: QuranListenMode[] = [
    QURAN_LISTEN_MODE.STOP,
    QURAN_LISTEN_MODE.ADVANCE,
    QURAN_LISTEN_MODE.REPEAT_SURAH,
  ];

  return (
    <OpaqueBackground>
      <ScreenHeader
        title={DEBUG_SCREEN.QURAN_AUDIO.label}
        back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
      />
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <VStack gap="$3">
          {/* Live player state */}
          <Card>
            <VStack gap="$2">
              <Text size="lg" fontWeight="600" color="$typography">
                Player state
              </Text>
              <HStack justifyContent="space-between">
                <Text color="$typographySecondary">state</Text>
                <Badge action="info">
                  <Badge.Text>{playerState}</Badge.Text>
                </Badge>
              </HStack>
              <HStack justifyContent="space-between">
                <Text color="$typographySecondary">current ayah</Text>
                <Badge action="info">
                  <Badge.Text>
                    {currentSurah ? `${currentSurah}:${currentAyah}` : "none"}
                  </Badge.Text>
                </Badge>
              </HStack>
              <HStack justifyContent="space-between">
                <Text color="$typographySecondary">recitation</Text>
                <Badge action="info">
                  <Badge.Text>{readerRecitationId}</Badge.Text>
                </Badge>
              </HStack>
              <HStack justifyContent="space-between">
                <Text color="$typographySecondary">following</Text>
                <Badge action={following ? "success" : "muted"}>
                  <Badge.Text>{following ? "yes" : "no"}</Badge.Text>
                </Badge>
              </HStack>
            </VStack>
          </Card>

          {/* Auto-advance spike */}
          <Card>
            <VStack gap="$3">
              <Text size="lg" fontWeight="600" color="$typography">
                Auto-advance spike
              </Text>
              <Text size="sm" color="$typographySecondary">
                Should advance 0 → 1 → 2 on its own, then one stopped event.
              </Text>
              <Button
                onPress={runSpike}
                disabled={spikeRunning}
                accessibilityLabel="Run auto-advance spike">
                <Button.Text>{spikeRunning ? "Running…" : "Run auto-advance spike"}</Button.Text>
              </Button>
            </VStack>
          </Card>

          {/* Drive the real player */}
          <Card>
            <VStack gap="$3">
              <Text size="lg" fontWeight="600" color="$typography">
                Player controls
              </Text>
              <HStack gap="$2" flexWrap="wrap">
                <Button
                  onPress={() => quranAudioPlayer.playFromHere(2, 255)}
                  accessibilityLabel="Play from Al-Baqarah 255">
                  <Button.Text>Play from 2:255</Button.Text>
                </Button>
                <Button
                  onPress={() => quranAudioPlayer.playAyah(1, 1)}
                  accessibilityLabel="Play Al-Fatiha 1">
                  <Button.Text>Play 1:1</Button.Text>
                </Button>
                <Button
                  onPress={() => quranAudioPlayer.playSurah(112)}
                  accessibilityLabel="Play surah Al-Ikhlas">
                  <Button.Text>Play surah 112</Button.Text>
                </Button>
              </HStack>
              <HStack gap="$2" flexWrap="wrap">
                <Button
                  intent="outline"
                  onPress={() => quranAudioPlayer.pause()}
                  accessibilityLabel="Pause">
                  <Button.Text>Pause</Button.Text>
                </Button>
                <Button
                  intent="outline"
                  onPress={() => quranAudioPlayer.resume()}
                  accessibilityLabel="Resume">
                  <Button.Text>Resume</Button.Text>
                </Button>
                <Button
                  intent="outline"
                  onPress={() => quranAudioPlayer.stop()}
                  accessibilityLabel="Stop">
                  <Button.Text>Stop</Button.Text>
                </Button>
              </HStack>
              <Text size="sm" color="$typographySecondary">
                Listen mode (affects Play surah continuation)
              </Text>
              <HStack gap="$2" flexWrap="wrap">
                {modes.map((m) => (
                  <Button
                    key={m}
                    intent={listenMode === m ? "primary" : "outline"}
                    onPress={() => setListenMode(m)}
                    accessibilityLabel={`Set listen mode ${m}`}>
                    <Button.Text>{m}</Button.Text>
                  </Button>
                ))}
              </HStack>
            </VStack>
          </Card>

          {/* Spike event log */}
          <Card>
            <VStack gap="$2">
              <HStack justifyContent="space-between" alignItems="center">
                <Text size="lg" fontWeight="600" color="$typography">
                  Spike events
                </Text>
                <Badge action="info">
                  <Badge.Text>{events.length}</Badge.Text>
                </Badge>
              </HStack>
              <Text size="sm" color="$typography" fontFamily="$mono">
                {events.length ? events.join("\n") : "— run the spike —"}
              </Text>
            </VStack>
          </Card>
        </VStack>
      </ScrollView>
    </OpaqueBackground>
  );
};

export default QuranAudioDebugScreen;

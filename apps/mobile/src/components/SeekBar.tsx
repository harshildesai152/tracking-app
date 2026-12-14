import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useColors } from '../state/app';

/**
 * A song's progress line. Tap or drag along it to jump in the song; the jump is made when the
 * finger lifts, so dragging doesn't stutter the music.
 */
export function SeekBar({ value, max, onSeek, disabled, thin }: { value: number; max: number; onSeek: (seconds: number) => void; disabled?: boolean; thin?: boolean }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const can = !disabled && max > 0 && width > 0;
  const at = (x: number) => Math.min(Math.max(x / width, 0), 1) * max;
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(can)
    .minDistance(0)
    .onBegin((e) => setDrag(at(e.x)))
    .onUpdate((e) => setDrag(at(e.x)))
    .onEnd((e) => onSeek(at(e.x)))
    .onFinalize(() => setDrag(null));
  const shown = drag ?? value;
  const share = max > 0 ? Math.min(Math.max(shown / max, 0), 1) : 0;
  const track = thin ? 3 : 4;
  const knob = thin ? 10 : 14;
  return (
    <GestureDetector gesture={pan}>
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: thin ? 18 : 28, justifyContent: 'center' }}
        accessibilityRole="adjustable"
        accessibilityLabel="Song position"
      >
        <View style={{ height: track, borderRadius: track, backgroundColor: c.surfaceContainerHighest, overflow: 'hidden' }}>
          <View style={{ width: `${share * 100}%`, height: '100%', backgroundColor: disabled ? c.outline : c.primary }} />
        </View>
        {can ? (
          <View
            style={{
              position: 'absolute',
              left: share * width - knob / 2,
              width: knob,
              height: knob,
              borderRadius: knob / 2,
              backgroundColor: c.primary,
              opacity: thin && drag === null ? 0 : 1,
            }}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
}

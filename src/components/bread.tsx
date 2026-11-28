import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { butteredSliceSvg, logoSvg, sliceEdgeSvg } from '@/constants/brand';
import { playBreadSlap } from '@/lib/slap';

const LOGO_XML = logoSvg();

/** The Breadpan mascot. */
export function BreadLogo({ size = 64, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style} accessibilityRole="image" accessibilityLabel="Breadpan">
      <SvgXml xml={LOGO_XML} width={size} height={size} />
    </View>
  );
}

const SLICES = 6;
/** Width of one slice seen edge-on, as a fraction of its face width. */
const EDGE = 0.26;
/** Distance between fanned-out slices, as a fraction of a slice's width. */
const SPREAD = 0.74;
/** Height of the wave the fanned slices ride, as a fraction of a slice's width. */
const WAVE = 0.3;
/** Phase offset between neighbouring slices along the wave. */
const WAVE_STEP = 0.95;
/** Max tilt, in degrees, as a slice rides the wave's slope. */
const TILT = 16;

const FACE_XML = Array.from({ length: SLICES }, (_, i) => butteredSliceSvg(i));
const EDGE_XML = Array.from({ length: SLICES }, (_, i) => sliceEdgeSvg(i, SLICES));

const TIMING = {
  intro: 260,
  open: 620,
  hold: 760,
  close: 300,
  rest: 420,
};

/**
 * Breadpan's loading indicator, used everywhere instead of a spinner.
 *
 * It starts as a loaf seen from the side. The loaf then accordions out into
 * buttered slices riding a wave, snaps shut with a slap, and goes again.
 *
 * `size` is the width of one slice; the loader is about 4.7× as wide.
 */
export function BreadLoader({
  size = 40,
  sound = true,
  style,
}: {
  size?: number;
  /** Play the bread slap each time the loaf snaps shut. */
  sound?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const open = useSharedValue(0);
  const wave = useSharedValue(0);
  const squash = useSharedValue(0);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cycle = () => {
      if (!alive) return;
      open.set(
        withSequence(
          withTiming(1, { duration: TIMING.open, easing: Easing.out(Easing.back(1.4)) }),
          withDelay(
            TIMING.hold,
            withTiming(0, { duration: TIMING.close, easing: Easing.in(Easing.cubic) }, (finished) => {
              'worklet';
              if (finished) scheduleOnRN(slam);
            }),
          ),
        ),
      );
    };

    const slam = () => {
      if (!alive) return;
      if (sound) playBreadSlap();
      squash.set(withSequence(withTiming(1, { duration: 40 }), withSpring(0, { damping: 7, stiffness: 320 })));
      timer = setTimeout(cycle, TIMING.rest);
    };

    wave.set(withRepeat(withTiming(Math.PI * 2, { duration: 1150, easing: Easing.linear }), -1, false));
    timer = setTimeout(cycle, TIMING.intro);

    return () => {
      alive = false;
      clearTimeout(timer);
      cancelAnimation(open);
      cancelAnimation(wave);
      cancelAnimation(squash);
    };
  }, [open, wave, squash, sound]);

  const amplitude = size * WAVE;
  const width = size * (1 + (SLICES - 1) * SPREAD) + size * 0.3;
  const height = size + amplitude * 2 + size * 0.2;

  const squashStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 + 0.07 * squash.get() }, { scaleY: 1 - 0.09 * squash.get() }],
  }));

  return (
    <View
      style={[{ width, height }, styles.loader, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading">
      <Animated.View style={[{ width, height }, squashStyle]}>
        {FACE_XML.map((_, i) => (
          <Slice key={i} index={i} size={size} amplitude={amplitude} left={(width - size) / 2} top={(height - size) / 2} open={open} wave={wave} />
        ))}
      </Animated.View>
    </View>
  );
}

function Slice({
  index,
  size,
  amplitude,
  left,
  top,
  open,
  wave,
}: {
  index: number;
  size: number;
  amplitude: number;
  left: number;
  top: number;
  open: SharedValue<number>;
  wave: SharedValue<number>;
}) {
  const offset = index - (SLICES - 1) / 2;

  const sliceStyle = useAnimatedStyle(() => {
    const p = open.get();
    const phase = wave.get() + index * WAVE_STEP;
    return {
      transform: [
        { translateX: interpolate(p, [0, 1], [offset * EDGE * size, offset * SPREAD * size], 'extend') },
        { translateY: p * amplitude * Math.sin(phase) },
        { rotate: `${p * TILT * Math.cos(phase)}deg` },
      ],
    };
  });

  // The face swings round from edge-on to face-on as the loaf opens.
  const faceStyle = useAnimatedStyle(() => {
    const p = open.get();
    return {
      opacity: interpolate(p, [0.08, 0.38], [0, 1], 'clamp'),
      transform: [{ scaleX: interpolate(p, [0, 0.6], [EDGE, 1], 'clamp') }],
    };
  });

  const edgeStyle = useAnimatedStyle(() => {
    const p = open.get();
    return {
      opacity: interpolate(p, [0.12, 0.4], [1, 0], 'clamp'),
      transform: [{ scaleX: interpolate(p, [0, 0.4], [1, 2.2], 'clamp') }],
    };
  });

  const edgeWidth = size * EDGE;

  return (
    <Animated.View style={[styles.slice, { left, top, width: size, height: size }, sliceStyle]}>
      <Animated.View style={[StyleSheet.absoluteFill, faceStyle]}>
        <SvgXml xml={FACE_XML[index]} width={size} height={size} />
      </Animated.View>
      <Animated.View style={[styles.edge, { left: (size - edgeWidth) / 2, width: edgeWidth, height: size }, edgeStyle]}>
        <SvgXml xml={EDGE_XML[index]} width={edgeWidth} height={size} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  loader: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slice: {
    position: 'absolute',
  },
  edge: {
    position: 'absolute',
    top: 0,
  },
});

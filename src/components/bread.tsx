import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { Bread, LOAF_BOTTOM, loafTop, logoSvg, sliceCutSvg, sliceEdgeSvg } from '@/constants/brand';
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
/** Loaf length, as a multiple of its height. */
const LOAF = 1.8;
/** Widest gap between neighbouring slices, as a fraction of the loaf's height. */
const GAP = 0.2;
/** How much of a gap the cut face fills when the loaf is fully apart. */
const CUT = 0.55;
/** How high the slices float when apart, as a fraction of the loaf's height. */
const LIFT = 0.07;
/** Fan-out tilt of the outermost slices, in degrees. */
const TILT = 7;
/** One full apart-and-together loop. */
const CYCLE_MS = 1800;

// Points in the loop, as fractions of it.
/** First slice starts to pull away; the rest follow in a ripple. */
const APART_AT = 0.04;
const RIPPLE = 0.04;
const APART_FOR = 0.34;
/** Every slice heads home together... */
const TOGETHER_AT = 0.6;
const TOGETHER_FOR = 0.18;
/** ...and they land as one loaf here, with a squash. */
const LAND_AT = TOGETHER_AT + TOGETHER_FOR;

const EDGE_XML = Array.from({ length: SLICES }, (_, i) => sliceEdgeSvg(i, SLICES));
const CUT_XML = Array.from({ length: SLICES }, (_, i) => sliceCutSvg(i));

function clamp01(x: number) {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** How far apart slice `i` is at point `t` of the loop: 0 = joined, ~1 = fully apart. */
function apartness(t: number, i: number) {
  'worklet';
  // Out: ease out with a soft overshoot, so the slices settle into place.
  const x = clamp01((t - APART_AT - i * RIPPLE) / APART_FOR) - 1;
  const out = 1 + 2.2 * x * x * x + 1.2 * x * x;
  // In: accelerate, so they meet with a bit of snap.
  const y = clamp01((t - TOGETHER_AT) / TOGETHER_FOR);
  return out * (1 - y * y * y);
}

/** The loaf's squash on landing: a quick, damped wobble. */
function landing(t: number) {
  'worklet';
  if (t < LAND_AT) return 0;
  const u = (t - LAND_AT) / (1 - LAND_AT);
  return Math.exp(-5 * u) * Math.cos(u * Math.PI * 3.2);
}

/**
 * Breadpan's loading indicator, used everywhere instead of a spinner.
 *
 * A loaf seen from the side ripples apart into slices, floats for a beat with
 * its cut faces showing, then snaps back together with a little squash (and a
 * slap). It loops until it's unmounted.
 *
 * `size` is the height of the loaf; the loader is about 3× as wide.
 */
export function BreadLoader({
  size = 40,
  sound = true,
  style,
}: {
  size?: number;
  /** Play the bread slap each time the loaf lands back together. */
  sound?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.set(0);
    t.set(withRepeat(withTiming(1, { duration: CYCLE_MS, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(t);
  }, [t]);

  useAnimatedReaction(
    () => t.get() >= LAND_AT,
    (landed, before) => {
      if (sound && landed && before === false) scheduleOnRN(playBreadSlap);
    },
    [sound],
  );

  const loafWidth = size * LOAF;
  const sliceWidth = loafWidth / SLICES;
  const gap = size * GAP;
  const width = loafWidth + (SLICES - 1) * gap + size * 0.4;
  const height = size * (1 + LIFT * 2 + 0.3);
  const left = (width - loafWidth) / 2;
  const top = size * (LIFT * 2 + 0.1);

  const loafStyle = useAnimatedStyle(() => {
    const b = landing(t.get());
    return { transform: [{ scaleX: 1 + 0.05 * b }, { scaleY: 1 - 0.07 * b }] };
  });

  const shadowStyle = useAnimatedStyle(() => {
    const a = apartness(t.get(), (SLICES - 1) / 2);
    return {
      opacity: 0.16 - 0.05 * a,
      transform: [{ scaleX: 1 + ((SLICES - 1) * gap * a) / loafWidth + 0.04 * landing(t.get()) }],
    };
  });

  return (
    <Animated.View
      entering={FadeIn.duration(220)}
      exiting={FadeOut.duration(160)}
      style={[{ width, height }, styles.loader, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading">
      <Animated.View
        style={[
          styles.shadow,
          { left, top: top + size * 0.93, width: loafWidth, height: size * 0.14, borderRadius: size },
          shadowStyle,
        ]}
      />
      {/* Squashes from the loaf's base, where it lands. */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { transformOrigin: [width / 2, top + size * 0.97, 0] }, loafStyle]}>
        {EDGE_XML.map((_, i) => (
          <Slice
            key={i}
            index={i}
            t={t}
            size={size}
            width={sliceWidth}
            gap={gap}
            left={left + i * sliceWidth}
            top={top}
          />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function Slice({
  index,
  t,
  size,
  width,
  gap,
  left,
  top,
}: {
  index: number;
  t: SharedValue<number>;
  size: number;
  width: number;
  gap: number;
  left: number;
  top: number;
}) {
  const offset = index - (SLICES - 1) / 2;

  const sliceStyle = useAnimatedStyle(() => {
    const now = t.get();
    const a = apartness(now, index);
    // While apart, the slices bob on a gentle wave that runs along the loaf.
    const bob = Math.sin(now * Math.PI * 4 - index * 0.9);
    return {
      transform: [
        { translateX: offset * gap * a },
        { translateY: -size * a * (LIFT + LIFT * 0.35 * bob) },
        { rotate: `${(offset / ((SLICES - 1) / 2)) * TILT * a}deg` },
      ],
    };
  });

  // The cut face on the slice's left, seen nearly edge-on as the gap opens.
  const cutStyle = useAnimatedStyle(() => ({
    opacity: clamp01(apartness(t.get(), index) * 4),
    transform: [{ scaleX: Math.max(0.001, apartness(t.get(), index)) }],
  }));

  // Where the crust is at this slice's left edge, in px from the loaf's top.
  const toPx = (y: number) => ((y + 128) / 256) * size;
  const cutTop = toPx(loafTop((2 * index) / SLICES - 1));
  const cutWidth = gap * CUT;

  return (
    <Animated.View style={[styles.slice, { left, top, width, height: size }, sliceStyle]}>
      {index > 0 ? (
        <Animated.View
          style={[
            styles.cut,
            { left: -cutWidth, top: cutTop, width: cutWidth, height: toPx(LOAF_BOTTOM) - cutTop },
            cutStyle,
          ]}>
          <SvgXml xml={CUT_XML[index]} width={cutWidth} height={toPx(LOAF_BOTTOM) - cutTop} />
        </Animated.View>
      ) : null}
      {/* A hair wider than its share, so joined slices show no seam. */}
      <SvgXml xml={EDGE_XML[index]} width={width + 1} height={size} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  loader: {
    alignSelf: 'center',
  },
  shadow: {
    position: 'absolute',
    backgroundColor: Bread.ink,
  },
  slice: {
    position: 'absolute',
    transformOrigin: '50% 100%',
  },
  cut: {
    position: 'absolute',
    transformOrigin: '100% 50%',
  },
});

import ColorThief from 'colorthief';
import type { LyricsResult, MoodType, SongItem } from './types';

export interface MoodTheme {
  id: MoodType;
  label: string;
  shortLabel: string;
  tagline: string;
  accentHex: string;
  secondaryHex: string;
  glowRgba: string;
  bgStops: [string, string, string];
  particleColor: string;
}

export const MOOD_THEMES: Record<MoodType, MoodTheme> = {
  romantic: {
    id: 'romantic',
    label: 'Romantic',
    shortLabel: 'Romantic',
    tagline: 'Warm rose glow & drifting petals',
    accentHex: '#FB7185',
    secondaryHex: '#FDA4AF',
    glowRgba: 'rgba(251, 113, 133, 0.32)',
    bgStops: ['#16090F', '#29101C', '#120810'],
    particleColor: '#FDA4AF',
  },
  sad: {
    id: 'sad',
    label: 'Melancholic',
    shortLabel: 'Melancholic',
    tagline: 'Midnight indigo & gentle rain',
    accentHex: '#60A5FA',
    secondaryHex: '#818CF8',
    glowRgba: 'rgba(96, 165, 250, 0.28)',
    bgStops: ['#070B16', '#0E172A', '#090D1A'],
    particleColor: '#93C5FD',
  },
  chill: {
    id: 'chill',
    label: 'Chill',
    shortLabel: 'Chill',
    tagline: 'Twilight amber & drifting fireflies',
    accentHex: '#F59E0B',
    secondaryHex: '#A78BFA',
    glowRgba: 'rgba(245, 158, 11, 0.28)',
    bgStops: ['#120D18', '#1F1629', '#0E0B12'],
    particleColor: '#FCD34D',
  },
  energetic: {
    id: 'energetic',
    label: 'Energetic',
    shortLabel: 'Energetic',
    tagline: 'Electric pulse & rising sparks',
    accentHex: '#EC4899',
    secondaryHex: '#38BDF8',
    glowRgba: 'rgba(236, 72, 153, 0.34)',
    bgStops: ['#15081B', '#271033', '#0B1324'],
    particleColor: '#F472B6',
  },
  dreamy: {
    id: 'dreamy',
    label: 'Dreamy',
    shortLabel: 'Dreamy',
    tagline: 'Aurora lavender & stardust',
    accentHex: '#C084FC',
    secondaryHex: '#2DD4BF',
    glowRgba: 'rgba(192, 132, 252, 0.30)',
    bgStops: ['#0D091A', '#191334', '#08181D'],
    particleColor: '#E9D5FF',
  },
  peaceful: {
    id: 'peaceful',
    label: 'Peaceful',
    shortLabel: 'Peaceful',
    tagline: 'Golden ivory aura & soft bokeh',
    accentHex: '#FDE68A',
    secondaryHex: '#34D399',
    glowRgba: 'rgba(253, 230, 138, 0.24)',
    bgStops: ['#0E110E', '#181E17', '#0A0D0B'],
    particleColor: '#FEF3C7',
  },
  adaptive: {
    id: 'adaptive',
    label: 'Adaptive',
    shortLabel: 'Adaptive',
    tagline: 'Dynamic cover palette mesh',
    accentHex: '#F43F5E',
    secondaryHex: '#A855F7',
    glowRgba: 'rgba(244, 63, 94, 0.28)',
    bgStops: ['#0D0D12', '#171722', '#0A0A0E'],
    particleColor: '#FFFFFF',
  },
};

const MOOD_KEYWORDS: Record<Exclude<MoodType, 'adaptive'>, string[]> = {
  romantic: [
    'love', 'romance', 'romantic', 'heart', 'kiss', 'forever', 'darling', 'valentine',
    'ishq', 'pyaar', 'pyar', 'mohabbat', 'dil', 'sanam', 'tum hi ho', 'kesariya',
    'raabta', 'zaalima', 'samjhawan', 'gerua', 'jeene laga hoon', 'pehli nazar',
    'tere bin', 'mera dil', 'haseen', 'jaan', 'ashiq', 'aashiqui', 'deewana',
    'shayad', 'janam', 'sajna', 'heer', 'ranjha', 'piya', 'humsafar', 'rabba',
    'tum mile', 've maahi', 'mast magan', 'soch na sake', 'khairiyat',
  ],
  sad: [
    'sad', 'cry', 'tears', 'broken', 'heartbreak', 'alone', 'lonely', 'miss you',
    'goodbye', 'pain', 'hurt', 'grief', 'empty', 'regret', 'unplugged sadness',
    'tanha', 'tanhai', 'udaas', 'judai', 'bewafa', 'channa mereya', 'agar tum saath ho',
    'aansu', 'yaad', 'dard', 'gham', 'tujhe bhula diya', 'humdard', 'phir bhi tumko',
    'kal ho naa ho', 'hamari adhuri kahani', 'bhula dena', 'tadap', 'roya', 'barbaad',
    'khamoshi', 'toota', 'shikayat', 'alvida', 'bekhayali', 'tujhe kitna chahne',
  ],
  chill: [
    'lofi', 'lo-fi', 'chill', 'slowed', 'reverb', 'midnight', 'coffee', 'rainy day',
    'sunset', 'breeze', 'vibe', 'vibes', 'unplugged', 'late night', 'acoustic chill',
    'shaam', 'subah', 'baarish', 'chai', 'safar', 'ilahi', 'kabira', 'phir le aya dil',
    'ik vaari aa', 'kinna sona', 'kasoor', 'alag aasmaan', 'anuv jain', 'prateek kuhad',
    'o sanam', 'kho gaye hum kahan', 'cold/mess', 'baarishein', 'sajni',
  ],
  energetic: [
    'party', 'dance', 'club', 'dj', 'remix', 'bass', 'edm', 'banger', 'hype',
    'workout', 'gym', 'run', 'power', 'fire', 'turn up', 'phonk', 'trap', 'rap',
    'rock', 'metal', 'electronic', 'electro', 'house', 'techno', 'anthem', 'boom',
    'bhangra', 'dhol', 'nach', 'naach', 'nacho', 'patola', 'bom diggy', 'badtameez',
    'kar gayi chull', 'kaala chashma', 'kala chashma', 'ghungroo', 'apna time aayega',
    'brown munde', 'excuses', 'softly', 'tauba tauba', 'badshah', 'honey singh',
    'diljit', 'karan aujla', 'sidhu moose wala', 'ap dhillon', 'divine', 'raftaar',
  ],
  dreamy: [
    'dream', 'dreamy', 'aurora', 'stars', 'starlight', 'moon', 'moonlight', 'galaxy',
    'float', 'ethereal', 'shoegaze', 'synth', 'synthwave', 'cosmos', 'celestial',
    'cloud', 'clouds', 'illusion', 'mirage', 'wonderland', 'neon', 'fluorescent',
    'sapna', 'sapne', 'khwab', 'khwaab', 'chand', 'chaand', 'sitara', 'aasmaan',
    'falak', 'noor', 'roshni', 'hawa', 'lehrein', 'beete lamhein', 'khabar nahi',
    'tera chehra', 'aahatein', 'parinda', 'mausam', 'cigarettes after sex', 'beach house',
    'tame impala', 'the weeknd',
  ],
  peaceful: [
    'peace', 'peaceful', 'calm', 'meditation', 'ambient', 'piano', 'flute', 'bansuri',
    'instrumental', 'classical', 'serene', 'healing', 'sleep', 'zen', 'nature', 'forest',
    'river', 'sufi', 'qawwali', 'devotional', 'mantra', 'shanti', 'sukoon', 'rahat',
    'kun faya kun', 'maula', 'khwaja', 'ardas', 'bhajan', 'aarti', 'khuda', 'rab',
    'ibadat', 'duaa', 'dua', 'nadaan parindey', 'arziyan', 'bhar do jholi',
    'a.r. rahman', 'nusrat fateh ali khan', 'ludovico einaudi', 'yiruma',
  ],
};

const ARTIST_MOOD_HINTS: Array<{ match: RegExp; mood: Exclude<MoodType, 'adaptive'> }> = [
  { match: /\b(arijit singh|atif aslam|shreya ghoshal|arman malik|jubin nautiyal|darshan raval|kk|ed sheeran|lauv)\b/i, mood: 'romantic' },
  { match: /\b(anuv jain|prateek kuhad|when chai met toast|oaff|kashish|billie eilish|joji|lany|john mayer)\b/i, mood: 'chill' },
  { match: /\b(badshah|yo yo honey singh|diljit dosanjh|karan aujla|ap dhillon|divine|raftaar|guru randhawa|dua lipa|david guetta|calvin harris|skrillex|martin garrix)\b/i, mood: 'energetic' },
  { match: /\b(cigarettes after sex|tame impala|beach house|m83|the midnight|coldplay|the 1975|lana del rey)\b/i, mood: 'dreamy' },
  { match: /\b(nusrat fateh ali khan|rahat fateh ali khan|a\.?r\.?\s*rahman|ludovico einaudi|max richter|kais|olafur arnalds)\b/i, mood: 'peaceful' },
];

export function classifyTrackMood(
  song: SongItem | null,
  lyrics?: LyricsResult | null,
): MoodType {
  if (!song) return 'adaptive';

  const artistStr = song.artists.map((a) => a.name).join(' ');
  const lyricsSample = lyrics?.lines
    ? lyrics.lines.slice(0, 18).map((l) => l.text).join(' ')
    : (lyrics?.plainLyrics ?? '').slice(0, 500);

  const haystack = `${song.title} ${artistStr} ${song.album?.name ?? ''} ${lyricsSample}`.toLowerCase();

  const scores: Record<Exclude<MoodType, 'adaptive'>, number> = {
    romantic: 0,
    sad: 0,
    chill: 0,
    energetic: 0,
    dreamy: 0,
    peaceful: 0,
  };

  for (const [mood, keywords] of Object.entries(MOOD_KEYWORDS) as Array<
    [Exclude<MoodType, 'adaptive'>, string[]]
  >) {
    for (const kw of keywords) {
      if (haystack.includes(kw)) {
        // Title matches carry stronger weight than lyric body matches
        const inTitle = song.title.toLowerCase().includes(kw);
        scores[mood] += inTitle ? 3 : 1.25;
      }
    }
  }

  for (const hint of ARTIST_MOOD_HINTS) {
    if (hint.match.test(artistStr) || hint.match.test(song.title)) {
      scores[hint.mood] += 2.2;
    }
  }

  let bestMood: Exclude<MoodType, 'adaptive'> | null = null;
  let bestScore = 0;

  for (const [mood, score] of Object.entries(scores) as Array<
    [Exclude<MoodType, 'adaptive'>, number]
  >) {
    if (score > bestScore) {
      bestScore = score;
      bestMood = mood;
    }
  }

  return bestMood && bestScore >= 1.5 ? bestMood : 'adaptive';
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function darkenHex([r, g, b]: [number, number, number], factor: number): string {
  return rgbToHex([r * factor, g * factor, b * factor]);
}

function boostVibrancy([r, g, b]: [number, number, number]): [number, number, number] {
  const avg = (r + g + b) / 3;
  const boost = 1.35;
  return [
    Math.min(255, Math.max(40, avg + (r - avg) * boost + 16)),
    Math.min(255, Math.max(40, avg + (g - avg) * boost + 16)),
    Math.min(255, Math.max(40, avg + (b - avg) * boost + 16)),
  ];
}

export interface AdaptivePalette {
  accentHex: string;
  secondaryHex: string;
  tertiaryHex: string;
  glowRgba: string;
  bgStops: [string, string, string];
}

function deterministicFallbackPalette(seed: string): AdaptivePalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const h1 = hash % 360;
  const h2 = (h1 + 48) % 360;
  const h3 = (h1 + 190) % 360;
  const hslToHex = (h: number, s: number, l: number): string => {
    const a = (s * Math.min(l, 1 - l)) / 100;
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * color)
        .toString(16)
        .padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  return {
    accentHex: hslToHex(h1, 82, 0.62),
    secondaryHex: hslToHex(h2, 76, 0.56),
    tertiaryHex: hslToHex(h3, 72, 0.52),
    glowRgba: 'rgba(56, 189, 248, 0.34)',
    bgStops: [hslToHex(h1, 45, 0.08), hslToHex(h2, 40, 0.12), hslToHex(h3, 45, 0.07)],
  };
}

function extractViaHiddenCanvas(img: HTMLImageElement): Array<[number, number, number]> | null {
  try {
    const canvas = document.createElement('canvas');
    const size = 24;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    // 3 coarse RGB buckets sorted by saturation + frequency
    const buckets = new Map<string, { r: number; g: number; b: number; count: number; score: number }>();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max < 25 || min > 235) continue;
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const sat = (max - min) / (max || 1);
      const prev = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0, score: 0 };
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count += 1;
      prev.score += 1 + sat * 2.5;
      buckets.set(key, prev);
    }
    const sorted = [...buckets.values()].sort((a, b) => b.score - a.score);
    if (sorted.length === 0) return null;
    return sorted.slice(0, 3).map((c) => [
      Math.round(c.r / c.count),
      Math.round(c.g / c.count),
      Math.round(c.b / c.count),
    ]);
  } catch {
    return null;
  }
}

export async function extractAdaptivePalette(imageUrl: string): Promise<AdaptivePalette | null> {
  if (!imageUrl || typeof window === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const timer = window.setTimeout(() => resolve(deterministicFallbackPalette(imageUrl)), 3500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvasColors = extractViaHiddenCanvas(img);
        let primaryRaw: [number, number, number];
        let secondaryRaw: [number, number, number];
        let tertiaryRaw: [number, number, number];

        if (canvasColors && canvasColors.length > 0) {
          primaryRaw = canvasColors[0];
          secondaryRaw = canvasColors[1] ?? primaryRaw;
          tertiaryRaw = canvasColors[2] ?? secondaryRaw;
        } else {
          const thief = new ColorThief();
          const palette = thief.getPalette(img, 5, 8);
          primaryRaw = palette?.[0] ?? thief.getColor(img, 8);
          secondaryRaw = palette?.[1] ?? primaryRaw;
          tertiaryRaw = palette?.[2] ?? secondaryRaw;
        }

        const vibrantPrimary = boostVibrancy(primaryRaw);
        const vibrantSecondary = boostVibrancy(secondaryRaw);
        const vibrantTertiary = boostVibrancy(tertiaryRaw);

        resolve({
          accentHex: rgbToHex(vibrantPrimary),
          secondaryHex: rgbToHex(vibrantSecondary),
          tertiaryHex: rgbToHex(vibrantTertiary),
          glowRgba: `rgba(${Math.round(vibrantPrimary[0])}, ${Math.round(vibrantPrimary[1])}, ${Math.round(vibrantPrimary[2])}, 0.34)`,
          bgStops: [
            darkenHex(primaryRaw, 0.14),
            darkenHex(secondaryRaw, 0.22),
            darkenHex(tertiaryRaw, 0.11),
          ],
        });
      } catch {
        // CORS-safe deterministic vibrant mesh fallback when pixel read is tainted
        resolve(deterministicFallbackPalette(imageUrl));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(deterministicFallbackPalette(imageUrl));
    };

    img.src = imageUrl;
  });
}

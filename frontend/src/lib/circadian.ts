import type { MoodType } from '@/lib/types';
import type { QuickMoodChipId } from '@/store/useDashboardStore';

export type CircadianPeriod = 'late_night' | 'morning' | 'daylight' | 'evening';

export interface CircadianThemeInfo {
  period: CircadianPeriod;
  label: string;
  accentHex: string;
  secondaryHex: string;
  overlayGradient: string;
  suggestedMood: MoodType;
  pillText: string | null;
  suggestedChip: QuickMoodChipId | null;
}

export function getCircadianTheme(date = new Date()): CircadianThemeInfo {
  const hour = date.getHours();

  // 23:00 - 04:59: Late Night OLED low-glare tint + chill pill
  if (hour >= 23 || hour < 5) {
    return {
      period: 'late_night',
      label: 'Late Night OLED',
      accentHex: '#818CF8',
      secondaryHex: '#4338CA',
      overlayGradient:
        'radial-gradient(circle at 50% 0%, rgba(49, 46, 129, 0.2), rgba(2, 3, 8, 0.62) 78%)',
      suggestedMood: 'chill',
      pillText: 'Late Night • OLED low glare & chill vibe',
      suggestedChip: 'late_night',
    };
  }

  // 05:00 - 10:59: Warm morning accent
  if (hour >= 5 && hour < 11) {
    return {
      period: 'morning',
      label: 'Warm Morning',
      accentHex: '#FBBF24',
      secondaryHex: '#FB923C',
      overlayGradient:
        'radial-gradient(circle at 82% 8%, rgba(251, 191, 36, 0.13), rgba(251, 146, 60, 0.05) 55%, transparent 78%)',
      suggestedMood: 'peaceful',
      pillText: null,
      suggestedChip: null,
    };
  }

  // 18:00 - 22:59: Rich evening glow
  if (hour >= 18 && hour < 23) {
    return {
      period: 'evening',
      label: 'Evening Glow',
      accentHex: '#C084FC',
      secondaryHex: '#F472B6',
      overlayGradient:
        'radial-gradient(circle at 18% 12%, rgba(192, 132, 252, 0.14), rgba(244, 114, 182, 0.06) 52%, transparent 78%)',
      suggestedMood: 'chill',
      pillText: null,
      suggestedChip: null,
    };
  }

  return {
    period: 'daylight',
    label: 'Daylight',
    accentHex: '#38BDF8',
    secondaryHex: '#818CF8',
    overlayGradient: '',
    suggestedMood: 'adaptive',
    pillText: null,
    suggestedChip: null,
  };
}

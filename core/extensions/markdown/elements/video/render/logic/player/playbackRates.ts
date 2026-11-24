export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export const formatPlaybackRate = (rate: number, language: string): string => `${rate.toLocaleString(language)}×`;

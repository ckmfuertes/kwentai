export interface ParticipantColor {
  bg: string;
  border: string;
  ink: string;
  solid: string;
}

// High-contrast soft pastel chip & avatar colors cycled deterministically by index.
const PARTICIPANT_PALETTE: readonly ParticipantColor[] = [
  { bg: "#fdeceb", border: "#f3c1bd", ink: "#942a22", solid: "#c8463a" }, // coral-rose
  { bg: "#eaf1fc", border: "#bcd1f2", ink: "#1e4b8a", solid: "#3169b8" }, // slate-blue
  { bg: "#fdf3e3", border: "#efd09c", ink: "#8a5308", solid: "#c47d17" }, // amber-ochre
  { bg: "#e8f4ef", border: "#b3dac9", ink: "#165c45", solid: "#1f7a5c" }, // pine-mint
  { bg: "#f6eaf5", border: "#dfbde0", ink: "#732c75", solid: "#9a459c" }, // plum
  { bg: "#e7f3f2", border: "#b1dad7", ink: "#145954", solid: "#1d7a73" }, // teal
  { bg: "#f2efe9", border: "#d8d1c5", ink: "#574c3e", solid: "#7a6c5b" }, // warm-stone
];

export function getParticipantColor(index: number): ParticipantColor {
  const safeIndex = Math.abs(index) % PARTICIPANT_PALETTE.length;
  return PARTICIPANT_PALETTE[safeIndex];
}

export function getParticipantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function cleanDisplayTitle(title: string): string {
  return title.replace(/\s*\u2014\s*/g, ", ");
}

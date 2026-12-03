export const OPPONENT_COLORS = ["#ef4444", "#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899", "#64748b"];
export const YOU_FALLBACK_COLOR = "#AA66CC";

export function validColor(color: string | undefined): color is string {
  return Boolean(color && /^#[0-9a-fA-F]{6}$/.test(color));
}


export const OPPONENT_COLORS = ["#ef4444", "#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899", "#64748b"];
export const YOU_FALLBACK_COLOR = "#AA66CC";

export function validColor(color: string | undefined): color is string {
  return Boolean(color && /^#[0-9a-fA-F]{6}$/.test(color));
}

export function colorName(color: string): string {
  const normalized = validColor(color) ? color.slice(1) : "AA66CC";
  const red = parseInt(normalized.slice(0, 2), 16) / 255;
  const green = parseInt(normalized.slice(2, 4), 16) / 255;
  const blue = parseInt(normalized.slice(4, 6), 16) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1));

  if (saturation < 0.12) {
    if (lightness < 0.2) return "black";
    if (lightness > 0.85) return "white";
    return "grey";
  }

  let hue = 0;
  if (max === red) hue = 60 * (((green - blue) / (max - min)) % 6);
  else if (max === green) hue = 60 * ((blue - red) / (max - min) + 2);
  else hue = 60 * ((red - green) / (max - min) + 4);
  if (hue < 0) hue += 360;

  if (hue < 15 || hue >= 345) return "red";
  if (hue < 45) return "orange";
  if (hue < 70) return "yellow";
  if (hue < 160) return "green";
  if (hue < 190) return "teal";
  if (hue < 220) return "cyan";
  if (hue < 260) return "blue";
  if (hue < 295) return "purple";
  if (hue < 325) return "magenta";
  return "pink";
}

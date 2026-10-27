export function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(1)}km`;
}

export function formatMinutes(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}
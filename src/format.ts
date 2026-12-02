// Numeri all'italiana: kg sotto la tonnellata, poi tonnellate con mila / mln / mld …
const UNITS = ['', 'mila', 'mln', 'mld', 'bln', 'bld', 'trl', 'trd', 'qdl'];
const it1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const it2 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });

export function fmtNum(n: number): string {
  if (!isFinite(n)) return '∞';
  if (n < 1000) return n < 10 ? it1.format(n) : String(Math.floor(n));
  let u = 0;
  while (n >= 1000 && u < UNITS.length - 1) {
    n /= 1000;
    u++;
  }
  return `${n < 10 ? it2.format(n) : n < 100 ? it1.format(n) : Math.floor(n)} ${UNITS[u]}`;
}

export function fmtKg(kg: number): string {
  if (kg > 0 && kg < 1) return `${Math.max(1, Math.round(kg * 1000))} g`;
  if (kg < 1000) return `${kg < 10 ? it1.format(kg) : Math.floor(kg)} kg`;
  return `${fmtNum(kg / 1000)} t`;
}

export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.round(sec));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d) return `${d} g ${h} h`;
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min`;
  return `${sec} s`;
}

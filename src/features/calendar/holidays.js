// Polskie święta ustawowe (dni wolne od pracy). Liczone z daty, więc nie trzeba ich wpisywać ani aktualizować.

// Niedziela Wielkanocna (kalendarz gregoriański, algorytm „anonimowy”).
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

const DAY = 24 * 60 * 60 * 1000;
const isoDate = (time) => new Date(time).toISOString().slice(0, 10);
const cache = new Map();

// Wszystkie święta roku: "RRRR-MM-DD" -> nazwa.
function holidaysOf(year) {
  if (cache.has(year)) return cache.get(year);
  const easter = easterSunday(year);
  const fixed = (month, day) => `${year}-${month}-${day}`;
  const list = new Map([
    [fixed('01', '01'), 'Nowy Rok'],
    [fixed('01', '06'), 'Trzech Króli'],
    [isoDate(easter), 'Wielkanoc'],
    [isoDate(easter + DAY), 'Poniedziałek Wielkanocny'],
    [fixed('05', '01'), 'Święto Pracy'],
    [fixed('05', '03'), 'Święto Konstytucji 3 Maja'],
    [isoDate(easter + 49 * DAY), 'Zielone Świątki'],
    [isoDate(easter + 60 * DAY), 'Boże Ciało'],
    [fixed('08', '15'), 'Wniebowzięcie NMP'],
    [fixed('11', '01'), 'Wszystkich Świętych'],
    [fixed('11', '11'), 'Święto Niepodległości'],
    [fixed('12', '25'), 'Boże Narodzenie'],
    [fixed('12', '26'), 'Drugi dzień Świąt']
  ]);
  // Wigilia jest dniem wolnym od 2025 roku.
  if (year >= 2025) list.set(fixed('12', '24'), 'Wigilia');
  cache.set(year, list);
  return list;
}

// Nazwa święta w dniu "RRRR-MM-DD" albo null w zwykły dzień.
export function polishHoliday(dateKey) {
  const year = Number(String(dateKey ?? '').slice(0, 4));
  if (!Number.isInteger(year) || year < 1900) return null;
  return holidaysOf(year).get(String(dateKey).slice(0, 10)) ?? null;
}

export const TODAY_ISO = new Date().toISOString().split('T')[0];

export const INTER_CITY_LOCATIONS = [
  'Abbottabad (Mandian)',
  'Abbottabad (Fawara Chowk)',
  'Gami Adda (Havelian)',
  'Islamabad (Zero Point)',
  'Islamabad (Faizabad)',
  'Islamabad (G-11 Markaz)',
  'Rawalpindi (Saddar)',
  'Lahore (Thokar Niaz Baig)',
  'Lahore (Kalma Chowk)',
  'Peshawar (Hayatabad)',
  'Wah Cantt (Basti)',
  'Murree (Jhika Gali)',
  'Multan (Chungi No. 9)',
];

export const INTRA_CITY_LOCATIONS = [
  'Alipur Farash',
  'Khanna Pul',
  'Faizabad Interchange',
  'NUTECH University (I-12)',
  'NUST H-12 (Gate 2)',
  'G-11 Markaz',
  'Blue Area (Jinnah Ave)',
  'F-10 Markaz',
  'Bahria Town Phase 7',
  'Gulberg Greens',
  'Saddar Metro Station',
  'COMSATS Chak Shahzad',
];

export const POPULAR_ROUTES = {
  inter_city: [
    { from: 'Abbottabad (Mandian)', to: 'Islamabad (Zero Point)', fare: 'PKR 850' },
    { from: 'Islamabad (Faizabad)', to: 'Lahore (Kalma Chowk)', fare: 'PKR 1,900' },
    { from: 'Wah Cantt (Basti)', to: 'Islamabad (G-11 Markaz)', fare: 'PKR 350' },
  ],
  intra_city: [
    { from: 'Alipur Farash', to: 'NUTECH University (I-12)', fare: 'PKR 250' },
    { from: 'Bahria Town Phase 7', to: 'Blue Area (Jinnah Ave)', fare: 'PKR 300' },
    { from: 'Khanna Pul', to: 'NUST H-12 (Gate 2)', fare: 'PKR 220' },
  ],
};

export const LOCATION_COORDS_PK: Record<string, { lat: number; lng: number }> = {
  'Alipur Farash': { lat: 33.6584, lng: 73.1763 },
  'Khanna Pul': { lat: 33.6352, lng: 73.1121 },
  'Faizabad Interchange': { lat: 33.6626, lng: 73.0811 },
  'Islamabad (Faizabad)': { lat: 33.6626, lng: 73.0811 },
  'NUTECH University (I-12)': { lat: 33.6214, lng: 72.9765 },
  'NUST H-12 (Gate 2)': { lat: 33.6424, lng: 72.9901 },
  'G-11 Markaz': { lat: 33.6691, lng: 72.9985 },
  'Islamabad (G-11 Markaz)': { lat: 33.6691, lng: 72.9985 },
  'G-9 Markaz': { lat: 33.6889, lng: 73.0315 },
  'F-10 Markaz': { lat: 33.6968, lng: 73.0112 },
  'Blue Area (Jinnah Ave)': { lat: 33.7133, lng: 73.0616 },
  'Islamabad (Zero Point)': { lat: 33.6938, lng: 73.0652 },
  'Zero Point': { lat: 33.6938, lng: 73.0652 },
  'Bahria Town Phase 7': { lat: 33.5233, lng: 73.0956 },
  'PWD / Korang Road': { lat: 33.5718, lng: 73.1444 },
  'Gulberg Greens': { lat: 33.6061, lng: 73.1538 },
  'Saddar Metro Station': { lat: 33.5974, lng: 73.0518 },
  'Rawalpindi (Saddar)': { lat: 33.5974, lng: 73.0518 },
  'COMSATS Chak Shahzad': { lat: 33.6518, lng: 73.1566 },
  'Rawal Dam Chowk': { lat: 33.6944, lng: 73.1128 },
  'IJP Road / Sector I-10': { lat: 33.6481, lng: 73.0354 },
  'Abbottabad (Mandian)': { lat: 34.1987, lng: 73.2412 },
  'Abbottabad (Fawara Chowk)': { lat: 34.1495, lng: 73.2194 },
  'Havelian Interchange': { lat: 34.0548, lng: 73.1449 },
  'Gami Adda (Havelian)': { lat: 34.0522, lng: 73.1541 },
  'Taxila / Brahma Bahtar': { lat: 33.7587, lng: 72.7393 },
  'Taxila Bypass': { lat: 33.7458, lng: 72.7995 },
  'Chakri Interchange (M-2)': { lat: 33.3075, lng: 72.7736 },
  'Kallar Kahar Rest Area': { lat: 32.7779, lng: 72.7077 },
  'Lahore (Thokar Niaz Baig)': { lat: 31.4714, lng: 74.2423 },
  'Lahore (Kalma Chowk)': { lat: 31.5038, lng: 74.3316 },
  'Peshawar (Hayatabad)': { lat: 33.9912, lng: 71.4342 },
  'Wah Cantt (Basti)': { lat: 33.7715, lng: 72.7511 },
  'Murree (Jhika Gali)': { lat: 33.9144, lng: 73.3976 },
  'Multan (Chungi No. 9)': { lat: 30.2096, lng: 71.4728 },
};

export function resolveLocationCoords(
  label: string,
  fallback: { lat: number; lng: number } = { lat: 33.6844, lng: 73.0479 }
): { lat: number; lng: number } {
  const exact = LOCATION_COORDS_PK[label];
  if (exact) return exact;
  const lower = label.toLowerCase();
  for (const [k, v] of Object.entries(LOCATION_COORDS_PK)) {
    if (lower.includes(k.toLowerCase()) || k.toLowerCase().includes(lower)) {
      return v;
    }
  }
  return fallback;
}

// Watch catalogue. All dimensions in millimetres (approximate published specs).
//   diameter   – case width across 3–9 o'clock (excluding crown). For rectangular cases: width.
//   length     – rectangular cases only: case height across 12–6 (excl. lugs).
//   lugToLug   – tip-to-tip length across 12–6. This is the number that decides fit.
//   thickness  – case height including crystal.
//   lugWidth   – strap width at the lugs.
export const WATCHES = [
  {
    id: 'sub-41', name: 'Rolex Submariner 41 (124060)', shape: 'round',
    diameter: 41, lugToLug: 48, thickness: 12.5, lugWidth: 21,
    caseColor: 'steel', dial: '#111214', bezel: '#141518', bezelStyle: 'dive', strap: 'bracelet', indices: 'dots',
  },
  {
    id: 'speedy', name: 'Omega Speedmaster Moonwatch 42', shape: 'round',
    diameter: 42, lugToLug: 47.5, thickness: 13.2, lugWidth: 20,
    caseColor: 'steel', dial: '#16171a', bezel: '#0f0f10', bezelStyle: 'tachy', strap: 'bracelet', indices: 'batons', subdials: 3,
  },
  {
    id: 'bb58', name: 'Tudor Black Bay 58 (39mm)', shape: 'round',
    diameter: 39, lugToLug: 47.6, thickness: 11.9, lugWidth: 20,
    caseColor: 'steel', dial: '#1b1b1d', bezel: '#5a1b1f', bezelStyle: 'dive', strap: 'leather', strapColor: '#6b4428', indices: 'dots',
  },
  {
    id: 'skx', name: 'Seiko SKX007 42.5', shape: 'round',
    diameter: 42.5, lugToLug: 46, thickness: 13.25, lugWidth: 22,
    caseColor: 'steel', dial: '#141517', bezel: '#111', bezelStyle: 'dive', strap: 'rubber', strapColor: '#1a1a1a', indices: 'dots',
  },
  {
    id: 'gs-sbga211', name: 'Grand Seiko Snowflake 41 (SBGA211)', shape: 'round',
    diameter: 41, lugToLug: 49, thickness: 12.5, lugWidth: 20,
    caseColor: 'titanium', dial: '#eef0f2', bezel: null, strap: 'bracelet', indices: 'batons',
  },
  {
    id: 'dj36', name: 'Rolex Datejust 36', shape: 'round',
    diameter: 36, lugToLug: 43, thickness: 11.7, lugWidth: 20,
    caseColor: 'steel', dial: '#2b4a7a', bezel: '#d9d9d9', bezelStyle: 'fluted', strap: 'bracelet', indices: 'batons',
  },
  {
    id: 'khaki38', name: 'Hamilton Khaki Field Mechanical 38', shape: 'round',
    diameter: 38, lugToLug: 47, thickness: 9.5, lugWidth: 20,
    caseColor: 'steel', dial: '#2f3a2a', bezel: null, strap: 'leather', strapColor: '#8a5a32', indices: 'numerals',
  },
  {
    id: 'prx40', name: 'Tissot PRX 40', shape: 'round',
    diameter: 40, lugToLug: 39.5, thickness: 10.4, lugWidth: 26, integrated: true,
    caseColor: 'steel', dial: '#1f3d6b', bezel: '#d4d4d4', bezelStyle: 'plain', strap: 'bracelet', indices: 'batons',
  },
  {
    id: 'pam44', name: 'Panerai Luminor 44', shape: 'round',
    diameter: 44, lugToLug: 52, thickness: 15.6, lugWidth: 24,
    caseColor: 'steel', dial: '#141414', bezel: '#cfcfcf', bezelStyle: 'plain', strap: 'leather', strapColor: '#5a3a22', indices: 'numerals',
  },
  {
    id: 'bb54', name: 'Tudor Black Bay 54 Black (37mm)', shape: 'round',
    diameter: 37, lugToLug: 46, thickness: 11.24, lugWidth: 20,
    caseColor: 'steel', dial: '#141416', bezel: '#151517', bezelStyle: 'dive', strap: 'bracelet', indices: 'dots',
  },
  {
    id: 'pelagos39', name: 'Tudor Pelagos 39', shape: 'round',
    diameter: 39, lugToLug: 47, thickness: 11.8, lugWidth: 21,
    caseColor: 'titanium', dial: '#121314', bezel: '#141516', bezelStyle: 'dive', strap: 'bracelet', indices: 'dots',
  },
  {
    id: 'sinn556i', name: 'Sinn 556 I', shape: 'round',
    diameter: 38.5, lugToLug: 45.5, thickness: 11, lugWidth: 20,
    caseColor: 'steel', dial: '#131415', bezel: null, strap: 'bracelet', indices: 'batons',
  },
  {
    id: 'gmt-batman', name: 'Rolex GMT-Master II "Batman" (126710BLNR)', shape: 'round',
    diameter: 40, lugToLug: 48, thickness: 12.1, lugWidth: 20,
    caseColor: 'steel', dial: '#111214', bezel: '#1d3f8f', bezel2: '#121314', bezelStyle: 'gmt', strap: 'bracelet', indices: 'dots', gmtHand: '#2f9e5b',
  },
  {
    id: 'ranger36', name: 'Tudor Ranger 36 Beige (Dune White)', shape: 'round',
    diameter: 36, lugToLug: 44, thickness: 11, lugWidth: 19,
    caseColor: 'steel', dial: '#c9b48c', bezel: null, strap: 'bracelet', indices: 'explorer',
  },
  {
    id: 'c63-gmt-white', name: 'Christopher Ward C63 Sealander GMT 39 White', shape: 'round',
    diameter: 39, lugToLug: 45.8, thickness: 11.85, lugWidth: 20,
    caseColor: 'steel', dial: '#f1f1ee', bezel: null, strap: 'bracelet', indices: 'batons', gmtHand: '#e5702a',
  },
  {
    id: 'casio-f91w', name: 'Casio F-91W', shape: 'rect',
    diameter: 35.2, length: 30, lugToLug: 38.2, thickness: 8.5, lugWidth: 18,
    caseColor: 'black', dial: '#a9b39a', bezel: null, strap: 'rubber', strapColor: '#1b1b1b', indices: 'digital',
  },
  {
    id: 'tank', name: 'Cartier Tank Must (large)', shape: 'rect',
    diameter: 25.5, length: 33.7, lugToLug: 33.7, thickness: 6.6, lugWidth: 20,
    caseColor: 'steel', dial: '#f3efe6', bezel: null, strap: 'leather', strapColor: '#151515', indices: 'roman',
  },
  {
    id: 'aw45', name: 'Apple Watch 45mm', shape: 'rect',
    diameter: 38, length: 45, lugToLug: 45, thickness: 10.7, lugWidth: 22, integrated: true,
    caseColor: 'black', dial: '#000000', bezel: null, strap: 'rubber', strapColor: '#2a2d33', indices: 'smart',
  },
];

export const CUSTOM_DEFAULT = {
  id: 'custom', name: 'Custom…', shape: 'round',
  diameter: 40, lugToLug: 47, thickness: 12, lugWidth: 20,
  caseColor: 'steel', dial: '#1a1c20', bezel: null, strap: 'leather', strapColor: '#5b3a24', indices: 'batons',
};

export const CASE_MATERIALS = {
  steel: { color: 0xc9cdd3, metalness: 1.0, roughness: 0.2 },
  titanium: { color: 0xb9bcc0, metalness: 1.0, roughness: 0.35 },
  gold: { color: 0xe3b866, metalness: 1.0, roughness: 0.25 },
  black: { color: 0x1e1f22, metalness: 0.2, roughness: 0.55 },
};

/* Live data: Open-Meteo (weather + air quality) and INGV (earthquakes).
   All are public, key-less and send CORS headers. Nothing is requested until a visitor opens one of
   the live pages (3xx). If a request fails, the saved snapshot in data/snapshot.js is shown, and
   the page says so. */
(function (g) {
  'use strict';
  const TT = g.TT, L = (TT.live = { data: {} });

  // The places shown on the weather and air pages, in this order. Milano comes first (the page opens on it).
  const CITIES = [
    { n: 'Milano', lat: 45.4642, lon: 9.19 }, { n: 'Assisi', lat: 43.0707, lon: 12.6196 },
    { n: 'Oppido Lucano', lat: 40.7667, lon: 16.0 }, { n: 'Bari', lat: 41.1171, lon: 16.8719 },
    { n: 'Perugia', lat: 43.1107, lon: 12.3908 }, { n: 'Foligno', lat: 42.9533, lon: 12.7032 },
  ];
  const lats = () => CITIES.map((c) => c.lat).join(','), lons = () => CITIES.map((c) => c.lon).join(',');
  // A saved snapshot holds one answer per place it was taken for. Pair them with CITIES by position on the map
  // (Open-Meteo snaps coordinates to its grid), so changing the list never mislabels a city. null = no data yet.
  L.matchCities = (raws) => CITIES.map((c) => {
    let best = null, bd = 0.15;
    for (const x of Array.isArray(raws) ? raws : []) {
      if (!x || typeof x.latitude !== 'number') continue;
      const d = Math.max(Math.abs(x.latitude - c.lat), Math.abs(x.longitude - c.lon));
      if (d <= bd) { bd = d; best = x; }
    }
    return best;
  });
  L.CITIES = CITIES;
  const TTL = 10 * 60 * 1000;
  const iso = (d) => d.toISOString().slice(0, 19);

  const SOURCES = {
    wx: {
      urls: () => [
        'https://api.open-meteo.com/v1/forecast?latitude=' + lats() + '&longitude=' + lons() +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,is_day' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=Europe%2FRome&forecast_days=5&wind_speed_unit=kmh',
      ],
      snap: (s) => [L.matchCities(s.cities)],
      parse: ([j]) => {
        const arr = Array.isArray(j) ? j : [j];
        return CITIES.map((c, i) => {
          const x = arr[i];
          if (!x || !x.current) return { name: c.n, none: true };
          return {
            name: c.n,
            time: x.current.time, t: x.current.temperature_2m, feels: x.current.apparent_temperature, rh: x.current.relative_humidity_2m,
            precip: x.current.precipitation, code: x.current.weather_code, wind: x.current.wind_speed_10m, wdir: x.current.wind_direction_10m,
            press: x.current.pressure_msl, day: x.current.is_day === 1,
            days: x.daily.time.map((d, k) => ({
              d, code: x.daily.weather_code[k], max: x.daily.temperature_2m_max[k], min: x.daily.temperature_2m_min[k],
              pop: x.daily.precipitation_probability_max[k], rise: x.daily.sunrise[k], set: x.daily.sunset[k],
            })),
          };
        });
      },
    },
    aq: {
      // Every place: current values, the next 24 hours of the index, and pollen. Two requests for the whole list.
      urls: () => [
        'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lats() + '&longitude=' + lons() +
        '&current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide&hourly=european_aqi&timezone=Europe%2FRome&forecast_hours=24',
        'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lats() + '&longitude=' + lons() +
        '&current=alder_pollen,birch_pollen,grass_pollen,olive_pollen,ragweed_pollen,mugwort_pollen&timezone=Europe%2FRome',
      ],
      snap: (s) => [L.matchCities(s.aircities), L.matchCities(s.pollencities)],
      parse: ([a, p]) => CITIES.map((city, i) => {
        const x = Array.isArray(a) ? a[i] : a, y = Array.isArray(p) ? p[i] : p;
        if (!x || !x.current) return { name: city.n, none: true };
        const cur = x.current;
        return {
          name: city.n, time: cur.time, eaqi: cur.european_aqi, pm10: cur.pm10, pm25: cur.pm2_5, no2: cur.nitrogen_dioxide,
          o3: cur.ozone, so2: cur.sulphur_dioxide, co: cur.carbon_monoxide,
          hourly: ((x.hourly && x.hourly.time) || []).map((t, k) => ({ t, v: x.hourly.european_aqi[k] })),
          pollen: y && y.current ? Object.entries(y.current).filter(([k]) => /_pollen$/.test(k)).map(([k, v]) => ({ k: k.replace('_pollen', ''), v })) : null,
        };
      }),
    },
    quakes: {
      urls: () => ['https://webservices.ingv.it/fdsnws/event/1/query?format=geojson&minmag=2.5&orderby=time&limit=40&starttime=' + iso(new Date(Date.now() - 7 * 864e5))],
      snap: (s) => [s.quakes],
      parse: ([j]) => j.features.map((f) => ({
        t: new Date(f.properties.time + 'Z'), mag: f.properties.mag, place: f.properties.place, depth: f.geometry.coordinates[2],
      })),
    },
  };

  L.SOURCES = SOURCES;                                   // also read by scripts/sync-snapshot.mjs

  const fetchJSON = (url) => {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => ctl && ctl.abort(), 9000);
    return fetch(url, ctl ? { signal: ctl.signal } : undefined).then((r) => { clearTimeout(timer); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  };

  /* State for a source: { state: 'loading' | 'ok' | 'snap', model, at (Date), snapAt } */
  L.get = (key) => L.data[key] || { state: 'idle' };

  L.ensure = function (key) {
    const cur = L.data[key], src = SOURCES[key];
    if (!src) return { state: 'idle' };
    if (cur && (cur.state === 'loading' || (cur.state === 'ok' && Date.now() - cur.at < TTL))) return cur;
    if (cur && cur.state === 'snap' && Date.now() - cur.at < 60000) return cur;       // do not hammer after a failure
    // fresh copy kept in localStorage from an earlier visit
    try {
      const raw = JSON.parse(localStorage.getItem('tt.live2.' + key) || 'null');
      if (raw && Date.now() - raw.at < TTL) { return (L.data[key] = { state: 'ok', model: src.parse(raw.raws), at: raw.at, cached: true }); }
    } catch (e) { /* ignore */ }
    const entry = (L.data[key] = { state: 'loading', model: cur && cur.model, at: cur ? cur.at : 0 });
    Promise.all(src.urls().map(fetchJSON)).then((raws) => {
      const model = src.parse(raws);
      L.data[key] = { state: 'ok', model, at: Date.now() };
      try { localStorage.setItem('tt.live2.' + key, JSON.stringify({ at: Date.now(), raws })); } catch (e) { /* ignore */ }
    }).catch((err) => {
      const S = g.SNAPSHOT;
      if (S) {
        try { L.data[key] = { state: 'snap', model: src.parse(src.snap(S)), at: Date.now(), snapAt: new Date((S.when && S.when[key]) || S.at), err: String(err && err.message || err) }; return; } catch (e) { /* fall through */ }
      }
      L.data[key] = { state: 'err', at: Date.now(), err: String(err && err.message || err) };
    }).then(() => {
      const def = TT.pages.get(TT.state.page);
      if (def && def.live && [].concat(def.live).includes(key)) TT.render();
    });
    return entry;
  };

  /* --------- helpers used by the live pages --------- */
  // WMO weather code -> short label + colour role
  L.wmo = function (code) {
    const t = [
      [[0], 'CLEAR', 'head'], [[1], 'MAINLY CLEAR', 'head'], [[2], 'PART CLOUDY', 'ink'], [[3], 'OVERCAST', 'ink'],
      [[45, 48], 'FOG', 'dim'], [[51, 53, 55, 56, 57], 'DRIZZLE', 'cool'], [[61, 63, 65, 66, 67], 'RAIN', 'cool'],
      [[71, 73, 75, 77, 85, 86], 'SNOW', 'ink'], [[80, 81, 82], 'SHOWERS', 'cool'], [[95, 96, 99], 'THUNDERSTORM', 'bad'],
    ];
    for (const [codes, txt, role] of t) if (codes.includes(code)) return { txt, role };
    return { txt: 'n/a', role: 'dim' };
  };
  L.compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg % 360) / 45)) % 8];
  // European Air Quality Index bands (EEA)
  L.eaqi = function (v) {
    const b = [[20, 'GOOD', 'good'], [40, 'FAIR', 'good'], [60, 'MODERATE', 'warn'], [80, 'POOR', 'bad'], [100, 'VERY POOR', 'bad'], [Infinity, 'EXTREMELY POOR', 'bad']];
    for (const [max, txt, role] of b) if (v <= max) return { txt, role };
    return { txt: 'n/a', role: 'dim' };
  };

  /* --------- sun and moon, computed locally (no network) --------- */
  // sunrise / sunset, standard almanac algorithm; returns minutes since 00:00 UTC or null (polar)
  L.sunTimes = function (date, lat, lon) {
    const rad = Math.PI / 180, y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
    const N = Math.floor(275 * m / 9) - Math.floor((m + 9) / 12) * (1 + Math.floor((y - 4 * Math.floor(y / 4) + 2) / 3)) + d - 30;
    const calc = (rise) => {
      const lh = lon / 15, t = N + ((rise ? 6 : 18) - lh) / 24, M = 0.9856 * t - 3.289;
      let Ls = M + 1.916 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 282.634; Ls = ((Ls % 360) + 360) % 360;
      let RA = Math.atan(0.91764 * Math.tan(Ls * rad)) / rad; RA = ((RA % 360) + 360) % 360;
      RA += Math.floor(Ls / 90) * 90 - Math.floor(RA / 90) * 90; RA /= 15;
      const sinDec = 0.39782 * Math.sin(Ls * rad), cosDec = Math.cos(Math.asin(sinDec));
      const cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(lat * rad)) / (cosDec * Math.cos(lat * rad));
      if (cosH > 1 || cosH < -1) return null;
      const H = (rise ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad) / 15;
      let UT = H + RA - 0.06571 * t - 6.622 - lh; UT = ((UT % 24) + 24) % 24;
      return UT * 60;
    };
    return { rise: calc(true), set: calc(false) };
  };
  // The moon: Sun-Moon elongation from the low-precision series of the Astronomical Almanac (about 0.3 degrees, so the
  // phase times are good to an hour or so). phase 0..1: 0 new, .25 first quarter, .5 full, .75 last quarter.
  const RAD = Math.PI / 180, SYN = 29.530588853;
  const elongation = (date) => {
    const T = (date.getTime() / 864e5 + 2440587.5 - 2451545) / 36525, sn = (x) => Math.sin(x * RAD);
    const g = 357.528 + 35999.05 * T, sun = 280.46 + 36000.77 * T + 1.915 * sn(g) + 0.02 * sn(2 * g);
    const moon = 218.32 + 481267.881 * T + 6.29 * sn(135 + 477198.87 * T) - 1.27 * sn(259.3 - 413335.36 * T) + 0.66 * sn(235.7 + 890534.22 * T) +
      0.21 * sn(269.9 + 954397.74 * T) - 0.19 * sn(357.5 + 35999.05 * T) - 0.11 * sn(186.5 + 966404.03 * T);
    return (((moon - sun) % 360) + 360) % 360;
  };
  L.moon = function (date) {
    const e = elongation(date), phase = e / 360;
    return { elong: e, age: phase * SYN, phase, illum: (1 - Math.cos(e * RAD)) / 2, SYN };
  };
  // the next time the moon reaches a phase (0 new, 90 first quarter, 180 full, 270 last quarter), as a Date
  L.nextPhase = function (date, deg) {
    const d = (t) => ((((elongation(new Date(t)) - deg) % 360) + 540) % 360) - 180;       // < 0 before the phase, >= 0 after it
    let t0 = date.getTime(), t1 = t0;
    for (let i = 0; i < 40 * 4; i++) {
      t1 = t0 + 6 * 36e5;
      if (d(t0) < 0 && d(t1) >= 0) break;
      t0 = t1;
    }
    for (let i = 0; i < 24; i++) { const m = (t0 + t1) / 2; if (d(m) < 0) t0 = m; else t1 = m; }
    return new Date(t1);
  };
})(window);

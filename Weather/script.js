/* ==========================================================================
   SkyWise Weather — Application Logic (Vanilla JavaScript)
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'skywise_weather_state_v3';

  const DEFAULT_CITY = {
    name: 'New Delhi',
    country: 'IN',
    lat: 28.6139,
    lon: 77.209
  };

  const DEFAULT_SAVED_CITIES = [
    DEFAULT_CITY,
    { name: 'London', country: 'GB', lat: 51.5074, lon: -0.1278 },
    { name: 'Tokyo', country: 'JP', lat: 35.6762, lon: 139.6503 },
    { name: 'New York', country: 'US', lat: 40.7128, lon: -74.006 }
  ];

  const DEFAULT_SETTINGS = {
    tempUnit: 'C',
    windUnit: 'kmh',
    timeFormat: '12h',
    theme: 'rainy-city',
    autoRefreshMs: 0,
    apiProvider: 'openweathermap',
    openWeatherApiKey: '505c64d520965955cdc904fa1e59bd95'
  };

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    currentCity: { ...DEFAULT_CITY },
    savedCities: [...DEFAULT_SAVED_CITIES],
    recentCities: [],
    weather: null,
    owmStatusNote: '',
    activeSection: 'home',
    forecastTab: 'hourly',
    mapLayer: 'precipitation',
    mapZoom: 6,
    isLoading: false,
    lastFetchFn: null,
    autoRefreshTimerId: null,
    clockTimerId: null,
    searchDebounceId: null,
    activeAbortController: null
  };

  // Cached DOM references
  const dom = {};

  function cacheDom() {
    const ids = [
      'sidebar', 'sidebar-backdrop', 'mobile-menu-btn', 'mobile-close-btn',
      'sidebar-api-label', 'search-form', 'city-search-input', 'search-submit-btn',
      'search-suggestions', 'detect-location-btn', 'refresh-weather-btn',
      'unit-c-btn', 'unit-f-btn', 'status-banner', 'status-banner-icon',
      'status-banner-text', 'status-banner-retry', 'status-banner-close',
      'loading-bar', 'location-dropdown-btn', 'current-city-name',
      'current-country-badge', 'saved-cities-popover', 'toggle-save-city-btn',
      'popover-city-list', 'hero-save-city-btn', 'current-temp',
      'current-condition', 'current-feels-like', 'current-humidity',
      'current-wind', 'current-date', 'current-time', 'hero-weather-icon',
      'hourly-strip', 'daily-strip', 'hourly-see-more-btn', 'daily-see-more-btn',
      'last-updated-text', 'detail-uv', 'detail-uv-sub', 'detail-pressure',
      'detail-pressure-sub', 'detail-visibility', 'detail-visibility-sub',
      'detail-dewpoint', 'detail-sunrise', 'detail-sunset', 'detail-clouds',
      'detail-precip', 'detail-precip-sub', 'forecast-location-subtitle',
      'forecast-tab-hourly', 'forecast-tab-daily', 'forecast-hourly-panel',
      'forecast-daily-panel', 'extended-hourly-list', 'extended-daily-list',
      'maps-location-subtitle', 'map-coords-pill', 'map-layer-status',
      'map-zoom-out-btn', 'map-zoom-in-btn', 'map-zoom-label',
      'map-recenter-btn', 'map-viewport', 'map-tiles-grid',
      'map-radar-canvas', 'map-marker-label', 'map-legend-title',
      'map-legend-scale', 'reset-settings-btn', 'theme-options',
      'setting-temp-unit', 'setting-wind-unit', 'setting-time-format',
      'setting-auto-refresh', 'setting-api-provider', 'settings-api-badge',
      'api-key-form', 'api-key-input', 'toggle-api-key-vis',
      'save-api-key-btn', 'test-api-key-btn', 'clear-api-key-btn',
      'api-feedback-msg', 'settings-save-current-btn', 'settings-saved-cities'
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
    dom.navItems = Array.from(document.querySelectorAll('.nav-item[data-section]'));
    dom.sections = Array.from(document.querySelectorAll('.dashboard-section'));
    dom.forecastTabBtns = Array.from(document.querySelectorAll('[data-forecast-tab]'));
    dom.mapLayerBtns = Array.from(document.querySelectorAll('[data-map-layer]'));
    dom.themeChips = Array.from(document.querySelectorAll('[data-theme-choice]'));
  }

  /* ========================================================================
     Persistence
     ======================================================================== */

  function loadPersistedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.settings) {
        state.settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
      }
      if (parsed.currentCity && typeof parsed.currentCity.lat === 'number') {
        state.currentCity = parsed.currentCity;
      }
      if (Array.isArray(parsed.savedCities) && parsed.savedCities.length) {
        state.savedCities = parsed.savedCities;
      }
      if (Array.isArray(parsed.recentCities)) {
        state.recentCities = parsed.recentCities;
      }
    } catch {
      // Ignore malformed storage and use defaults
    }
  }

  function savePersistedState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          settings: state.settings,
          currentCity: state.currentCity,
          savedCities: state.savedCities,
          recentCities: state.recentCities
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  /* ========================================================================
     Formatting & Conversion Helpers
     ======================================================================== */

  function formatTemp(celsius, withUnit = true) {
    if (celsius === null || celsius === undefined || Number.isNaN(celsius)) {
      return withUnit ? `--°${state.settings.tempUnit}` : '--';
    }
    const val = state.settings.tempUnit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
    const rounded = Math.round(val);
    return withUnit ? `${rounded}°${state.settings.tempUnit}` : `${rounded}°`;
  }

  function formatWind(kmh) {
    if (kmh === null || kmh === undefined || Number.isNaN(kmh)) return '-- km/h';
    switch (state.settings.windUnit) {
      case 'mph':
        return `${Math.round(kmh * 0.621371)} mph`;
      case 'ms':
        return `${(kmh / 3.6).toFixed(1)} m/s`;
      default:
        return `${Math.round(kmh)} km/h`;
    }
  }

  function formatTimeFromIso(isoStr, timeZone) {
    if (!isoStr) return '--:--';
    const date = new Date(isoStr);
    if (Number.isNaN(date.getTime())) return '--:--';
    try {
      return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: state.settings.timeFormat === '12h',
        ...(timeZone ? { timeZone } : {})
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: state.settings.timeFormat === '12h'
      }).format(date);
    }
  }

  function formatHourLabel(isoStr, timeZone) {
    if (!isoStr) return '--';
    const date = new Date(isoStr);
    if (Number.isNaN(date.getTime())) return '--';
    try {
      return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: state.settings.timeFormat === '24h' ? '2-digit' : undefined,
        hour12: state.settings.timeFormat === '12h',
        ...(timeZone ? { timeZone } : {})
      }).format(date);
    } catch {
      return date.getHours() + ':00';
    }
  }

  function formatWeekday(dateStr) {
    const date = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(date.getTime())) return dateStr;
    return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date);
  }

  function formatFullDateLabel(dateStr) {
    const date = new Date(`${dateStr}T12:00:00`);
    if (Number.isNaN(date.getTime())) return dateStr;
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
  }

  function getUvDescriptor(uv) {
    if (uv === null || uv === undefined) return 'Unavailable';
    if (uv < 3) return 'Low';
    if (uv < 6) return 'Moderate';
    if (uv < 8) return 'High';
    if (uv < 11) return 'Very High';
    return 'Extreme';
  }

  function getVisibilityDescriptor(km) {
    if (km >= 10) return 'Crystal clear';
    if (km >= 5) return 'Good visibility';
    if (km >= 2) return 'Moderate haze';
    return 'Low visibility';
  }

  /* ========================================================================
     Weather Code -> Condition Label & Local SVG Icon Mapping
     ======================================================================== */

  function mapWmoWeather(code, isDay = true) {
    const c = Number(code);
    if (c === 0) {
      return {
        label: isDay ? 'Clear Sky' : 'Clear Night',
        icon: isDay ? 'assets/icons/sun.svg' : 'assets/icons/moon.svg'
      };
    }
    if (c === 1 || c === 2) {
      return {
        label: 'Partly Cloudy',
        icon: isDay ? 'assets/icons/partly-cloudy.svg' : 'assets/icons/partly-cloudy-night.svg'
      };
    }
    if (c === 3) {
      return { label: 'Overcast', icon: 'assets/icons/cloudy.svg' };
    }
    if (c === 45 || c === 48) {
      return { label: 'Foggy Mist', icon: 'assets/icons/mist.svg' };
    }
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) {
      const label = c >= 63 || c === 82 ? 'Heavy Rain' : c <= 55 ? 'Light Drizzle' : 'Rain Showers';
      return { label, icon: 'assets/icons/rain.svg' };
    }
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) {
      return { label: 'Snowfall', icon: 'assets/icons/snow.svg' };
    }
    if (c >= 95) {
      return { label: 'Thunderstorm', icon: 'assets/icons/thunderstorm.svg' };
    }
    return {
      label: 'Partly Cloudy',
      icon: isDay ? 'assets/icons/partly-cloudy.svg' : 'assets/icons/partly-cloudy-night.svg'
    };
  }

  function mapOwmWeather(owmId, owmDesc, isDay = true) {
    const id = Number(owmId);
    const label = owmDesc
      ? owmDesc.replace(/\b\w/g, (ch) => ch.toUpperCase())
      : 'Partly Cloudy';

    if (id >= 200 && id < 300) return { label, icon: 'assets/icons/thunderstorm.svg' };
    if (id >= 300 && id < 600) return { label, icon: 'assets/icons/rain.svg' };
    if (id >= 600 && id < 700) return { label, icon: 'assets/icons/snow.svg' };
    if (id >= 700 && id < 800) return { label, icon: 'assets/icons/mist.svg' };
    if (id === 800) return { label, icon: isDay ? 'assets/icons/sun.svg' : 'assets/icons/moon.svg' };
    if (id === 801 || id === 802) {
      return {
        label,
        icon: isDay ? 'assets/icons/partly-cloudy.svg' : 'assets/icons/partly-cloudy-night.svg'
      };
    }
    return { label, icon: 'assets/icons/cloudy.svg' };
  }

  /* ========================================================================
     UI Notifications & Loading Indicators
     ======================================================================== */

  function setLoading(loading) {
    state.isLoading = loading;
    dom['loading-bar'].classList.toggle('hidden', !loading);
    dom['refresh-weather-btn'].classList.toggle('is-spinning', loading);
  }

  function showStatusBanner(message, type = 'info', retryFn = null) {
    dom['status-banner'].classList.remove('hidden', 'is-error', 'is-success');
    if (type === 'error') {
      dom['status-banner'].classList.add('is-error');
      dom['status-banner-icon'].textContent = '!';
    } else if (type === 'success') {
      dom['status-banner'].classList.add('is-success');
      dom['status-banner-icon'].textContent = '✓';
    } else {
      dom['status-banner-icon'].textContent = 'i';
    }
    dom['status-banner-text'].textContent = message;
    if (retryFn) {
      dom['status-banner-retry'].classList.remove('hidden');
      state.lastFetchFn = retryFn;
    } else {
      dom['status-banner-retry'].classList.add('hidden');
    }
  }

  function hideStatusBanner() {
    dom['status-banner'].classList.add('hidden');
  }

  /* ========================================================================
     Weather API Integration (Open-Meteo & OpenWeatherMap)
     ======================================================================== */

  async function geocodeCities(query) {
    const clean = query.trim();
    if (!clean) return [];

    if (state.settings.apiProvider === 'openweathermap' && state.settings.openWeatherApiKey) {
      try {
        const owmUrl = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(clean)}&limit=6&appid=${encodeURIComponent(state.settings.openWeatherApiKey)}`;
        const res = await fetch(owmUrl);
        if (res.ok) {
          const list = await res.json();
          if (Array.isArray(list) && list.length > 0) {
            return list.map((item) => ({
              name: item.name,
              country: item.country || '',
              admin1: item.state || '',
              lat: item.lat,
              lon: item.lon
            }));
          }
        }
      } catch {
        // Fall through to Open-Meteo geocoding
      }
    }

    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=6&language=en&format=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('City search service unavailable.');
    const data = await res.json();
    return (data.results || []).map((item) => ({
      name: item.name,
      country: item.country_code || item.country || '',
      admin1: item.admin1 || '',
      lat: item.latitude,
      lon: item.longitude
    }));
  }

  async function fetchOpenMeteoWeather(city, signal) {
    const params = new URLSearchParams({
      latitude: String(city.lat),
      longitude: String(city.lon),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m',
      hourly: 'temperature_2m,precipitation_probability,weather_code,wind_speed_10m,is_day,dew_point_2m,visibility',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,wind_speed_10m_max',
      timezone: 'auto',
      forecast_days: '6'
    });

    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const cur = data.current;
    const hourly = data.hourly;
    const daily = data.daily;
    const isDay = Boolean(cur.is_day);
    const curMapped = mapWmoWeather(cur.weather_code, isDay);

    // Find current hour index in hourly array
    const curTimeMs = new Date(cur.time).getTime();
    let startIdx = hourly.time.findIndex((t) => new Date(t).getTime() >= curTimeMs);
    if (startIdx < 0) startIdx = 0;

    const hourlyEntries = [];
    for (let i = startIdx; i < Math.min(startIdx + 24, hourly.time.length); i++) {
      const hIsDay = Boolean(hourly.is_day ? hourly.is_day[i] : 1);
      const mapped = mapWmoWeather(hourly.weather_code[i], hIsDay);
      hourlyEntries.push({
        timeIso: hourly.time[i],
        tempC: hourly.temperature_2m[i],
        precipProb: hourly.precipitation_probability?.[i] ?? 0,
        windKmh: hourly.wind_speed_10m?.[i] ?? cur.wind_speed_10m,
        icon: mapped.icon,
        condition: mapped.label
      });
    }

    const dailyEntries = [];
    for (let i = 0; i < Math.min(6, daily.time.length); i++) {
      const mapped = mapWmoWeather(daily.weather_code[i], true);
      dailyEntries.push({
        dateStr: daily.time[i],
        tempMaxC: daily.temperature_2m_max[i],
        tempMinC: daily.temperature_2m_min[i],
        precipProb: daily.precipitation_probability_max?.[i] ?? 0,
        windMaxKmh: daily.wind_speed_10m_max?.[i] ?? 0,
        uvMax: daily.uv_index_max?.[i] ?? 0,
        sunrise: daily.sunrise?.[i] || null,
        sunset: daily.sunset?.[i] || null,
        icon: mapped.icon,
        condition: mapped.label
      });
    }

    const visibilityMeters = hourly.visibility?.[startIdx];
    const dewPointC = hourly.dew_point_2m?.[startIdx];

    return {
      provider: 'Open-Meteo',
      timezone: data.timezone || 'UTC',
      utcOffsetSeconds: data.utc_offset_seconds ?? 0,
      fetchedAt: Date.now(),
      current: {
        tempC: cur.temperature_2m,
        feelsLikeC: cur.apparent_temperature,
        humidity: cur.relative_humidity_2m,
        windKmh: cur.wind_speed_10m,
        pressureHpa: Math.round(cur.surface_pressure),
        cloudCover: cur.cloud_cover,
        visibilityKm: visibilityMeters !== undefined ? Number((visibilityMeters / 1000).toFixed(1)) : 10,
        dewPointC: dewPointC !== undefined ? dewPointC : cur.temperature_2m - 4,
        uvIndex: dailyEntries[0]?.uvMax ?? 0,
        precipProb: hourlyEntries[0]?.precipProb ?? 0,
        sunrise: dailyEntries[0]?.sunrise || null,
        sunset: dailyEntries[0]?.sunset || null,
        condition: curMapped.label,
        icon: curMapped.icon
      },
      hourly: hourlyEntries,
      daily: dailyEntries
    };
  }

  async function fetchOpenWeatherMapWeather(city, apiKey, signal) {
    const base = 'https://api.openweathermap.org/data/2.5';
    const [curRes, fcRes] = await Promise.all([
      fetch(`${base}/weather?lat=${city.lat}&lon=${city.lon}&units=metric&appid=${encodeURIComponent(apiKey)}`, { signal }),
      fetch(`${base}/forecast?lat=${city.lat}&lon=${city.lon}&units=metric&appid=${encodeURIComponent(apiKey)}`, { signal })
    ]);

    if (curRes.status === 401 || fcRes.status === 401) {
      throw new Error('Invalid OpenWeatherMap API key. Please check your key in Settings.');
    }
    if (!curRes.ok || !fcRes.ok) {
      throw new Error(`OpenWeatherMap returned HTTP ${curRes.status}`);
    }

    const cur = await curRes.json();
    const fc = await fcRes.json();

    const nowSec = Math.floor(Date.now() / 1000);
    const isDay = cur.sys ? nowSec >= cur.sys.sunrise && nowSec <= cur.sys.sunset : true;
    const condObj = cur.weather?.[0] || { id: 800, description: 'Clear sky' };
    const curMapped = mapOwmWeather(condObj.id, condObj.description, isDay);

    const hourlyEntries = (fc.list || []).slice(0, 8).map((slot) => {
      const w = slot.weather?.[0] || { id: 801, description: 'Clouds' };
      const slotIsDay = slot.sys?.pod !== 'n';
      const mapped = mapOwmWeather(w.id, w.description, slotIsDay);
      return {
        timeIso: new Date(slot.dt * 1000).toISOString(),
        tempC: slot.main.temp,
        precipProb: Math.round((slot.pop || 0) * 100),
        windKmh: (slot.wind?.speed || 0) * 3.6,
        icon: mapped.icon,
        condition: mapped.label
      };
    });

    // Group 3-hour slots into daily summaries
    const dayMap = new Map();
    (fc.list || []).forEach((slot) => {
      const dateStr = new Date((slot.dt + (fc.city?.timezone || 0)) * 1000).toISOString().slice(0, 10);
      if (!dayMap.has(dateStr)) {
        dayMap.set(dateStr, {
          dateStr,
          temps: [],
          pops: [],
          winds: [],
          weatherIds: [],
          descs: []
        });
      }
      const entry = dayMap.get(dateStr);
      entry.temps.push(slot.main.temp_min, slot.main.temp_max);
      entry.pops.push(Math.round((slot.pop || 0) * 100));
      entry.winds.push((slot.wind?.speed || 0) * 3.6);
      if (slot.weather?.[0]) {
        entry.weatherIds.push(slot.weather[0].id);
        entry.descs.push(slot.weather[0].description);
      }
    });

    const dailyEntries = Array.from(dayMap.values())
      .slice(0, 6)
      .map((d) => {
        const midIdx = Math.floor(d.weatherIds.length / 2);
        const mapped = mapOwmWeather(d.weatherIds[midIdx] || 801, d.descs[midIdx] || 'Partly Cloudy', true);
        return {
          dateStr: d.dateStr,
          tempMaxC: Math.max(...d.temps),
          tempMinC: Math.min(...d.temps),
          precipProb: Math.max(...d.pops, 0),
          windMaxKmh: Math.max(...d.winds, 0),
          uvMax: null,
          sunrise: null,
          sunset: null,
          icon: mapped.icon,
          condition: mapped.label
        };
      });

    const tempC = cur.main.temp;
    const rh = cur.main.humidity;
    const dewPointC = tempC - (100 - rh) / 5;

    return {
      provider: 'OpenWeatherMap',
      timezone: null,
      utcOffsetSeconds: cur.timezone ?? 0,
      fetchedAt: Date.now(),
      current: {
        tempC,
        feelsLikeC: cur.main.feels_like,
        humidity: rh,
        windKmh: (cur.wind?.speed || 0) * 3.6,
        pressureHpa: cur.main.pressure,
        cloudCover: cur.clouds?.all ?? 0,
        visibilityKm: cur.visibility !== undefined ? Number((cur.visibility / 1000).toFixed(1)) : 10,
        dewPointC,
        uvIndex: null,
        precipProb: hourlyEntries[0]?.precipProb ?? 0,
        sunrise: cur.sys?.sunrise ? new Date(cur.sys.sunrise * 1000).toISOString() : null,
        sunset: cur.sys?.sunset ? new Date(cur.sys.sunset * 1000).toISOString() : null,
        condition: curMapped.label,
        icon: curMapped.icon
      },
      hourly: hourlyEntries,
      daily: dailyEntries
    };
  }

  async function loadWeatherForCity(city, showSuccessToast = false) {
    if (state.activeAbortController) {
      state.activeAbortController.abort();
    }
    const controller = new AbortController();
    state.activeAbortController = controller;

    state.currentCity = { ...city };
    addRecentCity(state.currentCity);
    savePersistedState();

    setLoading(true);
    hideStatusBanner();

    try {
      let weather;
      state.owmStatusNote = '';
      if (state.settings.apiProvider === 'openweathermap' && state.settings.openWeatherApiKey.trim()) {
        try {
          weather = await fetchOpenWeatherMapWeather(city, state.settings.openWeatherApiKey.trim(), controller.signal);
        } catch (owmErr) {
          if (owmErr.name === 'AbortError') throw owmErr;
          weather = await fetchOpenMeteoWeather(city, controller.signal);
          state.owmStatusNote = 'OpenWeatherMap key not yet active (HTTP 401) — using live Open-Meteo automatically.';
        }
      } else {
        weather = await fetchOpenMeteoWeather(city, controller.signal);
      }

      state.weather = weather;
      renderAll();
      if (showSuccessToast) {
        showStatusBanner(`Weather updated for ${city.name}.`, 'success');
        setTimeout(hideStatusBanner, 2800);
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      showStatusBanner(err.message || 'Unable to load weather data. Check your connection.', 'error', () => {
        loadWeatherForCity(city);
      });
    } finally {
      if (state.activeAbortController === controller) {
        setLoading(false);
      }
    }
  }

  /* ========================================================================
     Rendering Functions
     ======================================================================== */

  function renderAll() {
    renderHeaderAndHero();
    renderHomeForecasts();
    renderDetails();
    renderExtendedForecast();
    renderMapSection();
    renderSavedCitiesUI();
    renderClock();
    updateProviderBadges();
  }

  function renderHeaderAndHero() {
    const city = state.currentCity;
    dom['current-city-name'].textContent = city.name;
    dom['current-country-badge'].textContent = city.country || '--';
    dom['forecast-location-subtitle'].textContent = `Detailed hourly & 5-day outlook for ${city.name}`;
    dom['maps-location-subtitle'].textContent = `Live spatial view centered on ${city.name}`;

    const isSaved = state.savedCities.some(
      (c) => c.name.toLowerCase() === city.name.toLowerCase() && (c.country || '') === (city.country || '')
    );
    dom['hero-save-city-btn'].classList.toggle('is-saved', isSaved);
    dom['hero-save-city-btn'].title = isSaved ? 'Remove from saved cities' : 'Save city';
    dom['toggle-save-city-btn'].textContent = isSaved ? '★ Saved' : '☆ Save Current';

    if (!state.weather) return;
    const cur = state.weather.current;

    dom['current-temp'].textContent = formatTemp(cur.tempC, true);
    dom['current-condition'].textContent = cur.condition;
    dom['current-feels-like'].textContent = formatTemp(cur.feelsLikeC, true);
    dom['current-humidity'].textContent = `${Math.round(cur.humidity)}%`;
    dom['current-wind'].textContent = formatWind(cur.windKmh);
    dom['hero-weather-icon'].src = cur.icon;
    dom['hero-weather-icon'].alt = cur.condition;
  }

  function renderHomeForecasts() {
    if (!state.weather) return;
    const tz = state.weather.timezone;

    // Home Hourly: show 5 well-spaced slots (Now, +3h, +6h, +9h, +12h) or available slots
    const hourly = state.weather.hourly;
    const pickedIndices = hourly.length >= 13 ? [0, 3, 6, 9, 12] : hourly.slice(0, 5).map((_, idx) => idx);
    dom['hourly-strip'].innerHTML = '';

    pickedIndices.forEach((idx, pos) => {
      const slot = hourly[idx];
      if (!slot) return;
      const card = document.createElement('div');
      card.className = `forecast-slot${pos === 0 ? ' is-now' : ''}`;
      card.setAttribute('role', 'listitem');

      const timeEl = document.createElement('span');
      timeEl.className = 'slot-time';
      timeEl.textContent = pos === 0 ? 'Now' : formatHourLabel(slot.timeIso, tz);

      const iconEl = document.createElement('img');
      iconEl.className = 'slot-icon';
      iconEl.src = slot.icon;
      iconEl.alt = slot.condition;

      const tempEl = document.createElement('span');
      tempEl.className = 'slot-temp';
      tempEl.textContent = formatTemp(slot.tempC, true);

      card.append(timeEl, iconEl, tempEl);
      dom['hourly-strip'].appendChild(card);
    });

    // Home 5-Day: show next 5 days starting tomorrow (or today if fewer than 6)
    const daily = state.weather.daily;
    const fiveDays = daily.length > 5 ? daily.slice(1, 6) : daily.slice(0, 5);
    dom['daily-strip'].innerHTML = '';

    fiveDays.forEach((day, idx) => {
      const card = document.createElement('div');
      card.className = 'forecast-slot';
      card.setAttribute('role', 'listitem');

      const dayEl = document.createElement('span');
      dayEl.className = 'slot-time';
      dayEl.textContent = daily.length <= 5 && idx === 0 ? 'Today' : formatWeekday(day.dateStr);

      const iconEl = document.createElement('img');
      iconEl.className = 'slot-icon';
      iconEl.src = day.icon;
      iconEl.alt = day.condition;

      const rangeEl = document.createElement('span');
      rangeEl.className = 'slot-temp-range';
      rangeEl.innerHTML = `${formatTemp(day.tempMaxC, false)} <span class="slot-temp-low">/ ${formatTemp(day.tempMinC, false)}</span>`;

      card.append(dayEl, iconEl, rangeEl);
      dom['daily-strip'].appendChild(card);
    });
  }

  function renderDetails() {
    if (!state.weather) return;
    const cur = state.weather.current;
    const tz = state.weather.timezone;

    dom['detail-uv'].textContent = cur.uvIndex !== null && cur.uvIndex !== undefined ? cur.uvIndex.toFixed(1) : 'N/A';
    dom['detail-uv-sub'].textContent = cur.uvIndex !== null ? getUvDescriptor(cur.uvIndex) : 'Open-Meteo only';

    dom['detail-pressure'].textContent = `${cur.pressureHpa} hPa`;
    dom['detail-pressure-sub'].textContent = cur.pressureHpa >= 1013 ? 'High pressure' : 'Low pressure';

    dom['detail-visibility'].textContent = `${cur.visibilityKm} km`;
    dom['detail-visibility-sub'].textContent = getVisibilityDescriptor(cur.visibilityKm);

    dom['detail-dewpoint'].textContent = formatTemp(cur.dewPointC, true);
    dom['detail-sunrise'].textContent = formatTimeFromIso(cur.sunrise, tz);
    dom['detail-sunset'].textContent = formatTimeFromIso(cur.sunset, tz);
    dom['detail-clouds'].textContent = `${Math.round(cur.cloudCover)}%`;
    dom['detail-precip'].textContent = `${Math.round(cur.precipProb)}%`;
    dom['detail-precip-sub'].textContent = cur.precipProb >= 50 ? 'Umbrella advised' : 'Low rain risk';

    const updatedTime = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: state.settings.timeFormat === '12h'
    }).format(new Date(state.weather.fetchedAt));
    dom['last-updated-text'].textContent = `Updated ${updatedTime} · ${state.weather.provider}`;
  }

  function renderExtendedForecast() {
    if (!state.weather) return;
    const tz = state.weather.timezone;

    // 24-hour breakdown
    dom['extended-hourly-list'].innerHTML = '';
    state.weather.hourly.forEach((slot, idx) => {
      const el = document.createElement('div');
      el.className = `forecast-slot${idx === 0 ? ' is-now' : ''}`;

      const timeEl = document.createElement('span');
      timeEl.className = 'slot-time';
      timeEl.textContent = idx === 0 ? 'Now' : formatHourLabel(slot.timeIso, tz);

      const iconEl = document.createElement('img');
      iconEl.className = 'slot-icon';
      iconEl.src = slot.icon;
      iconEl.alt = slot.condition;

      const tempEl = document.createElement('span');
      tempEl.className = 'slot-temp';
      tempEl.textContent = formatTemp(slot.tempC, true);

      const subEl = document.createElement('span');
      subEl.className = 'slot-sub';
      subEl.textContent = `💧 ${slot.precipProb}% · ${formatWind(slot.windKmh)}`;

      el.append(timeEl, iconEl, tempEl, subEl);
      dom['extended-hourly-list'].appendChild(el);
    });

    // 5-day detailed breakdown
    dom['extended-daily-list'].innerHTML = '';
    state.weather.daily.slice(0, 5).forEach((day, idx) => {
      const row = document.createElement('div');
      row.className = 'extended-day-row';

      const nameCol = document.createElement('div');
      const dayTitle = document.createElement('span');
      dayTitle.className = 'extended-day-name';
      dayTitle.textContent = idx === 0 ? 'Today' : formatWeekday(day.dateStr);
      const dayDate = document.createElement('span');
      dayDate.className = 'extended-day-date';
      dayDate.textContent = formatFullDateLabel(day.dateStr);
      nameCol.append(dayTitle, dayDate);

      const iconCol = document.createElement('div');
      iconCol.className = 'extended-day-icon-wrap';
      const icon = document.createElement('img');
      icon.src = day.icon;
      icon.alt = day.condition;
      iconCol.appendChild(icon);

      const condCol = document.createElement('div');
      condCol.className = 'extended-day-cond';
      condCol.textContent = day.condition;

      const metaCol = document.createElement('div');
      metaCol.className = 'extended-day-meta';
      metaCol.textContent = `Rain ${day.precipProb}% · Wind ${formatWind(day.windMaxKmh)}`;

      const tempCol = document.createElement('div');
      tempCol.className = 'extended-day-temps';
      tempCol.innerHTML = `${formatTemp(day.tempMaxC, false)} <span class="slot-temp-low">/ ${formatTemp(day.tempMinC, false)}</span>`;

      row.append(nameCol, iconCol, condCol, metaCol, tempCol);
      dom['extended-daily-list'].appendChild(row);
    });

    // Apply tab visibility
    const showHourly = state.forecastTab === 'hourly';
    dom['forecast-hourly-panel'].classList.toggle('hidden', !showHourly);
    dom['forecast-daily-panel'].classList.toggle('hidden', showHourly);
  }

  function renderClock() {
    const now = new Date();
    const tz = state.weather?.timezone;
    const offsetSec = state.weather?.utcOffsetSeconds;

    let dateText;
    let timeText;

    if (tz) {
      try {
        dateText = new Intl.DateTimeFormat('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          timeZone: tz
        }).format(now);
        timeText = new Intl.DateTimeFormat('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: state.settings.timeFormat === '12h',
          timeZone: tz
        }).format(now);
      } catch {
        dateText = now.toDateString();
        timeText = now.toLocaleTimeString();
      }
    } else if (typeof offsetSec === 'number') {
      const shifted = new Date(now.getTime() + offsetSec * 1000);
      dateText = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      }).format(shifted);
      timeText = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: state.settings.timeFormat === '12h',
        timeZone: 'UTC'
      }).format(shifted);
    } else {
      dateText = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }).format(now);
      timeText = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: state.settings.timeFormat === '12h'
      }).format(now);
    }

    dom['current-date'].textContent = dateText;
    dom['current-time'].textContent = timeText;
  }

  /* ========================================================================
     Interactive Maps & Atmospheric Canvas Overlay
     ======================================================================== */

  function latLonToTile(lat, lon, zoom) {
    const n = Math.pow(2, zoom);
    const exactX = ((lon + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const exactY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    return {
      x: Math.floor(exactX),
      y: Math.floor(exactY),
      fracX: exactX - Math.floor(exactX),
      fracY: exactY - Math.floor(exactY),
      n
    };
  }

  function renderMapSection() {
    const { lat, lon, name } = state.currentCity;
    const zoom = state.mapZoom;
    const latLabel = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
    const lonLabel = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;

    dom['map-coords-pill'].textContent = `${latLabel}, ${lonLabel}`;
    dom['map-zoom-label'].textContent = `Z${zoom}`;

    const tempStr = state.weather ? formatTemp(state.weather.current.tempC, true) : '--';
    dom['map-marker-label'].textContent = `${name} · ${tempStr}`;

    const layerLabels = {
      precipitation: 'Precipitation Radar',
      temperature: 'Temperature Field',
      wind: 'Wind Streamlines',
      clouds: 'Cloud Density'
    };
    dom['map-layer-status'].textContent = `Layer: ${layerLabels[state.mapLayer]}`;
    dom['map-legend-title'].textContent = `${layerLabels[state.mapLayer]} Intensity`;

    if (state.activeSection !== 'maps') return;

    // Render 5x3 grid of 256x256 OSM tiles and align exact fractional city coords to viewport center
    const centerTile = latLonToTile(lat, lon, zoom);
    const grid = dom['map-tiles-grid'];
    grid.innerHTML = '';

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = ((centerTile.x + dx) % centerTile.n + centerTile.n) % centerTile.n;
        const ty = Math.max(0, Math.min(centerTile.n - 1, centerTile.y + dy));
        const img = document.createElement('img');
        img.className = 'map-tile-img';
        img.alt = '';
        img.src = `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`;
        img.addEventListener('error', () => {
          img.style.opacity = '0';
        });
        grid.appendChild(img);
      }
    }

    // Center tile is at col index 2 (dx=0 -> 512px) and row index 1 (dy=0 -> 256px)
    const offsetX = 512 + centerTile.fracX * 256;
    const offsetY = 256 + centerTile.fracY * 256;
    grid.style.transform = `translate(${-offsetX}px, ${-offsetY}px)`;

    const marker = document.getElementById('map-city-marker');
    if (marker) {
      marker.style.left = '50%';
      marker.style.top = '50%';
    }

    drawRadarCanvas();
  }

  function drawRadarCanvas() {
    const canvas = dom['map-radar-canvas'];
    const viewport = dom['map-viewport'];
    if (!canvas || !viewport) return;

    const width = viewport.clientWidth || 720;
    const height = viewport.clientHeight || 390;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);

    // Subtle atmospheric coordinate grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 40; x < width; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 40; y < height; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const cur = state.weather?.current;
    const intensity =
      state.mapLayer === 'precipitation'
        ? Math.max(0.25, (cur?.precipProb ?? 35) / 100)
        : state.mapLayer === 'clouds'
        ? Math.max(0.25, (cur?.cloudCover ?? 45) / 100)
        : state.mapLayer === 'wind'
        ? Math.min(1, Math.max(0.3, (cur?.windKmh ?? 15) / 45))
        : Math.min(1, Math.max(0.3, ((cur?.tempC ?? 22) + 10) / 50));

    const palettes = {
      precipitation: ['rgba(56, 189, 248, 0.42)', 'rgba(59, 130, 246, 0.35)', 'rgba(168, 85, 247, 0.28)'],
      temperature: ['rgba(251, 146, 60, 0.42)', 'rgba(245, 158, 11, 0.35)', 'rgba(239, 68, 68, 0.28)'],
      wind: ['rgba(52, 211, 153, 0.36)', 'rgba(56, 189, 248, 0.32)', 'rgba(99, 102, 241, 0.24)'],
      clouds: ['rgba(226, 232, 240, 0.34)', 'rgba(148, 163, 184, 0.28)', 'rgba(100, 116, 139, 0.22)']
    };
    const colors = palettes[state.mapLayer];

    const blobs = [
      { x: width * 0.48, y: height * 0.5, r: 150 * intensity + 50, color: colors[0] },
      { x: width * 0.34, y: height * 0.42, r: 110 * intensity + 40, color: colors[1] },
      { x: width * 0.65, y: height * 0.58, r: 120 * intensity + 45, color: colors[2] }
    ];

    blobs.forEach((b) => {
      const grad = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, b.r);
      grad.addColorStop(0, b.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    });

    if (state.mapLayer === 'wind') {
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.48)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 14; i++) {
        const sx = ((i * 97) % (width - 80)) + 20;
        const sy = ((i * 61) % (height - 40)) + 20;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + 28, sy - 10, sx + 58, sy + 4);
        ctx.stroke();
      }
    }
  }

  /* ========================================================================
     Saved Cities & Search Suggestions
     ======================================================================== */

  function addRecentCity(city) {
    const filtered = state.recentCities.filter(
      (c) => !(c.name.toLowerCase() === city.name.toLowerCase() && (c.country || '') === (city.country || ''))
    );
    state.recentCities = [city, ...filtered].slice(0, 5);
  }

  function toggleSaveCurrentCity() {
    const city = state.currentCity;
    const idx = state.savedCities.findIndex(
      (c) => c.name.toLowerCase() === city.name.toLowerCase() && (c.country || '') === (city.country || '')
    );
    if (idx >= 0) {
      state.savedCities.splice(idx, 1);
      showStatusBanner(`Removed ${city.name} from saved cities.`, 'info');
    } else {
      state.savedCities.unshift({ ...city });
      showStatusBanner(`Saved ${city.name} to favorites.`, 'success');
    }
    setTimeout(hideStatusBanner, 2400);
    savePersistedState();
    renderHeaderAndHero();
    renderSavedCitiesUI();
  }

  function renderSavedCitiesUI() {
    // Header Popover list
    dom['popover-city-list'].innerHTML = '';
    const merged = [];
    const seen = new Set();

    [...state.savedCities, ...state.recentCities].forEach((c) => {
      const key = `${c.name.toLowerCase()}-${(c.country || '').toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(c);
      }
    });

    merged.forEach((city) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'popover-city-item';
      const left = document.createElement('span');
      left.textContent = city.name;
      const right = document.createElement('span');
      right.className = 'suggestion-meta';
      right.textContent = city.country || '';
      btn.append(left, right);
      btn.addEventListener('click', () => {
        closeSavedPopover();
        loadWeatherForCity(city);
      });
      dom['popover-city-list'].appendChild(btn);
    });

    // Settings Saved Cities chips
    dom['settings-saved-cities'].innerHTML = '';
    if (state.savedCities.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'settings-desc';
      empty.textContent = 'No saved cities yet. Click "+ Add Current City" to bookmark this location.';
      dom['settings-saved-cities'].appendChild(empty);
      return;
    }

    state.savedCities.forEach((city, idx) => {
      const chip = document.createElement('div');
      chip.className = 'saved-city-chip';

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.textContent = `${city.name}${city.country ? `, ${city.country}` : ''}`;
      selectBtn.addEventListener('click', () => {
        switchSection('home');
        loadWeatherForCity(city);
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'remove-city-btn';
      removeBtn.setAttribute('aria-label', `Remove ${city.name}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        state.savedCities.splice(idx, 1);
        savePersistedState();
        renderHeaderAndHero();
        renderSavedCitiesUI();
      });

      chip.append(selectBtn, removeBtn);
      dom['settings-saved-cities'].appendChild(chip);
    });
  }

  function closeSavedPopover() {
    dom['saved-cities-popover'].classList.add('hidden');
    dom['location-dropdown-btn'].setAttribute('aria-expanded', 'false');
  }

  function closeSearchSuggestions() {
    dom['search-suggestions'].classList.add('hidden');
    dom['search-suggestions'].innerHTML = '';
  }

  /* ========================================================================
     Navigation, Theme, Settings & Auto-Refresh
     ======================================================================== */

  function switchSection(sectionId) {
    state.activeSection = sectionId;
    dom.sections.forEach((sec) => {
      sec.classList.toggle('active', sec.id === `section-${sectionId}`);
    });
    dom.navItems.forEach((btn) => {
      const isActive = btn.dataset.section === sectionId;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    if (sectionId === 'maps') {
      renderMapSection();
      requestAnimationFrame(drawRadarCanvas);
    }
    closeMobileSidebar();
  }

  function setForecastTab(tab) {
    state.forecastTab = tab;
    dom.forecastTabBtns.forEach((btn) => {
      const active = btn.dataset.forecastTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    renderExtendedForecast();
  }

  function applyTheme(theme) {
    state.settings.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    dom.themeChips.forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.themeChoice === theme);
    });
    savePersistedState();
  }

  function applyTempUnit(unit) {
    state.settings.tempUnit = unit;
    dom['unit-c-btn'].classList.toggle('active', unit === 'C');
    dom['unit-c-btn'].setAttribute('aria-pressed', String(unit === 'C'));
    dom['unit-f-btn'].classList.toggle('active', unit === 'F');
    dom['unit-f-btn'].setAttribute('aria-pressed', String(unit === 'F'));
    dom['setting-temp-unit'].value = unit;
    savePersistedState();
    renderAll();
  }

  function applyAutoRefresh(ms) {
    state.settings.autoRefreshMs = Number(ms) || 0;
    if (state.autoRefreshTimerId) {
      clearInterval(state.autoRefreshTimerId);
      state.autoRefreshTimerId = null;
    }
    if (state.settings.autoRefreshMs > 0) {
      state.autoRefreshTimerId = setInterval(() => {
        loadWeatherForCity(state.currentCity);
      }, state.settings.autoRefreshMs);
    }
    savePersistedState();
  }

  function updateProviderBadges() {
    const activeProvider = state.weather?.provider;
    const isOwmActive =
      activeProvider === 'OpenWeatherMap' ||
      (state.settings.apiProvider === 'openweathermap' &&
        Boolean(state.settings.openWeatherApiKey.trim()) &&
        !state.owmStatusNote);
    dom['sidebar-api-label'].textContent = isOwmActive ? 'Live · OpenWeatherMap' : 'Live · Open-Meteo';
    dom['settings-api-badge'].textContent = isOwmActive
      ? 'OpenWeatherMap Active'
      : state.owmStatusNote
      ? 'Open-Meteo Fallback'
      : 'Open-Meteo Active';
    if (state.owmStatusNote && dom['api-feedback-msg']) {
      dom['api-feedback-msg'].textContent = state.owmStatusNote;
    }
  }

  function syncSettingsFormUI() {
    dom['setting-temp-unit'].value = state.settings.tempUnit;
    dom['setting-wind-unit'].value = state.settings.windUnit;
    dom['setting-time-format'].value = state.settings.timeFormat;
    dom['setting-auto-refresh'].value = String(state.settings.autoRefreshMs);
    dom['setting-api-provider'].value = state.settings.apiProvider;
    dom['api-key-input'].value = state.settings.openWeatherApiKey;
    applyTheme(state.settings.theme);
    applyTempUnit(state.settings.tempUnit);
    updateProviderBadges();
  }

  function openMobileSidebar() {
    dom.sidebar.classList.add('open');
    dom['sidebar-backdrop'].classList.add('active');
    dom['mobile-menu-btn'].setAttribute('aria-expanded', 'true');
  }

  function closeMobileSidebar() {
    dom.sidebar.classList.remove('open');
    dom['sidebar-backdrop'].classList.remove('active');
    dom['mobile-menu-btn'].setAttribute('aria-expanded', 'false');
  }

  /* ========================================================================
     Geolocation Detection
     ======================================================================== */

  async function detectUserLocation() {
    if (!navigator.geolocation) {
      showStatusBanner('Geolocation is not supported by your browser.', 'error');
      return;
    }

    setLoading(true);
    showStatusBanner('Detecting your current location...', 'info');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        let city = { name: 'Current Location', country: '', lat, lon };

        try {
          const revRes = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
          );
          if (revRes.ok) {
            const rev = await revRes.json();
            city = {
              name: rev.city || rev.locality || rev.principalSubdivision || 'Current Location',
              country: rev.countryCode || '',
              lat,
              lon
            };
          }
        } catch {
          // Proceed with coordinates even if reverse geocoding fails
        }

        loadWeatherForCity(city, true);
      },
      (err) => {
        setLoading(false);
        const msg =
          err.code === 1
            ? 'Location permission denied. Please search for a city manually.'
            : 'Could not determine your location. Please try searching for a city.';
        showStatusBanner(msg, 'error');
      },
      { timeout: 10000, enableHighAccuracy: false }
    );
  }

  /* ========================================================================
     Event Binding
     ======================================================================== */

  function bindEvents() {
    // Sidebar navigation
    dom.navItems.forEach((btn) => {
      btn.addEventListener('click', () => {
        switchSection(btn.dataset.section);
      });
    });

    // Mobile drawer
    dom['mobile-menu-btn'].addEventListener('click', openMobileSidebar);
    dom['mobile-close-btn'].addEventListener('click', closeMobileSidebar);
    dom['sidebar-backdrop'].addEventListener('click', closeMobileSidebar);

    // Search form submit (Enter or click send icon)
    dom['search-form'].addEventListener('submit', async (e) => {
      e.preventDefault();
      const query = dom['city-search-input'].value.trim();
      if (!query) return;
      closeSearchSuggestions();
      setLoading(true);
      try {
        const matches = await geocodeCities(query);
        if (matches.length === 0) {
          setLoading(false);
          showStatusBanner(`No city found matching "${query}". Try another spelling.`, 'error');
          return;
        }
        dom['city-search-input'].value = '';
        await loadWeatherForCity(matches[0], true);
      } catch (err) {
        setLoading(false);
        showStatusBanner(err.message || 'Search failed. Please try again.', 'error');
      }
    });

    // Live search suggestions
    dom['city-search-input'].addEventListener('input', () => {
      const q = dom['city-search-input'].value.trim();
      clearTimeout(state.searchDebounceId);
      if (q.length < 2) {
        closeSearchSuggestions();
        return;
      }

      state.searchDebounceId = setTimeout(async () => {
        try {
          const results = await geocodeCities(q);
          if (dom['city-search-input'].value.trim() !== q) return;
          if (!results.length) {
            closeSearchSuggestions();
            return;
          }
          dom['search-suggestions'].innerHTML = '';
          results.forEach((city) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'suggestion-item';
            item.setAttribute('role', 'option');

            const nameSpan = document.createElement('span');
            nameSpan.textContent = city.name;
            const metaSpan = document.createElement('span');
            metaSpan.className = 'suggestion-meta';
            metaSpan.textContent = [city.admin1, city.country].filter(Boolean).join(', ');

            item.append(nameSpan, metaSpan);
            item.addEventListener('click', () => {
              dom['city-search-input'].value = '';
              closeSearchSuggestions();
              loadWeatherForCity(city, true);
            });
            dom['search-suggestions'].appendChild(item);
          });
          dom['search-suggestions'].classList.remove('hidden');
        } catch {
          closeSearchSuggestions();
        }
      }, 280);
    });

    // Topbar actions
    dom['detect-location-btn'].addEventListener('click', detectUserLocation);
    dom['refresh-weather-btn'].addEventListener('click', () => {
      loadWeatherForCity(state.currentCity, true);
    });
    dom['unit-c-btn'].addEventListener('click', () => applyTempUnit('C'));
    dom['unit-f-btn'].addEventListener('click', () => applyTempUnit('F'));

    // Status banner controls
    dom['status-banner-close'].addEventListener('click', hideStatusBanner);
    dom['status-banner-retry'].addEventListener('click', () => {
      if (typeof state.lastFetchFn === 'function') state.lastFetchFn();
    });

    // Saved cities popover & star button
    dom['location-dropdown-btn'].addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dom['saved-cities-popover'].classList.contains('hidden');
      dom['saved-cities-popover'].classList.toggle('hidden', !willOpen);
      dom['location-dropdown-btn'].setAttribute('aria-expanded', String(willOpen));
    });
    dom['hero-save-city-btn'].addEventListener('click', toggleSaveCurrentCity);
    dom['toggle-save-city-btn'].addEventListener('click', toggleSaveCurrentCity);

    // See More buttons on Home -> Forecast section
    dom['hourly-see-more-btn'].addEventListener('click', () => {
      setForecastTab('hourly');
      switchSection('forecast');
    });
    dom['daily-see-more-btn'].addEventListener('click', () => {
      setForecastTab('daily');
      switchSection('forecast');
    });

    // Forecast section tabs
    dom.forecastTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        setForecastTab(btn.dataset.forecastTab);
      });
    });

    // Maps controls
    dom.mapLayerBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mapLayer = btn.dataset.mapLayer;
        dom.mapLayerBtns.forEach((b) => b.classList.toggle('active', b === btn));
        renderMapSection();
      });
    });
    dom['map-zoom-in-btn'].addEventListener('click', () => {
      if (state.mapZoom < 11) {
        state.mapZoom += 1;
        renderMapSection();
      }
    });
    dom['map-zoom-out-btn'].addEventListener('click', () => {
      if (state.mapZoom > 4) {
        state.mapZoom -= 1;
        renderMapSection();
      }
    });
    dom['map-recenter-btn'].addEventListener('click', renderMapSection);

    // Settings controls
    dom.themeChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        applyTheme(chip.dataset.themeChoice);
      });
    });

    dom['setting-temp-unit'].addEventListener('change', (e) => {
      applyTempUnit(e.target.value);
    });

    dom['setting-wind-unit'].addEventListener('change', (e) => {
      state.settings.windUnit = e.target.value;
      savePersistedState();
      renderAll();
    });

    dom['setting-time-format'].addEventListener('change', (e) => {
      state.settings.timeFormat = e.target.value;
      savePersistedState();
      renderAll();
    });

    dom['setting-auto-refresh'].addEventListener('change', (e) => {
      applyAutoRefresh(Number(e.target.value));
    });

    dom['setting-api-provider'].addEventListener('change', (e) => {
      state.settings.apiProvider = e.target.value;
      savePersistedState();
      updateProviderBadges();
      if (state.settings.apiProvider === 'openweathermap' && !state.settings.openWeatherApiKey.trim()) {
        dom['api-feedback-msg'].textContent = 'Enter and save your OpenWeatherMap API key below, or Open-Meteo will be used as fallback.';
      } else {
        dom['api-feedback-msg'].textContent = `Switched provider to ${state.settings.apiProvider === 'openweathermap' ? 'OpenWeatherMap' : 'Open-Meteo'}.`;
        loadWeatherForCity(state.currentCity, true);
      }
    });

    dom['toggle-api-key-vis'].addEventListener('click', () => {
      const input = dom['api-key-input'];
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    dom['api-key-form'].addEventListener('submit', (e) => {
      e.preventDefault();
      const key = dom['api-key-input'].value.trim();
      state.settings.openWeatherApiKey = key;
      if (key) {
        state.settings.apiProvider = 'openweathermap';
        dom['setting-api-provider'].value = 'openweathermap';
        dom['api-feedback-msg'].textContent = 'API key saved. Fetching live weather from OpenWeatherMap...';
      } else {
        state.settings.apiProvider = 'open-meteo';
        dom['setting-api-provider'].value = 'open-meteo';
        dom['api-feedback-msg'].textContent = 'No key entered — using Open-Meteo (free, no key required).';
      }
      savePersistedState();
      updateProviderBadges();
      loadWeatherForCity(state.currentCity, true);
    });

    dom['test-api-key-btn'].addEventListener('click', async () => {
      const key = dom['api-key-input'].value.trim();
      if (!key) {
        dom['api-feedback-msg'].textContent = 'Please enter an OpenWeatherMap API key first to test it.';
        return;
      }
      dom['api-feedback-msg'].textContent = 'Testing OpenWeatherMap connection...';
      try {
        const res = await fetch(
          `https://api.openweathermap.org/data/2.5/weather?lat=${state.currentCity.lat}&lon=${state.currentCity.lon}&units=metric&appid=${encodeURIComponent(key)}`
        );
        if (res.ok) {
          dom['api-feedback-msg'].textContent = 'Connection successful! Your OpenWeatherMap API key is valid.';
        } else if (res.status === 401) {
          dom['api-feedback-msg'].textContent = 'Invalid API key (401 Unauthorized). Please verify your OpenWeatherMap key.';
        } else {
          dom['api-feedback-msg'].textContent = `Test returned HTTP ${res.status}.`;
        }
      } catch {
        dom['api-feedback-msg'].textContent = 'Network error while testing OpenWeatherMap API.';
      }
    });

    dom['clear-api-key-btn'].addEventListener('click', () => {
      state.settings.openWeatherApiKey = '';
      state.settings.apiProvider = 'open-meteo';
      dom['api-key-input'].value = '';
      dom['setting-api-provider'].value = 'open-meteo';
      dom['api-feedback-msg'].textContent = 'API key cleared. Reverted to Open-Meteo.';
      savePersistedState();
      updateProviderBadges();
      loadWeatherForCity(state.currentCity, true);
    });

    dom['settings-save-current-btn'].addEventListener('click', () => {
      const exists = state.savedCities.some(
        (c) => c.name.toLowerCase() === state.currentCity.name.toLowerCase() && (c.country || '') === (state.currentCity.country || '')
      );
      if (!exists) {
        state.savedCities.unshift({ ...state.currentCity });
        savePersistedState();
        renderHeaderAndHero();
        renderSavedCitiesUI();
      }
    });

    dom['reset-settings-btn'].addEventListener('click', () => {
      state.settings = { ...DEFAULT_SETTINGS };
      state.savedCities = [...DEFAULT_SAVED_CITIES];
      syncSettingsFormUI();
      applyAutoRefresh(0);
      savePersistedState();
      loadWeatherForCity(state.currentCity, true);
      showStatusBanner('Settings reset to default values.', 'info');
      setTimeout(hideStatusBanner, 2500);
    });

    // Global click outside popovers
    document.addEventListener('click', (e) => {
      if (!dom['saved-cities-popover'].contains(e.target) && !dom['location-dropdown-btn'].contains(e.target)) {
        closeSavedPopover();
      }
      if (!dom['search-form'].contains(e.target)) {
        closeSearchSuggestions();
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMobileSidebar();
        closeSavedPopover();
        closeSearchSuggestions();
        return;
      }

      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === '/') {
        e.preventDefault();
        dom['city-search-input'].focus();
      } else if (e.key === 'r' || e.key === 'R') {
        loadWeatherForCity(state.currentCity, true);
      } else if (e.key === 'u' || e.key === 'U') {
        applyTempUnit(state.settings.tempUnit === 'C' ? 'F' : 'C');
      }
    });

    window.addEventListener('resize', () => {
      if (state.activeSection === 'maps') {
        drawRadarCanvas();
      }
    });
  }

  /* ========================================================================
     Initialization
     ======================================================================== */

  function init() {
    cacheDom();
    loadPersistedState();
    syncSettingsFormUI();
    applyAutoRefresh(state.settings.autoRefreshMs);
    bindEvents();
    renderSavedCitiesUI();
    renderClock();
    state.clockTimerId = setInterval(renderClock, 30000);
    loadWeatherForCity(state.currentCity);
  }

  document.addEventListener('DOMContentLoaded', init);
})();

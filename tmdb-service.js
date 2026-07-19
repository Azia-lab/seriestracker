(function () {
  "use strict";

  const config = window.SeriesTrackerTMDBConfig;
  if (!config) {
    throw new Error("TMDB configuration is unavailable.");
  }

  const requestCache = new Map();
  const statusTranslations = Object.freeze({
    "Returning Series": "مستمر",
    Ended: "منتهي",
    "In Production": "قيد الإنتاج",
    Canceled: "ملغى",
    Cancelled: "ملغى",
    Pilot: "حلقة تجريبية",
    Planned: "مخطط له",
  });
  const networkOptions = Object.freeze(
    [
      { id: 213, name: "Netflix" },
      { id: 49, name: "HBO" },
      { id: 2552, name: "Apple TV+" },
      { id: 1024, name: "Prime Video" },
      { id: 2739, name: "Disney+" },
      { id: 453, name: "Hulu" },
      { id: 174, name: "AMC" },
      { id: 4330, name: "Paramount+" },
      { id: 3353, name: "Peacock" },
      { id: 3626, name: "Shahid" },
      { id: 1675, name: "OSN+" },
    ].map((network) => Object.freeze(network))
  );
  const discoverSortValues = new Set([
    "first_air_date.asc",
    "first_air_date.desc",
    "name.asc",
    "name.desc",
    "popularity.asc",
    "popularity.desc",
    "vote_average.asc",
    "vote_average.desc",
  ]);

  class TMDBRequestError extends Error {
    constructor(status = 0, cause = null) {
      super("TMDB request failed.");
      this.name = "TMDBRequestError";
      this.status = status;
      this.cause = cause;
    }
  }

  function normalizeText(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function requirePositiveInteger(value, label) {
    const number = Number(value);
    if (!Number.isInteger(number) || number <= 0) {
      throw new TypeError(`${label} must be a positive integer.`);
    }
    return number;
  }

  function requireSeasonNumber(value) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0) {
      throw new TypeError("Season number must be a non-negative integer.");
    }
    return number;
  }

  function buildImageUrl(filePath, size = "w500") {
    const path = normalizeText(filePath);
    return path ? `${config.imageBaseUrl}/${size}${path}` : null;
  }

  function getYear(dateValue) {
    const date = normalizeText(dateValue);
    return /^\d{4}/.test(date) ? date.slice(0, 4) : "غير محدد";
  }

  function getRating(value) {
    const rating = Number(value);
    return Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : "—";
  }

  function getDetailsUrl(seriesId) {
    return `series-details.html?id=${encodeURIComponent(seriesId)}`;
  }

  function createRequestUrl(path, params = {}) {
    const normalizedPath = String(path).replace(/^\/+/, "");
    const url = new URL(`${config.apiBaseUrl}/${normalizedPath}`);

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });

    return url;
  }

  async function performRequest(path, { params = {}, signal } = {}) {
    try {
      const response = await fetch(createRequestUrl(path, params), {
        headers: {
          accept: "application/json",
          Authorization: `Bearer ${config.readAccessToken}`,
        },
        signal,
      });

      if (!response.ok) {
        throw new TMDBRequestError(response.status);
      }

      return await response.json();
    } catch (error) {
      if (error?.name === "AbortError" || error instanceof TMDBRequestError) {
        throw error;
      }
      throw new TMDBRequestError(0, error);
    }
  }

  function getCachedRequest(cacheKey, requestFactory) {
    if (requestCache.has(cacheKey)) {
      return requestCache.get(cacheKey);
    }

    const request = Promise.resolve()
      .then(requestFactory)
      .catch((error) => {
        requestCache.delete(cacheKey);
        throw error;
      });

    requestCache.set(cacheKey, request);
    return request;
  }

  function throwIfAborted(signal) {
    if (!signal?.aborted) {
      return;
    }
    const error = new Error("The operation was aborted.");
    error.name = "AbortError";
    throw error;
  }

  async function getArabicGenreMap() {
    const payload = await getCachedRequest("genres:tv:ar", () =>
      performRequest("genre/tv/list", { params: { language: config.arabicLanguage } })
    );
    return new Map((payload.genres || []).map((genre) => [genre.id, normalizeText(genre.name)]));
  }

  async function getTVGenres() {
    const genreMap = await getArabicGenreMap();
    return Array.from(genreMap, ([id, name]) => ({ id: Number(id), name }));
  }

  function isAnimeRecord(item) {
    const genres = Array.isArray(item.genre_ids)
      ? item.genre_ids
      : Array.isArray(item.genres)
        ? item.genres.map((genre) => genre.id)
        : [];
    return normalizeText(item.original_language).toLowerCase() === "ja" && genres.some((genreId) => Number(genreId) === 16);
  }

  function excludeAnimeResults(response) {
    return { ...response, results: response.results.filter((series) => !series.isAnime) };
  }

  function normalizeSummary(item, genreMap, { preferOriginalName = false } = {}) {
    const localizedName = normalizeText(item.name);
    const originalName = normalizeText(item.original_name);
    const name = preferOriginalName
      ? originalName || localizedName || "Untitled TV Show"
      : localizedName || originalName || "Untitled TV Show";
    const genreIds = Array.isArray(item.genre_ids) ? item.genre_ids : [];

    return {
      id: Number(item.id),
      name,
      originalName: normalizeText(item.original_name),
      year: getYear(item.first_air_date),
      firstAirDate: normalizeText(item.first_air_date),
      rating: getRating(item.vote_average),
      ratingValue: Number(item.vote_average) || 0,
      voteCount: Number(item.vote_count) || 0,
      popularity: Number(item.popularity) || 0,
      isAnime: isAnimeRecord(item),
      genreIds,
      genres: genreIds.map((genreId) => genreMap.get(genreId)).filter(Boolean),
      posterPath: normalizeText(item.poster_path),
      backdropPath: normalizeText(item.backdrop_path),
      posterUrl: buildImageUrl(item.poster_path, "w500"),
      backdropUrl: buildImageUrl(item.backdrop_path, "w1280"),
      overview: normalizeText(item.overview),
      detailsUrl: getDetailsUrl(item.id),
    };
  }

  async function normalizeList(payload, options = {}) {
    const genreMap = await getArabicGenreMap();
    return {
      page: Number(payload.page) || 1,
      totalPages: Math.min(Number(payload.total_pages) || 1, 500),
      totalResults: Number(payload.total_results) || 0,
      results: (payload.results || [])
        .map((item) => normalizeSummary(item, genreMap, options))
        .filter((item) => item.id),
    };
  }

  async function getList(path, { page = 1, signal, cacheKey } = {}) {
    const params = {
      include_adult: false,
      language: config.englishLanguage,
      page,
    };
    const payload = cacheKey
      ? await getCachedRequest(`${cacheKey}:${page}`, () => performRequest(path, { params }))
      : await performRequest(path, { params, signal });
    return normalizeList(payload);
  }

  async function searchTV(query, { page = 1, signal } = {}) {
    const normalizedQuery = normalizeText(query);
    if (normalizedQuery.length < 2) {
      return { page: 1, totalPages: 0, totalResults: 0, results: [] };
    }

    const isArabicQuery = /[\u0600-\u06ff]/.test(normalizedQuery);
    const language = isArabicQuery ? config.arabicLanguage : config.englishLanguage;
    const cacheKey = `search:${language}:${page}:${normalizedQuery.toLocaleLowerCase()}`;
    throwIfAborted(signal);
    const payload = await getCachedRequest(cacheKey, () =>
      performRequest("search/tv", {
        params: {
          include_adult: false,
          language,
          page,
          query: normalizedQuery,
        },
      })
    );
    throwIfAborted(signal);
    return normalizeList(payload, { preferOriginalName: isArabicQuery });
  }

  function normalizeFilterIds(values) {
    if (!Array.isArray(values)) {
      return [];
    }
    return values.map(Number).filter((value) => Number.isInteger(value) && value > 0);
  }

  async function discoverTV({
    page = 1,
    sortBy = "popularity.desc",
    genreIds = [],
    networkIds = [],
    networkId = null,
    year = null,
    signal,
  } = {}) {
    const normalizedSort = discoverSortValues.has(sortBy) ? sortBy : "popularity.desc";
    const normalizedGenres = normalizeFilterIds(genreIds);
    const normalizedNetworks = normalizeFilterIds(
      Array.isArray(networkIds) && networkIds.length ? networkIds : [networkId]
    );
    const normalizedYear = Number(year);
    const params = {
      include_adult: false,
      include_null_first_air_dates: false,
      language: config.englishLanguage,
      page,
      sort_by: normalizedSort,
      with_genres: normalizedGenres.length ? normalizedGenres.join("|") : null,
      with_networks: normalizedNetworks.length ? normalizedNetworks.join("|") : null,
      first_air_date_year:
        Number.isInteger(normalizedYear) && normalizedYear >= 1900 ? normalizedYear : null,
      "vote_count.gte":
        normalizedSort === "vote_average.desc"
          ? 1000
          : normalizedSort === "vote_average.asc"
            ? 20
            : null,
    };

    const cacheKey = `discover:${new URLSearchParams(
      Object.entries(params)
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([key, value]) => [key, String(value)])
    ).toString()}`;
    throwIfAborted(signal);
    const payload = await getCachedRequest(cacheKey, () => performRequest("discover/tv", { params }));
    throwIfAborted(signal);
    return normalizeList(payload);
  }

  async function getPopularTV(options = {}) {
    const response = await getList("tv/popular", { ...options, cacheKey: options.signal ? null : "popular" });
    const filteredResponse = excludeAnimeResults(response);
    return {
      ...filteredResponse,
      results: filteredResponse.results.filter((series) => series.voteCount >= 3000 && series.ratingValue >= 6.5),
    };
  }

  async function getTopRatedTV({ page = 1, signal } = {}) {
    const params = {
      include_adult: false,
      include_null_first_air_dates: false,
      language: config.englishLanguage,
      page,
      sort_by: "vote_average.desc",
      "vote_count.gte": 10000,
    };
    const payload = signal
      ? await performRequest("discover/tv", { params, signal })
      : await getCachedRequest(`top-rated:10000:${page}`, () => performRequest("discover/tv", { params }));
    return excludeAnimeResults(await normalizeList(payload));
  }

  async function getTrendingTV({ page = 1, signal, timeWindow = "week" } = {}) {
    const windowValue = timeWindow === "day" ? "day" : "week";
    const response = await getList(`trending/tv/${windowValue}`, {
      page,
      signal,
      cacheKey: signal ? null : `trending:${windowValue}`,
    });
    return excludeAnimeResults(response);
  }

  function getEnglishTVRecord(seriesId) {
    const id = requirePositiveInteger(seriesId, "Series id");
    return getCachedRequest(`tv-record:en:${id}`, () =>
      performRequest(`tv/${id}`, { params: { language: config.englishLanguage } })
    );
  }

  async function getTVFilterMetadata(seriesId) {
    const id = requirePositiveInteger(seriesId, "Series id");
    const record = await getEnglishTVRecord(id);
    return {
      id,
      seasonCount: Number(record.number_of_seasons) || 0,
      networkIds: (record.networks || []).map((network) => Number(network.id)).filter(Boolean),
    };
  }

  async function enrichTVResults(seriesList, { concurrency = 4 } = {}) {
    const items = Array.isArray(seriesList) ? seriesList : [];
    const results = new Array(items.length);
    const workerCount = Math.min(Math.max(1, Number(concurrency) || 1), items.length);
    let nextIndex = 0;

    async function enrichNext() {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        const series = items[index];
        try {
          const metadata = await getTVFilterMetadata(series.id);
          results[index] = { ...series, ...metadata };
        } catch {
          results[index] = { ...series, seasonCount: Number(series.seasonCount) || 0, networkIds: [] };
        }
      }
    }

    await Promise.all(Array.from({ length: workerCount }, enrichNext));
    return results;
  }

  function translateStatus(status) {
    return statusTranslations[normalizeText(status)] || "غير معروف";
  }

  function getEnglishSeasonName(season) {
    const seasonNumber = Number(season.season_number);
    if (seasonNumber === 0) {
      return "Special Episodes";
    }
    return normalizeText(season.name) || `Season ${seasonNumber}`;
  }

  async function getTVDetails(seriesId) {
    const id = requirePositiveInteger(seriesId, "Series id");
    return getCachedRequest(`tv-details:${id}`, async () => {
      const [english, arabic, genreMap, watchProviders] = await Promise.all([
        getEnglishTVRecord(id),
        performRequest(`tv/${id}`, { params: { language: config.arabicLanguage } }),
        getArabicGenreMap(),
        performRequest(`tv/${id}/watch/providers`).catch(() => ({ results: {} })),
      ]);

      const arabicGenres = new Map((arabic.genres || []).map((genre) => [genre.id, normalizeText(genre.name)]));
      const genres = (english.genres || [])
        .map((genre) => arabicGenres.get(genre.id) || genreMap.get(genre.id) || normalizeText(genre.name))
        .filter(Boolean);

      return {
        id,
        name: normalizeText(english.name) || normalizeText(english.original_name) || "Untitled TV Show",
        overview:
          normalizeText(arabic.overview) ||
          normalizeText(english.overview) ||
          "لا يتوفر وصف لهذا المسلسل حاليًا.",
        rating: getRating(english.vote_average),
        ratingValue: Number(english.vote_average) || 0,
        voteCount: Number(english.vote_count) || 0,
        year: getYear(english.first_air_date),
        firstAirDate: normalizeText(english.first_air_date),
        seasonCount: Number(english.number_of_seasons) || 0,
        episodeCount: Number(english.number_of_episodes) || 0,
        networkIds: (english.networks || []).map((network) => Number(network.id)).filter(Boolean),
        watchProviders: (watchProviders.results?.SA?.flatrate || []).map((provider) => ({
          id: Number(provider.provider_id),
          name: normalizeText(provider.provider_name),
        })),
        isAnime: isAnimeRecord(english),
        status: translateStatus(english.status),
        genres,
        posterPath: normalizeText(english.poster_path),
        backdropPath: normalizeText(english.backdrop_path),
        posterUrl: buildImageUrl(english.poster_path, "w500"),
        backdropUrl: buildImageUrl(english.backdrop_path, "w1280"),
        detailsUrl: getDetailsUrl(id),
        seasons: (english.seasons || [])
          .map((season) => ({
            id: Number(season.id),
            number: Number(season.season_number),
            name: getEnglishSeasonName(season),
            episodeCount: Number(season.episode_count) || 0,
            airDate: normalizeText(season.air_date),
            posterUrl: buildImageUrl(season.poster_path, "w300"),
          }))
          .sort((first, second) => first.number - second.number),
      };
    });
  }

  async function getSeasonDetails(seriesId, seasonNumber) {
    const id = requirePositiveInteger(seriesId, "Series id");
    const number = requireSeasonNumber(seasonNumber);

    return getCachedRequest(`season:${id}:${number}`, async () => {
      const season = await performRequest(`tv/${id}/season/${number}`, {
        params: { language: config.englishLanguage },
      });

      return {
        id: Number(season.id),
        number,
        name: number === 0 ? "Special Episodes" : normalizeText(season.name) || `Season ${number}`,
        episodes: (season.episodes || []).map((episode) => ({
          id: Number(episode.id),
          number: Number(episode.episode_number),
          name: normalizeText(episode.name) || `Episode ${episode.episode_number}`,
          airDate: normalizeText(episode.air_date),
        })),
      };
    });
  }

  function isAbortError(error) {
    return error?.name === "AbortError";
  }

  function getErrorMessage(error, notFoundMessage = "لم يتم العثور على المسلسل المطلوب.") {
    if (isAbortError(error)) {
      return "";
    }
    if (error?.status === 404) {
      return notFoundMessage;
    }
    if (error?.status === 401 || error?.status === 403) {
      return "تعذر الوصول إلى بيانات المسلسلات حاليًا.";
    }
    if (error?.status === 0) {
      return "تعذر الاتصال بخدمة المسلسلات. تحقق من اتصال الإنترنت وحاول مرة أخرى.";
    }
    return "تعذر تحميل البيانات حاليًا. حاول مرة أخرى لاحقًا.";
  }

  window.SeriesTrackerTMDB = Object.freeze({
    buildImageUrl,
    discoverTV,
    enrichTVResults,
    getDetailsUrl,
    getErrorMessage,
    getPopularTV,
    getSeasonDetails,
    getTopRatedTV,
    getTrendingTV,
    getTVGenres,
    getTVDetails,
    isAbortError,
    placeholderImage: config.placeholderImage,
    networkOptions,
    searchTV,
  });
})();

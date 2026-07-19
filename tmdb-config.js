(function () {
  "use strict";

  const config = Object.freeze({
    apiBaseUrl: "https://api.themoviedb.org/3",
    imageBaseUrl: "https://image.tmdb.org/t/p",
    readAccessToken: "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI3YzM2OGNiNjA5ZjcyNGIzMzViNDJmNDA2NTJiN2FiMSIsIm5iZiI6MTc4MzcyMDI5NC4yMDgsInN1YiI6IjZhNTE2OTY2ZjlkZTY5ZmRjYzYxMjBiZSIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.u-57JHPgPnHXkS00IqDYTMy_3goTeJ8yhooSPxC4hfQ",
    englishLanguage: "en-US",
    arabicLanguage: "ar-SA",
    placeholderImage: "logo/series.png",
  });

  Object.defineProperty(window, "SeriesTrackerTMDBConfig", {
    configurable: false,
    enumerable: false,
    value: config,
    writable: false,
  });
})();

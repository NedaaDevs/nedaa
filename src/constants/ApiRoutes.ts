export const PRAYER_TIMES = {
  BASE: "/prayers",
  get GET_PRAYER_TIMES() {
    return `${this.BASE}`;
  },
  get PROVIDERS() {
    return `${this.BASE}/providers`;
  },
};

export const GEOCODE = {
  REVERSE: `/locations/reverse-geocode`,
};

export const SURVEYS = {
  SUBMIT: `/surveys`,
};

export const APP_RELEASES = {
  LATEST: `/app/releases/latest`,
};

import { DEFAULT_UI_LANGUAGE } from '../i18n/translate-app.initializer';

export enum Licenses {
  CC0 = 'CC0',
  CC_BY = 'CC-BY',
  CC_BY_SA = 'CC-BY-SA',
  CC_BY_ND = 'CC-BY-ND',
  CC_BY_NC = 'CC-BY-NC',
  CC_BY_NC_SA = 'CC-BY-NC-SA',
  CC_BY_NC_ND = 'CC-BY-NC-ND',
}

/* eslint-disable @typescript-eslint/no-duplicate-enum-values */
export enum LicensesColors {
  'CC0' = '#00bc7d',
  'CC-BY' = '#00bc7d',
  'CC-BY-SA' = '#fe9a00',
  'CC-BY-ND' = '#fe9a00',
  'CC-BY-NC' = '#fe9a00',
  'CC-BY-NC-SA' = '#fb2c36',
  'CC-BY-NC-ND' = '#fb2c36',
}

const LicenseDeedUrls: Record<Licenses, string> = {
  [Licenses.CC0]: 'https://creativecommons.org/publicdomain/zero/1.0/',
  [Licenses.CC_BY]: 'https://creativecommons.org/licenses/by/4.0/',
  [Licenses.CC_BY_SA]: 'https://creativecommons.org/licenses/by-sa/4.0/',
  [Licenses.CC_BY_ND]: 'https://creativecommons.org/licenses/by-nd/4.0/',
  [Licenses.CC_BY_NC]: 'https://creativecommons.org/licenses/by-nc/4.0/',
  [Licenses.CC_BY_NC_SA]: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  [Licenses.CC_BY_NC_ND]: 'https://creativecommons.org/licenses/by-nc-nd/4.0/',
};

/** The license's deed on creativecommons.org, in the given UI language; null for an unknown code. */
export function licenseDeedUrl(license: string, lang: string | undefined): string | null {
  if (!Object.hasOwn(LicenseDeedUrls, license)) return null;
  return `${LicenseDeedUrls[license as Licenses]}deed.${lang || DEFAULT_UI_LANGUAGE}`;
}

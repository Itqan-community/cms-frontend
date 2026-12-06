/**
 * How the landing pages name the package-manager CLI (C11): the package is `quran-pm` (npm, PyPI,
 * Homebrew; `quran_pm` on pub.dev) and its command is `quran-pm` (`quran` is an alias).
 */
export const CLI = {
  command: 'quran-pm',
  npm: 'npm install --save-dev quran-pm',
  brew: 'brew install itqan-community/tap/quran-pm',
  pipx: 'pipx install quran-pm',
  uv: 'uv tool install quran-pm',
  dart: 'dart pub global activate quran_pm',
  action: 'itqan-community/setup-quran-pm@v1',
} as const;

/** The public API host shown in the curl examples (the API hosts do not move with the rebrand). */
export const PUBLIC_API_URL = 'https://api.cms.itqan.dev';

export const CONTACT_EMAIL = 'connect@itqan.dev';

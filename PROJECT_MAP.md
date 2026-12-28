# PROJECT_MAP — Fanar Frontend

> Last updated: 2026-08-30 Generated for AI-assisted development. Provide this doc to any LLM to
> give full project context.

---

## [TECH_STACK]

| Layer        | Technology                                                  | Version          |
| ------------ | ----------------------------------------------------------- | ---------------- |
| Framework    | Angular (standalone components)                             | ^20.3.7          |
| Language     | TypeScript                                                  | ~5.9.2           |
| UI Library   | NG-ZORRO (Ant Design for Angular)                           | ^20.3.1          |
| Icons        | @ng-icons/lucide                                            | ^32.5.0          |
| i18n         | @ngx-translate/core                                         | ^17.0.0          |
| Styling      | LESS                                                        | ^4.2.0           |
| Auth Backend | django-allauth (headless SPA mode)                          | —                |
| Monitoring   | Sentry                                                      | ^10.47.0         |
| Analytics    | Google Analytics (gtag)                                     | —                |
| Web Vitals   | web-vitals                                                  | ^5.1.0           |
| QR Codes     | qrcode                                                      | ^1.5.4           |
| Charts       | echarts (tree-shaken, lazy) + ngx-echarts (Angular 20 line) | ^6.1.0 / ^20.0.2 |
| State Mgmt   | RxJS + Angular Signals                                      | ~7.8.0           |
| Testing      | Karma + Jasmine                                             | —                |
| Linting      | ESLint (flat config) + Prettier                             | —                |
| Commit       | Commitlint (conventional commits) + Husky + lint-staged     | —                |
| Package Mgr  | npm / pnpm                                                  | —                |
| Deployment   | Cloudflare Pages (+ Pages Functions for staging API proxy)  | —                |

---

## [SYSTEM_FLOW]

### High-Level Architecture

```
User Browser
    |
    |-- Angular SPA (standalone components, Signals)
    |       |
    |       |-- Auth Layer (django-allauth headless)
    |       |       POST /auth/* -> Django allauth
    |       |       Token storage: localStorage (sessionToken + JWTs) + cross-tab sync
    |       |
    |       |-- CMS API Layer (HttpClient + interceptors)
    |       |       GET/POST /cms-api/* -> Django REST API
    |       |
    |       |-- Admin Portal Layer
    |               GET/POST /portal/* -> Django admin API
    |
    |-- Sentry (error monitoring)
    |-- Google Analytics (usage tracking)
    |-- Cloudflare Pages (hosting, CD; staging API proxy via `functions/`)
```

### Authentication Flow (django-allauth headless SPA)

```
1. APP_INITIALIZER fires AuthService.bootstrapOnce() without awaiting (public pages paint immediately).
2. Hydrate: if sessionToken + localStorage.user exist, set provisional currentUser (incl. permissions)
   so admin guards can allow access without unauthorized flash (authReady = provisional OR bootstrapDone).
3. Background validate: GET app `/auth/session` (token if present); if not established, GET browser
   `/auth/session` (credentials). Parallel GET `/config`. On success merge GET `/auth/profile/`
   permissions; on profile failure keep cached permissions. The provisional flag stays set until the
   profile is applied, so guards never wait on it. Applying the profile also PUTs
   `preferred_language` (language of the user's emails) when it differs from the UI language;
   the lang switch reloads the page, so a switch is saved on the next profile load.
   Invalid session with provisional cache → clear; login + SESSION_EXPIRED only when the page needs
   a login (a route behind authGuard, judged once a loading page has landed), public pages stay
   signed out. No answer at all (network down, 5xx, timeout) → keep the token and cached login.
   An answer about a token another tab has replaced or removed meanwhile → ignored.
   `storage` event syncs login/logout across tabs.
4. Public routes never wait; authGuard / portalAccessGuard / permissionGuard wait on authReady.
5. Login: POST /auth/login -> session_token (+ optional JWTs). Interceptor attaches X-Session-Token
   (localStorage first; else readable `sessionid` cookie). Exception: omit on anonymous WebAuthn signup.
   authGuard sends signed-out users to login with `next` = the full URL. A pending step (MFA, …)
   reached via tryNavigateForAuth401 or FLOW_UPDATED keeps that `next` (in-app paths only), so the
   user still ends on it (e.g. `/oauth/authorize?…`).
6. 401 recovery: if was logged in → one shared recheck per session, which finishes even if every
   waiting request is cancelled. Still signed in → retry. Otherwise (ended, or the probe or refresh
   failed) → public CMS GETs clear the session and retry without token, staying on the page; other
   requests clear it and go to login (with `next`, the page) with SESSION_EXPIRED if the page needs a login. A newer sign-in meanwhile → public CMS GETs retry with
   it, other requests fail as they came; answers (incl. 410) about a replaced session change nothing.
   No session token sent → the error as it came, nothing cleared or retried. A stale token while
   logged out → clearStaleClientSession (+ retry public CMS GETs without token).
   A 410 (session gone) while signed in follows the same page rule, not the bus's `/gallery`
   redirect. Another tab changing or removing the token reloads a signed-in tab (once navigation
   lands). Until then the page acts as no one: it clears nothing, reads without the session and
   refuses changes ("reload to continue"). The reloaded tab trusts no cached login until the server
   answers (`auth.checkSessionFirst`); after a sign-out there it stays signed out (no browser-session
   cookie), says "signed out in another tab" (`auth.signedOutInAnotherTab`) and goes to login (with
   `next`) only from a page that needs one. A tab that wasn't signed in checks a token another tab
   stored and adopts its session.
7. OAuth: OauthCallback runs bootstrapSessionAfterOAuthRedirect (browser session then app session).
```

### Content Access Flow (Gallery)

```
1. Gallery page: GET /cms-api/assets/?category=&search=&license_code=
   - cards tag open-access assets, and timed recitations with their `timing_level` (`TimingLevelBadgeComponent`: "توقيت لكل آية" / "Timed per ayah"; also on the asset detail title row)
   - community packages (asset `shelf` set: on a publisher's shelf, not reviewed by Itqan) get an orange "Community" pill (`CommunityBadgeComponent`) on the card and the detail title row; their install command is `quran-pm add <owner>/<shelf>/<slug>`
2. Asset detail: GET /cms-api/assets/{id}/  (includes is_open_access, access_status)
3. No download in the gallery. "Use this asset" card: recitations -> public API docs (API_DOCS_URL);
   other assets -> `quran-pm add <slug> [--language]` + copy (when `package` is set) + quran-pm CLI link,
   plus the API docs link
4. "Request access" (hidden for open-access and approved assets):
   - not logged in -> redirect to login
   - not_requested -> access request modal
   - pending / rejected -> disabled, with a waiting / contact-Itqan hint
5. Access request: POST /cms-api/assets/{id}/request-access/ when access_status is not_requested
   -> refetch GET /cms-api/assets/{id}/ and toast the new access_status
6. Report issue: modal on asset detail -> POST /portal/issue-reports/ `{ asset_id, description, context? }`
   (login required; reporter from session; no portal permission gate on gallery CTA; required
   location via `IssueContextFieldsComponent`: surah + ayah for recitation/text (plus an optional
   word for word-based text), page for mushaf and page-based text (the asset's own page), page
   and/or glyph (at least one) for font, none for program)
```

Portal assets (mushafs, fonts, recitations, text assets) expose `is_open_access` and four
distribution-channel flags on create/update (POST/PUT/PATCH) and in list/detail responses:
`in_gallery` (Itqan gallery), `in_public_api` (developers' public API), `in_cli` (quran-pm CLI),
`in_tenants` ("Publisher website": the publisher's tenant site/API). List filter:
`is_open_access=true|false`. The forms show them as checkboxes (`app-asset-channels-fields`, all on
by default); "Publisher website" appears only when the form's `publisher_id` has `has_website` in
`publishers/me` (it has a domain), and while hidden its control keeps the loaded/default value, so a
save never changes it. List/detail pages show a "Not in …" tag per channel that is off
(`app-asset-channel-tags`). Turning a channel off while developers hold approved/pending access
returns 409 `channel_has_active_consumers` (`extra: {approved_count, pending_count, channels}`); the
form opens a confirm modal and, on OK, re-sends the same request with `confirm_channel_change: true`
(helpers in `features/admin/utils/asset-channels.util.ts`). Programs (mock-only, no backend) still
use the old `restricted_for_tenant` flag.

Every asset form (mushaf, font, text asset, recitation) has a **Draft** switch (`is_draft` control →
`status: 'draft' | 'ready'`, `ADMIN.COMMON.LABEL_DRAFT`). A draft stays in the portal list/detail
with a `TAG_DRAFT` tag; the backend hides it from the gallery, APIs and the quran-pm CLI.

### Admin CRUD Flow (all entities follow same pattern)

```
List  -> GET    /portal/{entity}/
Detail -> GET   /portal/{entity}/{id}/
Create -> POST  /portal/{entity}/  (multipart FormData always for font/mushaf/text asset;
               optional initial version fields: version_number + version_label_en/ar +
               version_summary_en/ar + file; the form's version_name_* go out as version_label_*)
Update -> PUT   /portal/{entity}/{id}/
Delete -> DELETE /portal/{entity}/{id}/

Each entity has: ListComponent, FormComponent (create+edit), DetailComponent
Base class: AdminListBase (src/app/features/admin/utils/admin-list-base.ts)
Create forms for font/mushaf/text asset include shared
`asset-initial-version-fields` (optional on create). Additional versions on detail via
`asset-versions-manager`.
Create forms (font/mushaf/text asset/recitation/reciter) also show
`ai-translate-actions`: POST /portal/ai/translate/ (Gemini free tier, backend-side key)
-> fills only the empty *_en controls from the *_ar ones; "web" mode also writes the
description/bio fields from Wikipedia (backend-side) and lists the source links.
The add/edit version modal (`asset-versions-manager`), the content editor's commit dialog
(`asset-content-grid`) and the create forms' first version (`asset-initial-version-fields`) show
`ai-translate-version-text` for the version name and summary / commit message (same endpoint).
The same request (one Gemini call per click) sends `slug_for` and returns the package `slug`
(not for reciters): it is shown read-only and stored in the form's required `slug` control
(`utils/asset-slug.util.ts`), so Save is blocked until Translate is clicked; when generation
fails the admin types it. Create never calls AI.
```

---

## [ARCHITECTURE]

### Directory Tree (Simplified)

```
cms-frontend/
├── public/                          # Static assets (served at root)
│   ├── assets/                      # images/, icons/, data/ (Quran JSON)
│   └── i18n/                        # en.json, ar.json (~1370 keys each)
├── src/
│   ├── index.html                   # Root HTML (Arabic RTL default, Inter font, theme-loader.js)
│   ├── main.ts                      # Angular bootstrap + Sentry init
│   ├── styles.less                  # Global utilities (sr-only, card, flex)
│   ├── theme.less                   # CSS vars (+ html[data-theme='dark'] values) + NG-ZORRO overrides
│   ├── antd.less / antd-dark.less   # NG-ZORRO base CSS, light (injected) / dark (lazy, unhashed)
│   ├── environments/                # 5 env configs (default/prod/staging/local/publisher)
│   └── app/
│       ├── app.ts                   # Root component (i18n init, lang switch, header)
│       ├── app.html                 # <app-header /> + <router-outlet>
│       ├── app.config.ts            # All providers (HTTP interceptors, auth bootstrap, i18n, Sentry)
│       ├── app.routes.ts            # Complete route table
│       ├── core/                    # Auth, interceptors, guards, constants, enums, services
│       ├── features/                # 8 feature modules (admin, gallery, mushaf, publishers, etc.)
│       ├── shared/                  # 16 reusable components + 2 utils
│       └── icons/                   # Lucide icon registry (67 icons)
├── angular.json                     # Build config (4 environments, LESS, assets)
├── netlify.toml                     # Deploy config + security headers
├── tsconfig.json / .app / .spec     # TypeScript config (strict, ES2022)
├── eslint.config.js                 # Flat ESLint config
└── .commitlintrc.json, .husky/      # Git hooks (commit-msg, pre-commit, pre-push)
```

### Core Layer (`src/app/core/`)

| Subdirectory     | Contents                                                                                                                                                                       | Purpose                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `auth/`          | 21 pages + 1 service + 3 guards + headless API module (20+ files)                                                                                                              | Full django-allauth headless SPA integration                                                                          |
| `auth/headless/` | `HeadlessAuthApiService` (~60 methods), `HeadlessAppTokenService`, types, hooks, WebAuthn utils, CSRF utils, provider redirect                                                 | allauth headless contract implementation                                                                              |
| `constants/`     | `BREAKPOINTS`, `NAV_LINKS`                                                                                                                                                     | Responsive breakpoints + navigation link definitions                                                                  |
| `enums/`         | `Categories` (text/recitation/font/program) + `GALLERY_TEXT_TAGS` (tafsir/translation gallery filters, sent as `tag`) + `assetKindIcon`, `Licenses` (CC0-CC-BY-NC-ND + colors) | Content categorization and licensing                                                                                  |
| `guards/`        | `publisherHostGuard`                                                                                                                                                           | Blocks publisher subdomain visitors from CMS routes                                                                   |
| `interceptors/`  | 6 interceptors (credentials, CSRF response, app-session-token, headers/global, auth-error, error)                                                                              | HTTP pipeline: session token, CSRF, error handling, Sentry                                                            |
| `sentry/`        | chunk-load recovery, `beforeSend` noise filter, app ErrorHandler wrapper                                                                                                       | Benign network/chunk failures: one-time reload + drop from Sentry                                                     |
| `services/`      | `GoogleAnalyticsService`, `WebVitalsService`, `ViewportService`                                                                                                                | Analytics, Core Web Vitals, responsive viewport detection                                                             |
| `utils/`         | `csrf.util.ts`, `single-media-playback.ts`                                                                                                                                     | Django CSRF (same-origin cookies + cross-origin override); one audio/video plays at a time app-wide (app initializer) |

### Interceptor Pipeline (order matters)

```
Request: credentialsInterceptor -> csrfResponseInterceptor
         -> appSessionTokenInterceptor (X-Session-Token only) -> headersInterceptor (CSRF + Accept-Language)
Response: authErrorInterceptor -> errorInterceptor
```

`409` + `unverified_email` on `/auth/app/v1/*`: no global error toast, no Sentry; pages redirect to
`/account/verify-email?reason=unverified_email` (login/register/security settings) with copy on
verify-email.

HTTP `status === 0` (network abort / offline): suppressed from Sentry in `authErrorInterceptor`;
user toast still via `error.interceptor` (`ERRORS.NETWORK_ERROR`).

### Sentry (noise + recovery)

- Init: `main.ts` — `beforeSend` drops chunk/module-import failures and status-0 HTTP noise
  (`core/sentry/sentry-before-send.util.ts`).
- ErrorHandler: `createAppSentryErrorHandler()` — one-time `location.reload()` on lazy chunk /
  module-import failure (`sessionStorage` flag), then delegates to Sentry.
- Successful bootstrap clears the chunk-recovery flag so a later deploy mismatch can recover once.

### Auth Architecture (django-allauth headless SPA)

```
AllauthAuthChangeBus (event bus)
       |
HeadlessAuthApiService (HTTP client for /auth/*)
       |
AuthService (orchestrator + state management via Signals)
       |
  |---------|---------|---------|
Pages   Guards    Interceptors   Utils
(22)   (3)       (6)           (route-query, CSRF)
```

**Token management:**

- `session_token` / continuity: resolved via `HeadlessAppTokenService.getSessionToken()` — prefer
  localStorage (`sessionToken`, shared across tabs); if empty, readable `sessionid` cookie → copied
  into localStorage on read; one-time migration from legacy `sessionStorage`
- `access_token` + `refresh_token` -> localStorage (JWT for CMS API)
- `csrftoken` cookie (same-origin) OR in-memory override (cross-origin)
- `AuthService` CMS API helpers: `GET/POST/PATCH/DELETE` `API_BASE_URL/api-keys/…` with the same
  `X-Session-Token`/CSRF interceptor stack; used by **`/account/api-keys`** (developer key UI).

**Auth pages (lazy-loaded under `/account/*`):** Login, Register, ForgotPassword, ResetPassword,
ChangePassword, ChangeEmail, Logout, LoginByCode (2-step), MFA (TOTP/WebAuthn/RecoveryCodes),
Reauthenticate (3 modes), VerifyEmail, ProviderSignup, Passkey (3 modes), OAuthCallback,
ManageProviders, SecuritySettings (TOTP / recovery codes: GET may omit plaintext; one-time POST
merge + redacted UX), Sessions, ApiKeys (`/account/api-keys`: list/create/rename/revoke/delete),
Trust, Profile (incl. Connected apps: MCP connections list + revoke), CompleteProfile

**Auth guards:** `authGuard` (requires auth), `guestGuard` (blocks authenticated users),
`profileCompletedGuard` (requires completed profile)

### Route Map

| Path                                    | Component                   | Guards                                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------- | --------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                     | `EntryPage`                 | `publisherHostGuard`                     | Landing (B9): "who are you?" toggle (publisher/developer), build-time counts; publisher hosts go to `/gallery`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/for-publishers`                       | `ForPublishersPage`         | `publisherHostGuard`                     | Publisher journey + feature showcase + contact form (`POST /cms-api/publisher-inquiries/`) + connect@itqan.dev                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/for-developers`                       | `ForDevelopersPage`         | `publisherHostGuard`                     | Developer journey (discover/try/integrate/ship/update), stack tabs with `quran-pm` commands, feature showcase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/gallery`                              | `GalleryPage`               | —                                        | Main listing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/gallery/asset/:id`                    | `AssetDetailsPage`          | —                                        | Detail + access request + "Use this asset" (API / quran-pm CLI) + report issue modal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/publishers`                           | `PublishersPage`            | `publisherHostGuard`                     | Stub                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/publisher/:id`                        | `PublisherDetailsPage`      | `publisherHostGuard`                     | Detail + filtered assets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/reciters`                             | `RecitersPage`              | —                                        | Public reciter directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/reciters/:slug`                       | `ReciterDetailsPage`        | —                                        | Reciter profile + recitations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/mushaf`                               | `SurahIndexPage`            | `authGuard`, `publisherHostGuard`        | **Temporarily hidden** — route + `NAV.MUSHAF` commented out; code kept in `features/mushaf/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/mushaf/:surahId`                      | `SurahViewPage`             | `authGuard`, `publisherHostGuard`        | **Temporarily hidden** (same as `/mushaf`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/mushaf/:surahId/:ayahNumber`          | `AyahFocusPage`             | `authGuard`, `publisherHostGuard`        | **Temporarily hidden** (same as `/mushaf`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/content-standards`                    | `UsageStandardsPage`        | `publisherHostGuard`                     | Content guidelines                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/unauthorized`                         | `UnauthorizedPage`          | —                                        | Card UX; CTA + 5s countdown auto-redirect to `/gallery`; `hideHeader`; dir name typo `unautorized/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/complete-profile`                     | `CompleteProfilePage`       | `authGuard`                              | Profile completion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/oauth/authorize`                      | `OAuthAuthorizeComponent`   | `authGuard`                              | Consent for apps (Claude, …) connecting to Fanar over MCP; `hideHeader`; signed-out users return here with the full query after login                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/account`                              | `DeveloperDashboardPage`    | `authGuard`                              | Developer dashboard (avatar opens it). Header: greeting, email, Edit profile. Overview tab: attention, checklist, then sections "Your assets and reports" (access, reports), "Developer access" (up to 3 keys with active/expiring/expired status; connected AI agents via `app-connected-apps`, hidden when MCP is off) and "Sign-in and security" (password + sign-out-to-reset, 2FA on/off and passkeys from `listAuthenticators`, session count from `getSessions`, sign-in methods, emails; statuses load once, fail silently). Statistics tab (`?tab=stats`, loads on first open): tiles, the full developer usage report (`app-usage-dashboard scope="developer"`, filters in the URL next to `tab`; the Overview leaves them and the hidden report ignores them), failed requests |
| `/account/usage`                        | (redirect)                  | —                                        | Redirects to `/account?tab=stats`, keeping its query params                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/account/access`                       | `DeveloperAccessPage`       | `authGuard`                              | My access requests, `?status=` filter                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/account/reports`                      | `DeveloperReportsPage`      | `authGuard`                              | My issue reports, `?status=` filter                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/account/reports/:id`                  | `DeveloperReportDetailPage` | `authGuard`                              | One report: thread and reply box (hidden once resolved/dismissed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/account/*`                            | (22 auth pages)             | guestGuard/authGuard                     | Auth & account management                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/admin`                                | `AdminLayoutComponent`      | `authGuard`, `portalAccessGuard`         | Permission-based admin shell (`layout/` header + sidebar)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/admin` (default)                      | `AdminHomeComponent`        | —                                        | Asset counts per type (`GET /portal/asset-counts/`) above the permission-filtered module grid                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/admin/publishers`                     | (lazy routes)               | `permissionGuard`                        | Publisher CRUD (staff)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/admin/text-assets`                    | (lazy routes)               | per-route `permissionGuard`              | Text asset CRUD (tafsirs, translations, … by tag)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/admin/tafsirs`, `/admin/translations` | redirect                    | —                                        | Old links → `/admin/text-assets?tag=…` (`:slug` kept)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/admin/recitations`                    | (lazy routes)               | per-route `permissionGuard`              | Recitation CRUD                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/admin/reciters`                       | (lazy routes)               | per-route `permissionGuard`              | Reciter CRUD                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/admin/issues`                         | (lazy routes)               | list: `portal_view_issue_reports`        | Issue reports (list/detail/create/edit/delete); detail/create/edit open: the backend shows a reporter their own report                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/admin/members`                        | (lazy routes)               | `membersAccessGuard`                     | Publisher member list/invite/edit/remove/resend via `/portal/members/` (modal UX on single list)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/admin/roles`                          | (lazy routes)               | `rolesAccessGuard` (`portal_read_group`) | Roles of the selected publisher: create (English + Arabic name), rename, edit permissions, delete via `/portal/groups/`; names and permission labels in the UI language                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/admin/access-requests`                | (lazy routes)               | `accessRequestsAccessGuard`              | Asset access requests list/accept/reject + settings via `/portal/access-requests/` and `/portal/publishers/{id}/access-requests-settings/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/admin/shelves`                        | (lazy routes)               | `portal_manage_shelves`                  | Shelves (community quran-pm package sources) of the selected publisher via `/portal/shelves/`: create, rename, delete, put assets on / take them off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/admin/usage`                          | (lazy routes)               | `portal_read_usage`                      | Usage dashboards (+ admin tabs)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `**`                                    | redirect -> /gallery        | —                                        | Wildcard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

---

## [FEATURES]

### 0. Landing pages (`src/app/features/landing/`)

**Purpose:** The B9 design (mockups v15, deck identity): entry page with a "who are you?" toggle,
publisher and developer journeys, a feature showcase (samples, 5 at a time, no total shown), and the
publisher contact form.

| File                                                        | Type      | Purpose                                                                                                                                 |
| ----------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `pages/entry/entry.page.ts`                                 | Page      | `/`: hero, persona toggle (publisher/developer copy + steps), counts, publisher names                                                   |
| `pages/for-publishers/for-publishers.page.ts`               | Page      | `/for-publishers`: channels card, problems, 4 pillars, live example, journey, showcase, join (email + form)                             |
| `pages/for-developers/for-developers.page.ts`               | Page      | `/for-developers`: type counts, 5 stack tabs (WAI-ARIA tabs) with copyable code, CI + autoupdate, why, showcase                         |
| `components/feature-showcase/feature-showcase.component.ts` | Component | Rotates every 6 s; pauses on hover/focus; stop/start; starts stopped under `prefers-reduced-motion`                                     |
| `components/join-form/join-form.component.ts`               | Component | Contact form (name, organisation, email, content kind, message, hidden honeypot); inline backend error                                  |
| `components/code-block/code-block.component.ts`             | Component | Terminal-style block; copy button copies the commands without `$`                                                                       |
| `data/features.ts`                                          | Data      | Showcase features (copy in `LANDING.FEATURES.ITEMS`); the page never shows the total; ask before adding                                 |
| `data/landing-stats.json` (+ `.ts`)                         | Data      | Counts written by `scripts/generate-landing-stats.mjs` on `prebuild` from the production API; kept as committed if it fails             |
| `data/cli.ts`                                               | Data      | CLI names (`quran-pm` package, `quran-pm` command, `quran` alias, C11) and install commands shown on the pages; API host; contact email |
| `styles/landing.less`                                       | Styles    | Global `fl-*` building blocks (imported by `src/styles.less`) on the `--fanar-*` tokens                                                 |

### 1. Gallery (`src/app/features/gallery/`)

**Purpose:** Browse, search and filter Quranic assets; request access; point to the API / quran-pm
CLI.

| File                                                                | Type       | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `models/assets.model.ts`                                            | Interfaces | `ApiAssets`, `Asset`, `AssetDetails`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `services/assets.service.ts`                                        | Service    | `getAssets(filters)`, `getAssetDetails(id)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `pages/gallery/gallery.page.ts`                                     | Page       | Wrapper title + `<app-assets-listing/>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pages/asset-details/asset-details.page.ts`                         | Page       | Full detail + "Request access" (modal) + "Use this asset" card (`components/asset-get-cta/`: public API docs for recitations; otherwise the quran-pm CLI command when `package` is set, the CLI link and the API docs; a language select above it when the asset has several) + "File structure" (`components/asset-file-structure/`, translations/tafsirs: CSV header, column labels, 3 sample rows, and a language switch above them shared with the language select; the language starts at the UI language when offered — `utils/preferred-language.util.ts` — and follows UI changes until the user picks one) + "Listen to a sample" for recitations (`components/asset-recitation-preview/`, one player per track, one plays at a time; a timed surah gets "Follow along", which opens `components/recitation-follow-along/`: the surah's text with the ayah / sentence / word being recited highlighted, a level switch listing the surah's `timing_levels`, finest first) + "Font preview" for fonts (`components/asset-font-preview/`, Al-Fatiha set in the font via `FontFace`) + snapshot "Content preview" card only when there are snapshots |
| `components/assets-listing/assets-listing.component.ts`             | Component  | Filter state + grid + skeleton + empty state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `components/asset-card/asset-card.component.ts`                     | Component  | Single asset card (icon, license, name, desc, publisher, link)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `components/asset-get-cta/asset-get-cta.component.ts`               | Component  | "Use this asset": recitations -> API docs; others -> `<app-quran-pm-add-command>` (or a CLI link when not installable) + API docs link                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `components/quran-pm-add-command/quran-pm-add-command.component.ts` | Component  | `quran-pm add <slug> [--language]` + copy + "get the CLI" link (GitHub)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `components/developer-journey/developer-journey.component.ts`       | Component  | Discover › Try › Integrate › Ship › Stay updated strip (links to `/for-developers` sections) on the gallery and asset pages; the asset page also pins its install command to the bottom on phones                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**States:** loading (skeleton), empty (no results with/without filters), error, not-found (404),
success.

**Recitation filters (B48):** while recitations are picked, the shared `app-filters` shows
`shared/components/recitation-filters/` (timing level incl. "no timings", qiraah, riwayah with
counts from `GET /recitation-filters/`, the bitrates tracks are served at, also with counts). They
are kept in the URL (`timing_level`, `riwayah`, `qiraah`, `kbps`) and sent as `timing_level` /
`riwayah_id` / `qiraah_id` / `bitrate_kbps`; unpicking recitations clears them. Cards, cover cards
and the asset page show one timing badge per level from `timing_levels`
(`shared/utils/timing-levels.util.ts`).

### 2. Publishers (`src/app/features/publishers/`)

**Purpose:** Publisher profiles and their asset listings.

| File                                                | Type    | Purpose                                               |
| --------------------------------------------------- | ------- | ----------------------------------------------------- |
| `services/publisher.service.ts`                     | Service | `getPublisher(id)`, `getPublisherAssets(id, filters)` |
| `pages/publishers/publishers.page.ts`               | Page    | Stub (placeholder for publisher directory)            |
| `pages/publisher-details/publisher-details.page.ts` | Page    | Publisher info + filtered asset grid                  |

### 3. Admin (`src/app/features/admin/`)

**Purpose:** Full CRUD management portal for all Quranic content entities.

**Layout:** `layout/AdminLayoutComponent` + `AdminSidebarComponent` (shell, hideHeader, fullWidth).
`/admin` renders `pages/admin-home/AdminHomeComponent` with the same permission-filtered module
cards as the sidebar. Above them, `services/asset-counts.service.ts` (`GET /portal/asset-counts/`,
`callerShowsErrors`, inline alert on failure) gives the selected publisher's asset count per type
(drafts included, draft count shown apart); each count links to its list, and text tags link to
`/admin/text-assets?tag=<slug>`. Loaded once per visit: a publisher switch reloads the page.

**Modules (each follows identical CRUD pattern):**

| Module             | Entity                    | Key Models                                        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publishers/`      | Publisher admin           | `Publisher`                                       | CRUD + image upload                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `text-assets/`     | Text asset (by tag)       | `TextAssetItem`, `TextAssetDetails`, `AssetTag`   | CRUD + tags (`AssetTagsService`, first tag prefixes the slug; group templates need `tafsir`) + optional initial version on create (always multipart) + "Columns" card on create for `portal_manage_asset_columns` + `portal_access_all_languages` (keys/labels, reorder, sent as JSON `columns`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `recitations/`     | Recitation (audio)        | `Recitation`, `RecitationQualityOut`              | CRUD + ng-zorro quality tabs (`QualitySwitcherComponent`; per-tab settings dropdown) + quality variants chosen from a fixed quality×effects taxonomy + quality-scoped tracks & timings upload with progress; full bulk upload success redirects to `/gallery/asset/{id}`; partial failure clears validate banner and keeps failed rows for retry; ayah-timing coverage tag (`TimingCoverageTagComponent`: timed / partial % / none, from `timing_status` + ayah counts) in the list's Timing column, the selected quality's timings title and each track row; timing level badge (`TimingLevelBadgeComponent`, from `timing_level`: ayah / word / sentence, only ayah sent today) beside the coverage tag in the Timing column and in the detail hero tags                                                                                                                                                                                                                                                                                                                                                                                                 |
| `reciters/`        | Reciter                   | `Reciter`                                         | CRUD + image upload + death info                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `issues/`          | Issue reports             | `IssueReportOut`                                  | List/filter/detail CRUD via `/portal/issue-reports/`; required per-category `context` (location; optional only when editing a report filed before locations) picked with `components/issue-context-fields/`, sent/formatted by `utils/issue-context.util.ts` (also used by the gallery report modal); detail has a comment thread (`components/issue-comments/`, `GET`/`POST /portal/issue-reports/{id}/comments/`; the backend emails each comment to the reporter, whose email is staff-only — members see the reporter's name via `utils/issue-reporter.util.ts`; the box shows with `portal_reply_issue_reports`, to staff, or on the viewer's own report); sidebar tab and list need `portal_view_issue_reports`, and without it (staff included, as in the list guard) detail and form offer no link to the list (Cancel goes to the report or `/admin`); Edit and Delete follow the backend (`utils/issue-permissions.util.ts`): delete for staff or the reporter while pending, edit also for a triager (the asset's edit permission by category plus view), and the form sends only the fields the user may change (text and location, or status) |
| `members/`         | Publisher members         | `MemberOut`, `GroupListOut`                       | List/invite/update/remove/resend via `/portal/members/`; list shows `group_name`; invite/edit submit `group_id` from `GET /portal/groups/`; scoped by `AdminTenantService.selectedPublisherId()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `roles/`           | Roles (permission groups) | `GroupDetailOut`, `PermissionOut`, `GroupNamesIn` | Single page: table + create modal + editor drawer with the permission checklist from `GET /portal/groups/permissions/`; reloads on language and publisher change; refreshes `AdminTenantService` after saving so the caller's own buttons update. Uses `members/services/groups.service.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `access-requests/` | Asset access requests     | `AccessRequestOut`                                | List/accept/reject + publisher settings (`/portal/publishers/{id}/access-requests-settings/`); detail drawer; permission-gated actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `shelves/`         | Shelves                   | `ShelfOut`, `ShelfDetailOut`                      | Single page: table + create modal + drawer (rename, assets with their `quran-pm add <owner>/<shelf>/<slug>` command); suspended shelves (taken down in Django admin) are read-only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `mushafs/`         | Mushaf portal assets      | `MushafItem`, `MushafDetails`                     | List/detail/create/edit/delete; optional initial version on create; further versions via live `/portal/mushafs/`; permission-gated (`portal_*_mushaf`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `fonts/`           | Font portal assets        | `FontItem`, `FontDetails`                         | Same CRUD pattern via live `/portal/fonts/` (optional initial version on create); permission-gated (`portal_*_font`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `programs/`        | Program portal assets     | `ProgramItem`, `ProgramDetails`                   | Feature code present; route/sidebar/redirect hidden until BE `/portal/programs/` ships; mock via `useProgramsMockApi`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `usage/`           | API Usage analytics       | Request logs                                      | Charts, top endpoints, top entities                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `audio/`           | Audio management          | —                                                 | Routes defined                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `software/`        | Software management       | —                                                 | Routes defined                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

**Recitation tracks upload:** `RecitationTracksUploadOrchestratorService` sends files in 8 MB
multipart parts through one page-wide queue shared by batches and single-file retries. The user
picks how many files upload at once (1–4, default 1 for slow connections) beside the Upload button;
the choice is kept in `localStorage` (`cms.recitationTracksUploadConcurrency`). Every step of a
file's upload (duration probe, start / sign-part / finish calls, PUTs, retry backoff) stops on
Cancel, so a stuck request is cancelled at once and frees its slot; the R2 multipart abort is sent
without waiting for its reply. Before a file starts, `prepareMp3ForUpload`
(`recitations/utils/mp3-length-header.util.ts`) reads its first ~136 KB (past any ID3 tag). An MP3
with no Xing/Info/VBRI length header (B44) gets one added in the browser, byte for byte as the fix
tool / Raqim do it (one Info frame before the first audio frame; audio unchanged): the frames are
counted in 8 MB chunks, the fixed file is uploaded and its exact `duration_ms` sent; the row says
"Length header added" (`lengthHeaderAdded`) and so does the success toast. A variable-bitrate file
without a header can't be fixed this way: its row fails with `UPLOAD_ERRORS.LENGTH_HEADER_MISSING`
and a "How to fix this file" link (`errorHelpUrl`, Raqim). The backend refuses headerless files at
finish (`mp3_length_header_missing`, `extra.fix_url`); that message and link show on the row too.

**Recitation tracks bulk delete:** with `portal_delete_recitation`, the uploaded-files table on the
recitation detail page has a checkbox per row and a page checkbox in the header. The selection
(`selectedTrackIds`) survives paging within one quality; any other reload (quality switch, upload,
delete) clears it. A bar above the table shows the count, "Select all N" (fetches the quality's ids
with `page_size=114`, one track per surah), "Clear selection" and "Delete N". Deletes go through
`DELETE /portal/recitation-tracks/` with all ids in one request (all or none), confirm first (a
stronger text when the whole quality is selected), show the backend's message on failure, and step
back a page when the current one is left empty. Single-row delete uses the same path.

**Recitation versions (B40):** uploads and timing edits are a draft; apps get only a quality's
published version. `RecitationVersionsPanelComponent` (below the tracks on the recitation detail
page, for the selected quality) lists the versions from
`GET /portal/recitations/{slug}/qualities/{quality}/versions/` with their status (awaiting review
n/m approved, approved, published, published before) and the draft changes not yet in a version
(`…/versions/pending/`). "Create version" (`portal_update_recitation`) freezes the draft under the
next `major.minor` (shared `VersionNumberFieldComponent`) with ar/en summaries and optional names.
Each version's changes (one per surah) can be approved or commented, or all approved
(`portal_review_content`, `…/{id}/changes/approve/` and `PATCH …/{id}/changes/{change_id}/`); an
approved version can be published (`portal_publish_content`, `…/{id}/publish/`, a reason when it
rolls back; the parent then reloads the qualities). The published version can be unpublished
(`portal_publish_content`, `…/versions/unpublish/` with a required reason): the quality serves
nothing until a version is published again. The panel is keyed by recitation and quality, and
ignores loads and change lists superseded by a newer request or a collapse. Restore loads a version
into the draft (the parent reloads tracks and qualities); only the newest never-published version
can be deleted (`portal_delete_recitation`). A quality with `published_version: null` shows a "Not
published yet" alert on the detail page and in the panel; list rows with `is_published: false` get a
tag. The parent bumps `refreshKey` on every non-paging tracks reload so the pending list stays
current. **Generated lower qualities:** one entry point, the "Generate lower qualities" button (any
uploaded, non-generated quality). Its modal offers only bitrates below the quality's
`source_bitrate_kbps` (every bitrate while it is null) and holds an "Also make these copies for
every new upload" checkbox, the recitation's `generate_lower_qualities` / `generated_bitrates_kbps`.
On confirm a changed automatic choice is PATCHed first, then the counted tracks are queued; with
nothing to queue (or no tracks yet) the button just saves. The stored choice travels with every
file's finish call (`RecitationTrackGenerationOptions`, passed per job through the orchestrator),
and the upload panel shows a note with its bitrates while it is on. Source rows show "Making copies"
/ "Copies failed" (error in the tooltip, retry via
`POST /portal/recitation-tracks/generate-qualities/`) / "No copies"; while any row on screen is
pending or running, the list and tab counts refresh every 8 s. Generated qualities
(`generated_from_id`) get a "Generated" tab tag and no variant editing; on them the upload panel,
timing upload/delete and the timestamp editor button are hidden and an alert names the source
quality. Source tabs show "Making copies" / "Copies failed" tags from `generating_tracks_count` /
`failed_generation_tracks_count`. For tracks already uploaded, the modal prefills the bitrates from
the recitation default (minus those not below the source), runs a dry-run count
(`POST .../qualities/{slug}/generate-lower-qualities/` with `dry_run: true`) on every change, and
its confirm button queues them; the rows then show the same statuses. **Timing download:** the
timings section's "Download timings" menu lists the selected quality's `timing_levels` (ayah,
sentence, word) and fetches `GET .../qualities/{slug}/timings/export/?level=` as a blob: a zip of
Munajjam v2 files (one per surah plus `khatmah_manifest.json`) built from the draft, re-uploadable
as is. A failed download shows the backend message parsed from the blob body. A failed upload row
shows the backend's message (`formatUploadError`). Copies are drafts made from the draft upload and
follow their source's versions (backend B43 on B40): on a generated quality the versions panel gets
`generatedFrom` (the source's label) and no action permissions, so it only lists versions under an
alert naming the source; on a source, `copies_changed` in the pending changes offers "Create
version" even with no surah changed (`PENDING_COPIES`), which is how copies made later get
published.

**Recitation qualities (variants):** A quality is the same recitation re-rendered at one audio
quality, optionally with added effects. The vocabulary (`RecitationQualityBitrate` × `hasFx`) is
**frontend-owned** and carried in the quality's `name_ar` / `name_en`, because the portal API
accepts only names. `utils/recitation-quality.util.ts` is the single place names are minted
(`formatQualityVariantNames`) and read back (`parseQualityVariant`, which regenerates every
combination and compares rather than pattern-matching, so a quality is only ever claimed as a known
variant when its name is exactly what this app would have produced; free-text qualities stay
unclassified). Consequences: duplicate variants are prevented client-side only; the default quality
reserves its classified variant (or _as-uploaded, no effects_ when unclassified) and may always be
relabelled because its slug stays `default`; non-default classified qualities that already hold
tracks cannot be relabelled, since their slug is the public `?quality=` identifier.
`QualitySwitcherComponent` uses `nz-tabset` (touch-scrollable nav) and is presentational — the
container owns the API calls and the single picker modal. Quality tab menu supports hide/show
(`is_visible`) and set-default (`is_default: true`); default quality cannot be hidden. Backend spec:
`.temp/docs/recitation-folders-backend-spec.md`.

**Shared admin components:**

- `admin-column-picker/` — Column visibility toggles for tables
- `ai-translate-version-text/` — "Translate to English" button for a `VersionText` (version name +
  summary / commit message): translates empty English fields from the Arabic ones (filled Arabic
  goes as `reference`); when every English field is filled it confirms before replacing them. Emits
  `translated` only for fields not edited while the request ran. Same error UX as below.
- `ai-translate-actions/` — "Translate from Arabic" / "Write from the web" buttons on create forms
  (font/mushaf/text asset/recitation/reciter; placed under the English name field so it is
  discoverable; hidden on edit). Fills only empty `<key>_en` controls from `<key>_ar` (`name`,
  `description`, `long_description`, `bio`, `version_name`, `version_summary`; missing pairs
  skipped); Arabic values whose English is already filled go as `reference` (prompt context only).
  "Write from the web" also sends empty Arabic `description`/`long_description`/`bio` as
  `fill_arabic` and writes the returned `fields_ar` into those `<key>_ar` controls if still empty.
  Recitation passes the selected reciter/riwayah as `context`. Uses
  `services/ai-translate.service.ts`; 429 with `error_name: ai_rate_limited` → wait-a-minute
  message, any other 429 → daily free-limit message. Also sends `slug_for` and writes the returned
  identifier (slug) to the form's `slug` control (editable input only when generation fails;
  validated per asset type by `utils/asset-slug.util.ts`). A recitation's identifier is cleared when
  its reciter or riwayah changes, and a response for inputs changed mid-request is ignored
- `asset-channels/` — `app-asset-channels-fields` (distribution-channel checkboxes inside asset
  forms) and `app-asset-channel-tags` ("Not in …" tags for list/detail pages).
- `asset-detail-tabs/` — Details / Analytics tabs on font/mushaf/text asset/recitation detail pages:
  projected content is Details; Analytics (`asset-usage-section`) renders on first open only (no
  usage requests before) and is kept as `?tab=analytics`. Without `portal_read_usage`: no tabs
- `asset-initial-version-fields/` — Optional first version (starting number, bilingual name/summary,
  file) on asset create forms (font/mushaf/text asset); the number is required once a file is
  attached. Text assets also pass `contentKind`/`contentTemplate`/`mushafLayoutId`/`columnKeys` to
  offer the empty CSV template for the chosen template and columns. Shows
  `ai-translate-version-text` for the version name/summary, read from and written to the parent
  form's `version_*` controls (`aiCategory`: `text` default, `font`/`mushaf` from their forms)
- `version-number-field/` — Version numbering for text asset/mushaf/font (`major.minor`, issued by
  the server, per language; mushafs/fonts have one sequence): a starting number for a language's
  first version, else a minor/major bump previewed from the latest number
  (`utils/version-number.util.ts`). Used by the upload modal, restore confirm, commit dialog and
  add-language dialog
- `csv-template-download/` — "Download CSV template" button (text assets): an empty fill-in sheet,
  one row per unit with a blank cell per text column. By template on create
  (`content/{category}/csv-template/?template=&mushaf_layout_id=&columns=`, the create form's column
  keys, else `text`; an empty `columnKeys` (invalid keys) disables it), by asset in the version
  upload/edit modal (`content/{category}/{slug}/csv-template/`)
- `import-column-mapping/` — Text-asset content uploads (version upload/replace, add-language seed
  file, and the create form's first file via `asset-initial-version-fields` — there by `template` +
  `columns` to `content/text-assets/import-columns/`, re-read without reopening when they change):
  sends the file's first 64 KB to `text-assets/{slug}/import-columns/`, which returns the header
  row, sample rows, the asset's fields, the name-matched columns and the required field sets (word
  files: `word_id` or surah + ayah + word). When a required field is unmatched it opens the "Match
  file columns" dialog (one select per file column: a field or Ignore) and keeps the upload blocked
  (`readyChange`) until every required field has a column; the confirmed mapping goes out as the
  `column_mapping` form field (JSON, field → column index). Matched files send none. Each complete
  draft in the open dialog re-sends the preview with that `column_mapping` (header must then be the
  first row); the returned `attention_rows` (text rows between the header and the data, which the
  import reports as errors) are listed in the dialog and, for the mapping in use, under the status
  line; a failed check shows the backend's message inline (no toast) and does not block
- `asset-versions-manager/` — Version CRUD (text asset/mushaf/font; program when re-enabled); CSV
  `export/` then `file_url` fallback. Text asset/mushaf/font (`numbered()`): `name` is the locked
  version number and `label` the editable version name — the package registry (`itqan` CLI) only
  installs numbered versions; program keeps a free-text `name`. Delete shows on every row but is
  blocked (`aria-disabled`, still focusable; the tooltip opens on hover and focus) where the
  backend's `delete_blocked_reason` says a delete would be refused, with that reason as its tooltip
  (`DELETE_BLOCKED_*`): only the newest version of a language can be deleted, and the published one
  only while it is the only version — that one gets an unpublish warning
  (`ADMIN.VERSION_PUBLISHING.DELETE_PUBLISHED_*`) and sends `confirm_unpublish=true`; a refusal
  shows the backend's message, and `unpublish_not_confirmed` (published since the list loaded)
  reloads the list. Each row's CLI availability (`package_status`: released / withdrawn / removed /
  not released, with `withdrawal_reason` / `removal_reason`) shows as a badge. Publishing an older
  version (`publishing_rolls_back`) requires a reason, sent to `set-published/` and shown by the
  quran-pm CLI. Remove (`PORTAL_REMOVE_PACKAGE_VERSION`, reason required) via
  `packages/versions/{id}/remove/`; the same admins undo it on removed rows via
  `packages/versions/{id}/reinstate/` (reason required, up to 100 characters, kept in the audit
  log). Publishing applies to text assets, mushafs and fonts (`supportsPublishing()`): mushafs/fonts
  publish via `{mushafs|fonts}/{slug}/versions/{id}/set-published/` with no review step, and their
  upload modal has a "Publish now" checkbox (default on, sends `publish`). Without
  `portal_publish_content` the Publish button and checkbox are shown disabled with a permission
  tooltip.
- `asset-content-editor/` + `asset-content-grid/` — Per-unit draft editor (surah/ayah/word/page
  content templates, and the `ayah_group` / `word_group` templates (assets tagged tafsir only));
  flush before publish; leave blocked if PATCH fails. **Group templates:** each row is a
  publisher-chosen range (label `2:1 → 2:5`, `group_from` / `group_to`, opaque `unit_id`); no
  `surah`/`ayah` columns. On the source language the range is edited in place
  (`group-range-cell.component.ts`: typed start / end saved on Enter or blur via
  `PUT …/groups/{id}/`, and −/+ shrinking or growing the end one ayah / word via
  `POST …/groups/{id}/extend/`); "Add next group" under the grid (`POST …/groups/next/`) adds a
  blank group after the furthest one, then scrolls to it and focuses its text. "Add group" opens
  `group-range-modal/` — from/to pickers with a debounced, cancelling live preview of the mushaf
  text (`GET content/quran-range/`), optional first text per column — and the per-row delete button
  (`group-actions-cell.component.ts`, a group row's only action) removes a group. A translated
  language lists its source's ranges; only an `orphaned` row (a range the source dropped) can be
  deleted, its text opens read-only and can't be cleared or pasted over, and a commit refused with
  `orphaned_groups` lists the groups. **Text columns:** one editable grid column per key of the
  draft's `column_keys` (colId `cell__<key>`, reading/writing `row.cells[key]`; filters keyed
  `cell__<key>` / `source__<key>`); unsaved cells are keyed `unit:column` and PATCHed as
  `{unit_id, column, text}`. Translating, a remembered "Show source" switch inserts each read-only
  `source__<key>` column before its translation. **Issue markers:** `GET …/issues/` (the asset's
  pending / under-review reports by the location they name, shared by every language) adds a pinned
  "Issues" column (`issue-marker-cell.component.ts`, a warning badge with the count) on the rows
  each group lands on (backend `unit_ids`, the asset's own row keys: the ayah, surah, the reported
  word or every word of a whole-ayah report, or the asset's own page; group rows match by range,
  word groups on the reported word or any word of the ayah); clicking lists the issues (status,
  date, description, link to `/admin/issues/{id}` in a new tab). A toolbar switch "Show reported
  issues (N)" hides them, remembered per user (`content-grid:show-issues:<user id>`). Without
  `portal_view_issue_reports` (staff excepted) the grid asks for no issues and shows no markers,
  counts or issue switches; the backend returns none either. Users with
  `portal_manage_asset_columns` + `portal_access_all_languages` get "+ Add column" and a ⚙ in each
  text column header (`content-column-header.component.ts`, which also marks a filtered column)
  opening `manage-columns-modal/` (add, optional labels en/ar, reorder, delete uncommitted; a label
  edit only reloads the headers). Changed cells are highlighted per column (`changed_columns`).
  After a reorder the commit dialog allows only a major version (`requires_major`, or a
  `major_bump_required` answer). Diffs and review rows name each change's column when the asset has
  several. Column set is driven by `effectiveTemplate()` (the `template` input, else the draft's
  `template`, else a one-row probe's `unit_type` for older backends). The draft is opened alongside
  `languages/` (remembered language, else the server's default source), falling back to the picked
  language when that early open fails or differs. Only the AG Grid modules the grid uses are
  registered (`ValidationModule` in dev builds names a missing one). Every template uses AG Grid's
  infinite row model via `buildDatasource()` (paginated `entries/`, `cacheBlockSize` pinned to the
  page size, sorting off, one-line rows with truncated text). Column filters run server-side: the
  grid's `filterModel` is sent as the JSON `filters` param — text filters on
  `text`/`reference_text`/`source_text`, number filters on `surah`/`ayah`, and a surah-name dropdown
  (`SurahFloatingFilterComponent`) on the unit column (`colId: 'unit_surah'`), or a page-number
  filter (`colId: 'unit_page'`) on the page template's unit column. Undo/redo is a custom stack (AG
  Grid's only covers the client-side model), replayed via `getRowId`. The text column edits in
  `ContentTextCellEditorComponent`: a near-fullscreen popup showing the unit label and
  `reference_text` (plus `source_text` when editing a translation); an outside click commits it
  (`stopEditingWhenCellsLoseFocus`), and the page behind is `visibility: hidden` so find-in-page
  only searches the popup. The read-only `source_text` column opens the same popup with
  `readOnly: true` (always cancels) so its full text is readable. Ctrl+V on a focused cell reads the
  clipboard's spreadsheet HTML first, as Excel does (`parseClipboardHtml`: a `<br>` stays a line
  break inside the cell), else the TSV/CSV text (`parseClipboardTable`; a quote opens a quoted value
  only at the start of a cell)
- `asset-review-grid/` — Text asset review (`/admin/text-assets/:slug/review`): language, version
  and state selects in the toolbar, then an AG Grid of changes. Client-side row model holding one
  server page (`app-admin-table-pagination`), so rows size to their diff (`autoHeight`,
  `domLayout="autoHeight"`). Floating filters run server-side: the grid's filter model goes as the
  JSON `filters` param of `review/changes/` and of "Approve all" — `unit_surah` (surah dropdown),
  `ayah` (number), `column` / `change_type` (`OptionsFloatingFilterComponent` dropdowns, text
  `equals`), `text` (before or after), `commit_ref`, `edited_by`, `comment`, `reviewed_by` (text).
  Text conditions always pass locally (`textMatcher: () => true`) so the page the server matched is
  never re-filtered. Cells live in `review-grid-cells.component.ts` (diff with "Show full text",
  state + reviewer, approve/comment/unreview) and read the grid through `context`
  (`ReviewGridContext`). Checkbox selection (approved rows not selectable) feeds "Approve selected"
- `coming-soon/` — Shared placeholder card; optional route `data.icon`; CTA + 5s countdown to
  `/gallery`
- `search-panel/` — Search UI
- `section-layout/` — Reusable section wrapper

**Services:**

- `admin-auth.service.ts` — `AdminAuthService`: exposes `currentUser`, `isStaff` (Itqan staff, from
  the profile's `is_staff`), and `hasPermission` / `hasAnyPermission` / `hasAllPermissions` based on
  the selected publisher's `permissions` from `GET /portal/publishers/me/` (roles are per
  publisher), falling back to the profile's permission codes until a publisher is selected.
  Constants: `features/admin/constants/portal-permission.constants.ts`.
- `admin-tenant.service.ts` — `AdminTenantService`: loads `publishers/me` (each entry carries the
  caller's `permissions` there and `has_website`) and holds the selected publisher sent as
  `X-Tenant`.
- `admin-table-column-prefs.service.ts` — Persists column visibility per table
- `admin-table-sort-prefs.service.ts` — Persists sort preferences
- `asset-versions.service.ts` — Version management API
- `quran-data.service.ts` — Quran metadata (pages, surahs, ayahs)

**Guards:** `staff.guard.ts` (`isStaff`), `portal-access.guard.ts` (`portal_access`),
`permission.guard.ts` (factory for route-level permission checks). Wired on `/admin` and lazy admin
feature routes.

**Pipes:** `admin-country-label.pipe.ts`, `admin-hijri-year.pipe.ts` **Base class:** `AdminListBase`
— shared list page logic (loading, data fetching, error handling) **Utility:**
`display-localization.util.ts` — bilingual field display

### 4. Content Standards (`src/app/features/content-standards/`)

**Purpose:** Static documentation page for Quranic content usage standards (verse, word, tafsir).

| File                          | Type     | Purpose                   |
| ----------------------------- | -------- | ------------------------- |
| `content-standards.page.ts`   | Page     | Documentation content     |
| `content-standards.page.html` | Template | (view file for content)   |
| `content-standards.page.less` | Styles   | RTL documentation styling |

### 5b. Mushaf Reader (`src/app/features/mushaf/`) — TEMPORARILY HIDDEN

**Status:** Public route (`/mushaf`) and `NAV.MUSHAF` commented out in `app.routes.ts` /
`nav-links.ts`. Feature module kept for restore. Direct URLs fall through to gallery via `**`.

**Purpose:** Auth-gated SVG mushaf reader. Renders quranpedia **quran-svg** vector pages (mushaf
fonts baked into glyph paths) with clickable ayah polygons, fetched from the jsDelivr CDN **pinned
to commit** `5fbcb1d4d92b5a2972ab51472fe991b6066bb6e2`. 5 KFQC editions with a switcher. Routes
behind `authGuard` + `publisherHostGuard`; no backend calls.

| File                                   | Type       | Purpose                                                                                                  |
| -------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------- |
| `models/mushaf.model.ts`               | Interfaces | `MushafEdition`, `MushafSurahMeta`, `AyahMarker` (+ legacy Surah/Ayah/Word)                              |
| `data/mushaf-editions.ts`              | Data       | 5 editions registry (qiraa/publisher/slug/names/default); no Libyan Awqaf                                |
| `services/mushaf-svg.service.ts`       | Service    | jsDelivr fetchers: `getSurahs`, `getMarkers`, `getPageSvg`, `resolvePage`, last-ayah `getSurahPageRange` |
| `services/mushaf-selection.service.ts` | Service    | Selected-edition signal (localStorage + `?mushaf=`; missing query does not clobber)                      |
| `utils/arabic-digits.util.ts`          | Util       | `toArabicDigits()` for number labels                                                                     |
| `pages/surah-index/`                   | Page       | Grid of 114 surahs (from edition surah.json) + switcher                                                  |
| `pages/surah-view/`                    | Page       | Infinite-scroll surah pages; ayah click → focus                                                          |
| `pages/ayah-focus/`                    | Page       | Same scroll from the ayah’s page, highlight; prepend/append pages                                        |
| `components/mushaf-page/`              | Component  | Inlines page SVG (pinned CDN SHA), wires `.ayahPolygon` hover/click                                      |
| `components/mushaf-scroll/`            | Component  | Bidirectional infinite page stack                                                                        |
| `components/mushaf-switcher/`          | Component  | Edition (qiraa) dropdown → updates state + URL                                                           |
| `components/surah-card/`               | Component  | Surah tile (number, Arabic + English name, ayah count)                                                   |

**Data source:** jsDelivr CDN (quranpedia/quran-svg @ pinned SHA). **Editions:** hafs/warsh/qalon
(KFQC)/douri/shubah. **States:** loading (skeleton), error (retry), not-found (404). **i18n:**
`MUSHAF.*` + `NAV.MUSHAF` (en/ar). **Attribution:** quranpedia quran-svg under each page.

### 5c. OAuth consent (`src/app/features/oauth/`)

**Purpose:** Consent page for apps (Claude, …) connecting to Fanar's admin MCP server. The backend's
`/o/authorize/` redirects to `/oauth/authorize?<client OAuth query>` (`MCP_CONSENT_URL`).

| File                                      | Type      | Purpose                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oauth.routes.ts`                         | Routes    | `authorize` (mounted at `/oauth` behind `authGuard`)                                                                                                                                                                                                                                                                               |
| `authorize/oauth-authorize.component.*`   | Page      | Client host (large) + name (small, or "Registered by Itqan"), "Signed in as <email>" + "Not you?" (`AuthService.logout(next)` back to the same request), publisher checkboxes (ticked when one; "All my publishers" is live; search above 8; none → Cancel only), read always on, write opt-in (off), Allow/Cancel → `redirect_to` |
| `core/services/mcp-consent.service.ts`    | Service   | `GET/POST /portal/mcp/authorize/`, `GET /portal/mcp/connections/`, `DELETE /portal/mcp/connections/{id}/`; no X-Tenant, `callerShowsErrors`                                                                                                                                                                                        |
| `core/auth/pages/profile/connected-apps/` | Component | Profile section: connections (host/name, publishers, scopes, dates), revoke via confirm modal (names escaped: `shared/utils/escape-html.util.ts`), cap note (10)                                                                                                                                                                   |

The page reads the query from `window.location.search` once and sends that same string to the GET
and the POST. Both decisions POST, then `window.location.assign(redirect_to)` (`BrowserLocation`
seam). Request errors show the backend message; all but `invalid_client` carry `extra.redirect_to`
and offer "Return to the app". `/oauth/*` is never framed (`_headers`, see [DEPLOYMENT]). The page
can also be reached by in-app navigation inside a document from another path, so when
`BrowserLocation.isFramed()` is true it loads nothing and shows only a warning; the profile's
Connected apps hides Revoke the same way. While the backend has MCP switched off (`MCP_ENABLED`),
its `/portal/mcp/*` endpoints answer 404: the consent page then shows only "not available"
(`OAUTH.NOT_AVAILABLE`), and Connected apps emits `unavailable`, which hides the whole profile
section.

### Usage reports (`src/app/features/usage/`)

**Purpose:** Usage dashboards on four surfaces, on the backend reports API (cms-backend spec
`2026-10-18-usage-reports-design.md` §9/§20/§21; plan
`docs/superpowers/plans/2026-10-18-usage-reports-4-frontend.md`).

| File                               | Type      | Purpose                                                                                                                                                                                                                                          |
| ---------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `models/usage.models.ts`           | Types     | API contract (summary, timeseries, breakdown, reconciliation, public counts); `USAGE_OTHER_KEY`                                                                                                                                                  |
| `services/usage-api.service.ts`    | Service   | One method per report (optional `opts.callerShowsErrors` silences the global toast) with a `scope` (`publisher` → `/portal/usage/`, `admin` → `/portal/admin/usage/`, `developer` → `/cms-api/developers/usage/`); public counts → `null` on 404 |
| `usage-echarts.ts`                 | Setup     | Tree-shaken ECharts (line, bar, pie, heatmap, mark points); loaded lazily by the chart component (own chunk)                                                                                                                                     |
| `utils/usage-chart-options.ts`     | Util      | Pure option builders (trend with spike marks, donut, bar, hour-of-week heatmap, listener growth); Hijri axis labels; week/month bucket labels with partial-bucket notes; RTL mirrors axes and legends; `"<3"` as 0 + label                       |
| `utils/usage-filters.util.ts`      | Util      | Presets, URL query-param state (incl. `granularity`), compact numbers / % change per language, default granularity by range and the bucket sizes each range offers                                                                               |
| `utils/usage-dashboard.profile.ts` | Util      | Headline cards, metrics and panels per scope / asset category (spec §8); `itemLabel` (countries/languages via `Intl.DisplayNames`)                                                                                                               |
| `components/usage-chart/`          | Component | Titled chart card: loading / empty / error (retry; optional `errorMessage` input replaces the generic text) / view-as-table                                                                                                                      |
| `components/usage-dashboard/`      | Component | Filter bar (URL state on pages, local on asset sections), headline cards, trend + split + bucket-size picker (day / week / month; hour for short ranges), panels, CSV export, last-updated + API disclaimers                                     |
| `components/usage-leaderboard/`    | Component | Admin: top publishers / assets with previous-period change                                                                                                                                                                                       |
| `components/usage-unseen-traffic/` | Component | Admin: R2 reads vs edge requests (unseen traffic), with a "How to read this tab" guide                                                                                                                                                           |
| `components/recitation-insights/`  | Component | Recitation dashboards (asset tab + overview): listener growth, weekly cohorts, countries/apps first reached, gallery funnel, asset surah coverage                                                                                                |
| `components/text-insights/`        | Component | Text dashboards (asset tab + overview): CLI installs and updates per version, access requests (total vs previous, statuses, series, top assets); own error messages from the backend                                                             |
| `components/recitation-catalog/`   | Component | Recitation overview only: this week's top / rising recitations, gallery search terms (top / no results), incomplete recitations                                                                                                                  |
| `components/asset-usage-section/`  | Component | Analytics tab content on asset admin detail pages (inside `admin/components/asset-detail-tabs/`; `portal_read_usage`)                                                                                                                            |
| `components/asset-usage-counts/`   | Component | Gallery asset page "plays · downloads · apps"; hidden unless the backend returns 200                                                                                                                                                             |

`/admin/usage` (`features/admin/usage/`): Dashboard, Recitations and Text assets tabs for everyone
with `portal_read_usage`. The Dashboard trend defaults to `usage` (every channel: plays, downloads,
CLI installs and updates, public API calls, gallery views). Recitations = the dashboard fixed to the
recitation category: reciter / riwayah filters, listening hours, recitation insights and catalog;
Text assets = the dashboard fixed to the text category: CLI installs and updates, public API calls
per surah, gallery views, text insights (the asset Analytics tab of a text asset shows the same);
picking either in the Dashboard category filter shows the same profile; Itqan staff also get a
publisher picker, Leaderboard and Unseen traffic (bucketed like the dashboard trend: the
`granularity` URL param is shared by the tabs). The whole view is in the URL (shareable): `tab`
(`recitations` / `text` / `leaderboard` / `unseen`, none = Dashboard; unknown or, for publishers,
staff-only tabs fall back to the Dashboard), staff `publisher` (fetched by id when not on the
picker's first page), and the open tab's dashboard state (`metric`, `split`, `compare`, filters,
`calendar=hijri` for Hijri axis labels). `range` / `start` / `end` / `granularity` are shared by the
tabs; switching tabs drops the other keys and a tab shown again writes its view back (dashboard
`active` input). Every change uses `replaceUrl`. `/account/api-keys` shows and edits each key's
public app slug (`app_slug`) and tells the user the key is not a secret (free to create, free
access, revocable). The global error toast skips `usage_counts_disabled`.

### Developer dashboard (`src/app/features/developer-dashboard/`)

**Purpose:** The signed-in developer's home at `/account` (the header avatar links here): what needs
attention, a getting-started checklist, headline tiles, recent access requests and reports, API
keys, the full usage report for their apps, failed requests, and links to account security.

| File                          | Type      | Purpose                                                                                                                                                                                                              |
| ----------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `models/`                     | Types     | `DeveloperDashboard`, attention items, access / report rows and details, paging params                                                                                                                               |
| `services/`                   | Service   | `/cms-api/developers/`: `dashboard/`, `access/`, `issue-reports/`, `issue-reports/{id}/` (+ reply); each page shows its own errors                                                                                   |
| `pipes/relative-time.pipe.ts` | Pipe      | "2 hours ago" / "in 5 days" in the UI language, Western digits in Arabic                                                                                                                                             |
| `components/`                 | Component | `app-access-status-chip`, `app-report-status-chip` (coloured dot + word)                                                                                                                                             |
| `pages/dashboard/`            | Page      | `/account`. Statistics tab embeds `app-usage-dashboard` (developer profile: assets, countries, channels, platforms, apps, endpoints, reciters and surahs by plays, hour of week; `"<3"` privacy floor shown as sent) |
| `pages/access/`               | Page      | `/account/access`                                                                                                                                                                                                    |
| `pages/reports/`              | Page      | `/account/reports`                                                                                                                                                                                                   |
| `pages/report-detail/`        | Page      | `/account/reports/:id`; a reply in flight is cancelled when the report changes                                                                                                                                       |

### 6. Error (`src/app/features/error/`)

**Purpose:** Error/status pages.

| File                 | Type | Purpose  | Status                                                |
| -------------------- | ---- | -------- | ----------------------------------------------------- |
| `pages/not-found/`   | Page | 404 page | **Stub** (empty template)                             |
| `pages/unautorized/` | Page | 401 page | **Stub** (empty template, note: directory misspelled) |

### 7. Dashify (`src/app/features/dashify/`)

**Purpose:** Unknown — minimal implementation, likely a stub/placeholder.

---

## [SHARED LAYER] (`src/app/shared/`)

### Components (16 total, all standalone)

| Component                      | Selector                    | Purpose                                                           |
| ------------------------------ | --------------------------- | ----------------------------------------------------------------- |
| `AssetCardSkeletonComponent`   | `app-asset-card-skeleton`   | Loading placeholder for asset cards                               |
| `AssetDetailSkeletonComponent` | `app-asset-detail-skeleton` | Loading placeholder for detail page                               |
| `BreadcrumbComponent`          | `app-breadcrumb`            | Auto-generated breadcrumbs from URL                               |
| `EmptyPlaceholderComponent`    | `app-empty-placeholder`     | "Coming soon" empty state                                         |
| `FiltersComponent`             | `app-filters`               | Search + category + license filters (responsive drawer on mobile) |
| `HeaderComponent`              | `app-header`                | Main sticky header (logo, nav, lang switch, user actions)         |
| `ImageCarouselComponent`       | `app-image-carousel`        | Image carousel (nz-carousel with fade effect)                     |
| `LangSwitchComponent`          | `app-lang-switch`           | Language toggle (ar/en)                                           |
| `ThemeSwitchComponent`         | `app-theme-switch`          | Light/dark toggle (header, mobile menu, admin header)             |
| `LicenseTagComponent`          | `app-license-tag`           | CC license badge, opens its CC deed in the UI language (popover)  |
| `MobileMenuComponent`          | `app-mobile-menu`           | Slide-out mobile drawer with nav + lang + user                    |
| `NavigationMenuComponent`      | `app-navigation-menu`       | Desktop horizontal nav bar                                        |
| `RecitationCardComponent`      | `app-recitation-card`       | Recitation card for admin                                         |
| `StatCardComponent`            | `app-stat-card`             | Metrics card (icon + number + label)                              |
| `StateMessageComponent`        | `app-state-message`         | Reusable empty/error status with actions                          |
| `UserActionsComponent`         | `app-user-actions`          | Login button / avatar + logout                                    |
| `UserAvatarComponent`          | `app-user-avatar`           | Avatar with image or initial fallback                             |

### Utils

| File                          | Exports                                                                                                                                              | Purpose                                                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `error.utils.ts`              | `parseRetryAfterSeconds`, `isIncorrectCodeError`, `isWebAuthnIncorrectCodeError`, `getErrorMessage`, `joinAllauthErrors`, `extractAllauthErrorItems` | Auth error parsing utilities                                   |
| `auth-error-resolver.util.ts` | `resolveAuthErrorMessage`, `isMessageLocalizedForUi`                                                                                                 | Auth UI errors: code→i18n map, localized backend msg, fallback |
| `publisherhost.util.ts`       | `getPublisher()`, `getPublisherId()`, `isPublisherHost()`                                                                                            | Multi-tenant publisher domain detection                        |

### Directives (empty directory — placeholder for future use)

---

## [ENVIRONMENTS]

| Env                   | File                       | production | API_BASE_URL                    | OAuth    | Sentry |
| --------------------- | -------------------------- | ---------- | ------------------------------- | -------- | ------ |
| Default (staging dev) | `environment.ts`           | false      | `staging.api.cms.itqan.dev`     | disabled | —      |
| Production            | `environment.prod.ts`      | true       | `api.cms.itqan.dev`             | enabled  | ✓      |
| Staging               | `environment.staging.ts`   | false      | dynamic (same-origin detection) | enabled  | ✓      |
| Local                 | `environment.local.ts`     | false      | `127.0.0.1:8000`                | enabled  | —      |
| Publisher             | `environment.publisher.ts` | false      | `staging.api.cms.itqan.dev`     | enabled  | —      |

**Key env vars:** `API_BASE_URL`, `ADMIN_API_BASE_URL`, `API_DOCS_URL`, `gaTrackingId`, `sentryDsn`,
`oauthBrowserRedirectEnabled`, `webauthnReplaceRpIdWithHostname`

---

## [i18n]

- **Library:** @ngx-translate/core (HTTP loader, JSON files at `/i18n/{lang}.json`)
- **Languages:** English (`en`), Arabic (`ar`)
- **Default:** Arabic (`ar`) — set in both `index.html` and `app.config.ts`
- **Persistence:** `localStorage.getItem('lang')`
- **Bootstrap:** `initializeAppTranslations()` retries once; on final failure boots anyway (no
  unhandled ErrorHandler) so flaky mobile loads of `/i18n/*.json` do not crash the app
- **Switch:** Full page reload on language toggle (`LangSwitchComponent`); `App.switchLang` catches
  failed `translate.use`
- **RTL:** `<html dir="rtl">` with logical CSS properties (`margin-inline`, `padding-inline`)
- **Keys:** 1486 per language (parity verified); domains include auth, navigation, gallery, admin,
  content standards, licenses, errors, forms, access-request license terms
- **CI gate:** `npm run check:i18n` validates every key in the union of `en.json` + `ar.json` has a
  non-empty Arabic value in `ar.json` (runs in CI `lint-and-test` and via lint-staged on i18n edits)
- **API errors:** Hybrid resolver in `shared/utils/api-error-resolver.util.ts` — maps `error_name` /
  known codes to i18n, then django-ninja `validation_error` field details (pydantic `extra[]`
  `{type, loc, msg}` → `field: msg` in `en`, else `ERRORS.FIELD_REQUIRED`/`FIELD_INVALID`; Django
  string `extra[]` when localized), then backend `message` when language matches UI, else fallback
  key; `fallbackKeyForHttpStatus()` picks the fallback by status (0 network, 400/422 validation, 404
  not found, other 4xx `REQUEST_FAILED`, 5xx server); global `error.interceptor.ts` uses it;
  component-level handlers dedupe via `shouldSuppressGlobalErrorToast`
- **Auth errors:** `shared/utils/auth-error-resolver.util.ts` (django-allauth code catalog)
- **Backend handoff:** Portal validate-upload `message`, timing upload `file_errors[]` and
  `warnings[]`, and generic error `message` fields should localize via `Accept-Language` (sent by
  `global.interceptor.ts`)

---

## [API ENDPOINTS]

### Auth (django-allauth headless)

`/{auth/session, auth/login, auth/signup, auth/logout, auth/password/*, account/email/*, account/authenticators/*, ...}`

### CMS API (`/cms-api/`)

- `GET /assets/` — List assets (paginated, filterable)
- `GET /assets/{id}/` — Asset detail
- `POST /assets/{id}/request-access/` — Request access to asset
- `GET /publishers/{id}/` — Publisher detail
- `GET /assets/{id}/usage-counts/` — Public usage counts (404 while turned off)
- `GET /assets/{id}/file-structure/?language=` — A translation's / tafsir's CSV layout + sample rows
  (404 when unavailable)
- `GET /assets/{id}/recitation-preview/` — A recitation's first 3 tracks to play, each with its
  `timing_levels` (404 when none)
- `GET /assets/{id}/recitation-preview/surahs/{n}/timings/?level=` — One preview surah's timings at
  one level plus its ayahs' text (follow along)
- `GET /assets/{id}/font-preview/?language=` — A font's file + Al-Fatiha to render in it (404 when
  unavailable)
- `GET /developers/usage/{summary,timeseries,breakdown}/` — Developer usage reports
- `GET /developers/{dashboard,access,issue-reports,issue-reports/{id}}/`,
  `POST /developers/issue-reports/{id}/comments/` — Developer dashboard (reply path as in the
  service)
- `POST /publisher-inquiries/` — Landing "contact us to join" form (anonymous, throttled per IP)

### Admin Portal (`/portal/`)

Full CRUD for: publishers, text assets (versions, tags), recitations (with tracks), reciters, issue
reports (`/portal/issue-reports/`), publisher members (`/portal/members/`), groups
(`GET /portal/groups/` for member invite/edit options), asset access requests
(`/portal/access-requests/` — list, detail, accept, reject;
`/portal/publishers/{id}/access-requests-settings/` — auto-acceptance), mushafs (`/portal/mushafs/`
— CRUD + versions), fonts (`/portal/fonts/` — CRUD + versions), usage analytics, AI translate for
create forms (`POST /portal/ai/translate/`), usage reports (`/portal/usage/*`,
`/portal/admin/usage/*`), shelves (`/portal/shelves/` — CRUD + `assets/{id}/` put/take off +
`available-assets/`), MCP consent and connected apps (`/portal/mcp/authorize/`,
`/portal/mcp/connections/`, user-scoped, no X-Tenant). Programs portal module is dormant (route/nav
hidden) until BE ships `/portal/programs/`.

Asset create/edit forms (text asset, mushaf, font, program, recitation): publisher field is
view-only — create binds `AdminTenantService.selectedPublisherId()`; edit shows the asset publisher.

Header publisher switch (`resolveUrlAfterTenantChange`): publisher detail/edit/index → the new
publisher's detail; any other record route (`/admin/<section>/<slug|id>/…`) → `/admin/<section>`,
since the record belongs to the previous publisher and would 404. `create`, list routes and
`/admin/software/*` tabs reload unchanged.

---

## [DEPLOYMENT]

| Platform          | Cloudflare Pages                                                                                                                                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production        | `https://fanar.itqan.dev` (also `https://cms.itqan.dev`, which stays) / `cms-frontend-bdh.pages.dev` (master branch)                                                                                                                                                                                                             |
| Staging           | `https://staging.fanar.itqan.dev` (also `https://staging.cms.itqan.dev`, which stays) / `staging.cms-frontend-bdh.pages.dev` (staging branch)                                                                                                                                                                                    |
| Build cmd         | `npm run build:{env}`                                                                                                                                                                                                                                                                                                            |
| Publish dir       | `dist/browser`                                                                                                                                                                                                                                                                                                                   |
| SPA fallback      | `deploy/cloudflare/staging/_redirects` (staging); `deploy/netlify/production/_redirects` (production)                                                                                                                                                                                                                            |
| Staging API proxy | Pages Functions in `functions/` → `https://staging.api.cms.itqan.dev` (same-origin cookies on staging hosts)                                                                                                                                                                                                                     |
| OAuth callbacks   | On the API host (`https://api.cms.itqan.dev/accounts/.../callback`, `https://staging.api.cms.itqan.dev/accounts/.../callback`), whichever web host the user is on                                                                                                                                                                |
| Passkeys          | RP ID `cms.itqan.dev` on both environments. `public/.well-known/webauthn` lets the Fanar hosts use it; browsers read it from `https://cms.itqan.dev`, so never redirect that path                                                                                                                                                |
| Security headers  | Served from `_headers` only: `/oauth/*` gets `X-Frame-Options: DENY` + `Content-Security-Policy: frame-ancestors 'none'`. The site-wide `netlify.toml` headers (X-Frame-Options, X-XSS-Protection, Permissions-Policy, …) are not served by Pages; Pages adds `X-Content-Type-Options: nosniff` and `Referrer-Policy` by default |
| Headers file      | `_headers` next to each `_redirects` (copied by `angular.json`): `/oauth/*` → `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`. `netlify.toml` headers are not served by Cloudflare Pages                                                                                                              |
| Cache             | Static assets under `/assets/` — 1 year immutable                                                                                                                                                                                                                                                                                |

`robots.txt` and `sitemap.xml` are written after the build. Only the production deployment
(Cloudflare Pages building `master`, see `scripts/deploy-context.mjs`) allows crawling and gets a
sitemap; staging and previews disallow everything.

Legacy Netlify config remains in `netlify.toml` and `deploy/netlify/*` for reference; staging deploy
uses Cloudflare Pages Functions instead of Netlify external redirects.

---

## [ORPHANS & PENDING]

| Item                                    | Status            | Notes                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `features/error/pages/unautorized/`     | Partial           | `UnauthorizedPage`: full UX + countdown redirect (directory spelling still misses `h`). `not-found` page unchanged.                                                                                                                                                                                                      |
| `features/publishers/pages/publishers/` | Stub              | Publishers directory listing page is empty.                                                                                                                                                                                                                                                                              |
| `features/dashify/`                     | Unknown           | Minimal implementation, purpose unclear.                                                                                                                                                                                                                                                                                 |
| `features/admin/` guards                | Implemented       | `portal-access`, `permission`, `itqan-admin` guards active on admin routes.                                                                                                                                                                                                                                              |
| `shared/directives/`                    | Empty             | Directory exists with no files.                                                                                                                                                                                                                                                                                          |
| `features/admin/mushafs/`               | Implemented       | Portal mushaf CRUD wired to live `/portal/mushafs/` + `permissionGuard` (`portal_*_mushaf`).                                                                                                                                                                                                                             |
| `features/admin/fonts/`                 | Implemented       | Portal font CRUD wired to live `/portal/fonts/` + `permissionGuard` (`portal_*_font`).                                                                                                                                                                                                                                   |
| `features/admin/programs/`              | Hidden (dormant)  | Module kept; `/admin/programs` route, sidebar tab, and redirect candidate removed until BE API is ready.                                                                                                                                                                                                                 |
| `features/mushaf/` (reader)             | Hidden (dormant)  | Module kept; `/mushaf` route + `NAV.MUSHAF` commented out. Mobile menu now respects `hidden`. Admin small-MQ toggle exclusivity fixed.                                                                                                                                                                                   |
| `features/admin/audio/`                 | Implemented       | Timing review editor (B32): `/portal/recitation-tracks/{id}/timings/` load/save/review, suspect hints, joints, undo, ayah panel + list + review drawer; approve all (B38); open issue reports per ayah from `/issues/`, resolved via `PATCH /issue-reports/{id}/` (B39), only with `portal_view_issue_reports` or staff. |
| `features/admin/software/`              | Partial           | Routes defined but implementation details need verification.                                                                                                                                                                                                                                                             |
| AI translate / asset identifier         | Pending backend   | Create forms need `POST /portal/ai/translate/` (cms-backend#553) deployed; until then Translate fails and admins must type the identifier. Remove once deployed.                                                                                                                                                         |
| Recitation quality visibility           | Implemented       | `is_visible` PATCH + hide/show in quality tab menu; requires backend Phase A on the API environment.                                                                                                                                                                                                                     |
| Recitation quality set-default          | Implemented       | `PATCH { is_default: true }` from quality tab menu; slugs stay fixed; hidden qualities cannot be promoted.                                                                                                                                                                                                               |
| Recitation quality variant taxonomy     | Frontend-owned    | Quality×effects vocabulary lives in `recitation-quality.util.ts` and is carried in quality names; no server-side uniqueness enforcement.                                                                                                                                                                                 |
| Recitation quality variant relabelling  | Constrained       | Non-default classified qualities with tracks cannot change variant (slug is public `?quality=`); default quality always editable (`?quality=default`).                                                                                                                                                                   |
| Sentry `tracesSampleRate`               | Staging overrides | 1.0 (100%) in staging — may be too high for non-production.                                                                                                                                                                                                                                                              |
| Usage reports API                       | Pending backend   | Needs cms-backend#557 deployed; until then the dashboards show their error state.                                                                                                                                                                                                                                        |
| Multi-column text assets                | Pending backend   | Editor columns, column management, file structure need the cms-backend multi-column release (`feat/multi-column-text-assets`); remove once deployed.                                                                                                                                                                     |
| Group tafsir templates                  | Pending backend   | `ayah_group` / `word_group` editing, `groups/` and `content/quran-range/` need the cms-backend `feat/group-templates` release; remove once deployed.                                                                                                                                                                     |
| Usage world map                         | Deferred          | Countries show as a ranked bar + table; a world map needs a GeoJSON bundle (spec §10).                                                                                                                                                                                                                                   |
| WebAuthn RP ID                          | Development mode  | `webauthnReplaceRpIdWithHostname` env flag allows RP ID patching in dev.                                                                                                                                                                                                                                                 |

---

## [KEY PATTERNS & CONVENTIONS]

1. **Standalone components** — No NgModules, every component is `standalone: true`
2. **Signal-based state** — `signal()`, `computed()`, `input()`, `output()` for reactive state
3. **async/await + firstValueFrom** — API calls use `firstValueFrom(this.http.get(...))` in async
   methods
4. **DestroyRef + takeUntilDestroyed** — Automatic cleanup of subscriptions
5. **Consistent naming** — `.page.ts` for routed pages, `.component.ts` for reusable components,
   `.service.ts` for services
6. **Feature quality structure** — `models/`, `services/`, `pages/`, `components/` per feature
7. **Admin module structure** — `routes.ts`, `-layout.component.ts`, `components/`, `models/`,
   `services/`, `utils/` per entity
8. **i18n first** — All user-facing strings use `translate` pipe or `TranslateService`
9. **CSS variables** — Theming via `--color-*`, `--radius-*`, `--shadow-*` custom properties
10. **Dark theme** — `ThemeService` (`core/services/theme.service.ts`) + `window.itqanApplyTheme`
    (`public/theme-loader.js`, a blocking script at the start of `<body>`, so there is no light
    flash) set `data-theme` and `data-ag-theme-mode` on `<html>` and insert `antd-dark.css` right
    after `antd-*.css`; `main.ts` waits for `window.itqanThemeReady` before bootstrapping. If
    `antd-dark.css` fails to load the theme stays light. Choice saved in `localStorage.theme` (only
    once applied), else OS preference. Light values use the deck teal/navy (primary `#156375`,
    NG-ZORRO `@primary-color` too); dark values follow the Fanar navy palette (deck identity: navy
    `#0b2833`, teal `#156375`, mint `#86ccac`); text on a `--color-primary-700/800` fill uses
    `--color-on-primary` (white in light, navy on the mint dark primary). Brand tokens `--fanar-*`
    (both themes) drive the landing pages and the header lockup. New colours: use an existing token,
    or `var(--dark-only-token, <light literal>)` with the token defined only under
    `html[data-theme='dark']` in `theme.less` — never a bare hex. AG Grid quartz follows
    `data-ag-theme-mode` (grids use `shared/utils/grid-theme.ts` for the navy dark params); ECharts
    uses the `dark` theme via `UsageChartComponent`; canvas code re-reads tokens on
    `ThemeService.theme()` changes
11. **RTL support** — Logical CSS properties throughout, `ltr-flip`/`rtl-flip` transform utilities
12. **Responsive** — Mobile-first with breakpoints at 480/576/768/992/1200/1600px
13. **Error classification** — `resolveAuthErrorMessage()` for auth pages (code map → localized
    backend → i18n fallback); `getErrorMessage()` for low-level allauth envelope parsing

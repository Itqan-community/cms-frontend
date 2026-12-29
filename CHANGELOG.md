# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-06-16

Release 1.0.0. See commit history for full details.

---

## [1.0.1] - 2026-06-17

Release 1.0.1. See commit history for full details.

---

## [1.0.2] - 2026-06-17

Release 1.0.2.

## Changes

- fix(ci): auto-format package.json after npm version bump to prevent prettier failures
- fix(ci): include commits in fallback release notes when Gemini API unavailable

---

## [1.0.3] - 2026-06-17

Release 1.0.3.

## Changes

- fix(ci): register sentry production deployment after release

---

## [1.0.4] - 2026-06-17

Release 1.0.4.

## Changes

- fix(ci): correct sentry deploys new syntax for v2 cli

---

## [1.0.5] - 2026-06-17

Release 1.0.5.

## Changes

- fix(release): verify gemini ai release notes generation

---

## [1.1.0] - 2026-06-18

Release 1.1.0.

## Changes

- feat(assets): update access requests management contract
- fix(members): route invitation accept page on staging
- feat(access-requests): add management portal
- fix: typo
- fix: lint issues
- feat(members): add invitation acceptance page
- feat(members): update permissions
- feat: publisher members management
- feat(auth): redesign login/signup pages

---

## [1.1.1] - 2026-06-21

Release 1.1.1.

## Changes

- fix(deps): remove stale pnpm-lock.yaml so Netlify uses npm

---

## [1.1.2] - 2026-06-22

Release 1.1.2.

## Changes

- fix(admin): always submit reciter forms as multipart
- fix(admin): reintroduce granular permissions for publisher management

---

## [1.1.3] - 2026-06-22

Release 1.1.3.

## Changes

- fix(admin): send only changed reciter fields on patch

---

## [1.1.4] - 2026-06-22

Release 1.1.4.

## Changes

- fix(auth): restore passkey stage tokens and fix CI test hang
- fix(auth): block sessionid cookie fallback after logout
- fix(admin): redirect single-scope users to publisher detail and enhance permissions
- fix(auth): prevent stale session GET after logout
- fix(auth): clear browser session on logout and before OAuth login

---

## [1.2.0] - 2026-06-22

Release 1.2.0.

## Changes

- fix(admin): route publishers nav to selected tenant detail
- feat(auth): unify guest auth UI and streamline passkey flows
- chore(release): 1.1.4 [skip ci]
- fix(auth): restore passkey stage tokens and fix CI test hang
- fix(auth): block sessionid cookie fallback after logout
- fix(admin): redirect single-scope users to publisher detail and enhance permissions
- fix(auth): prevent stale session GET after logout
- fix(auth): clear browser session on logout and before OAuth login
- chore(release): 1.1.3 [skip ci]
- fix(admin): send only changed reciter fields on patch
- chore(release): 1.1.2 [skip ci]
- fix(admin): always submit reciter forms as multipart
- fix(admin): reintroduce granular permissions for publisher management

---

## [1.3.0] - 2026-07-05

Release 1.3.0.

## Changes

- feat(gallery): add font and program category filters
- chore(release): 1.2.0 [skip ci]
- fix(admin): route publishers nav to selected tenant detail
- feat(auth): unify guest auth UI and streamline passkey flows
- chore(release): 1.1.4 [skip ci]
- fix(auth): restore passkey stage tokens and fix CI test hang
- fix(auth): block sessionid cookie fallback after logout
- fix(admin): redirect single-scope users to publisher detail and enhance permissions
- fix(auth): prevent stale session GET after logout
- fix(auth): clear browser session on logout and before OAuth login
- chore(release): 1.1.3 [skip ci]
- fix(admin): send only changed reciter fields on patch
- chore(release): 1.1.2 [skip ci]
- fix(admin): always submit reciter forms as multipart
- fix(admin): reintroduce granular permissions for publisher management
- chore(release): 1.1.1 [skip ci]
- fix(deps): remove stale pnpm-lock.yaml so Netlify uses npm

---

## [1.3.1] - 2026-07-05

Release 1.3.1.

## Changes

- chore: fix PROJECT_MAP.md prettier formatting for CI
- fix(auth): persist session across tabs for split-host deployments

---

## [1.4.0] - 2026-07-06

Release 1.4.0.

## Changes

- fix(test): replace ESM spyOn with passkey env helpers in auth specs
- fix(ci): restore npm bin-links so CI can resolve prettier and ng
- feat(auth): auto-prompt passkey on login and MFA pages
- chore: disable npm bin-links for NTFS dev environments
- feat(recitations): add gallery and reciter links on detail page
- fix(recitations): redirect to gallery after successful bulk track upload
- fix(i18n): complete localization audit with hybrid API error resolver
- chore: fix PROJECT_MAP.md prettier formatting for CI
- fix(auth): persist session across tabs for split-host deployments
- fix(access-requests): defer auto-accept toggle until backend confirms
- feat(gallery): integrate access_status for asset downloads
- feat(gallery): add font and program category filters
- feat(gallery): persist global license acceptance per user
- feat(assets): add open access and tenant API enrollment toggles
- feat(gallery): add report issue modal on asset details page
- fix(test): provide TranslateService and NzMessageService in AuthService specs
- fix(gallery): align category filters with API asset categories
- fix(i18n): load Arabic translations before app bootstrap
- fix(auth): improve passkey/WebAuthn error handling and messages
- fix(auth): centralize error messages with localized fallbacks
- chore(deps-dev): bump @commitlint/config-conventional
- chore(deps): bump actions/setup-node from 4 to 6
- chore(deps): bump codecov/codecov-action from 3 to 6

---

## [1.4.1] - 2026-07-06

Release 1.4.1.

## Changes

- fix(gallery): stabilize card height and open-access badge
- chore(release): 1.4.0 [skip ci]
- fix(test): replace ESM spyOn with passkey env helpers in auth specs
- fix(ci): restore npm bin-links so CI can resolve prettier and ng
- feat(auth): auto-prompt passkey on login and MFA pages
- chore: disable npm bin-links for NTFS dev environments
- feat(recitations): add gallery and reciter links on detail page
- fix(recitations): redirect to gallery after successful bulk track upload
- fix(i18n): complete localization audit with hybrid API error resolver
- chore: fix PROJECT_MAP.md prettier formatting for CI
- fix(auth): persist session across tabs for split-host deployments
- fix(access-requests): defer auto-accept toggle until backend confirms
- feat(gallery): integrate access_status for asset downloads
- feat(gallery): add font and program category filters
- feat(gallery): persist global license acceptance per user
- feat(assets): add open access and tenant API enrollment toggles
- feat(gallery): add report issue modal on asset details page
- fix(test): provide TranslateService and NzMessageService in AuthService specs
- fix(gallery): align category filters with API asset categories
- fix(i18n): load Arabic translations before app bootstrap
- fix(auth): improve passkey/WebAuthn error handling and messages
- fix(auth): centralize error messages with localized fallbacks
- chore(deps-dev): bump @commitlint/config-conventional
- chore(deps): bump actions/setup-node from 4 to 6
- chore(deps): bump codecov/codecov-action from 3 to 6

---

## [1.4.2] - 2026-07-06

Release 1.4.2.

## Changes

- fix(gallery): keep RTL cards equal width
- chore(release): 1.4.1 [skip ci]
- fix(gallery): stabilize card height and open-access badge

---

## [1.4.3] - 2026-07-06

Release 1.4.3.

## Changes

- fix(auth): keep public browsing anonymous
- chore(release): 1.4.2 [skip ci]
- fix(gallery): keep RTL cards equal width

---

## [1.4.4] - 2026-07-09

Release 1.4.4.

## Changes

- fix(auth): hydrate provisional session to avoid admin reload flash
- Public Gallery Render - Stop blocking public page render on auth session check

---

## [1.5.0] - 2026-07-14

Release 1.5.0.

## Changes

- fix(ci): use admin PAT for semantic-release push to master
- style: fix prettier formatting on publisher-details.page.ts
- fix(seo): key robots.txt on Netlify CONTEXT instead of per-config assets
- fix(seo): address PR review — per-env robots.txt, twitter:card, description fallbacks
- fix(seo): guard publisher-details fetches with takeUntilDestroyed
- feat(seo): add SeoService/JsonLdService and wire SEO tags into public pages
- fix(sentry): recover chunk/i18n network failures and drop status-0 noise

---

## [1.6.0] - 2026-07-22

Release 1.6.0.

## Changes

- feat(reciters): add public reciters SEO pages, API, and sitemap generation

---

## [1.7.0] - 2026-08-10

Release 1.7.0.

## Changes

- style: apply Prettier fixes for format:check
- fix(admin): show member group_name from list API response
- feat(admin): load member groups dynamically and lock asset publisher fields
- feat(admin): make initial asset version optional on create
- docs(README): add roadmap, issue labels, and AI assistant guidelines
- feat(none): empty commit
- feat(none): empty commit
- feat(admin): require initial version on asset create forms
- feat(reciters): add public reciters SEO pages, API, and sitemap generation
- fix(admin): address CodeRabbit feedback for mushafs and fonts
- feat(admin): wire mushafs and fonts to live portal APIs
- style: fix prettier formatting on publisher-details.page.ts
- fix(seo): key robots.txt on Netlify CONTEXT instead of per-config assets
- fix(seo): address PR review — per-env robots.txt, twitter:card, description fallbacks
- feat(admin): add fonts and programs portal CRUD with mock APIs
- feat(admin): add mushafs portal CRUD with mock API
- ci(i18n): fail build when Arabic translations are missing
- fix(seo): guard publisher-details fetches with takeUntilDestroyed
- feat(seo): add SeoService/JsonLdService and wire SEO tags into public pages

---

## [1.8.0] - 2026-08-17

Release 1.8.0.

## Changes

- feat(admin): add recitation folder variants on detail

---

## [1.9.0] - 2026-09-06

Release 1.9.0.

## Changes

- fix(admin): keep Home sidenav active only on /admin
- fix(admin): expose content editor grid ref for template count
- feat(admin): show listing counts in page headings
- fix(recitations): allow folder variant edits regardless of track count
- feat(recitations): enable folder hide/show and set-default actions
- feat(recitations): migrate folder tabs to nz-tabset and default variant rules
- ci: add cloudflare pages config for staging preview
- feat(none): empty commit to trigger deployment
- style: apply Prettier formatting to fix CI format check
- feat(mushaf): hide mushaf reader for now
- feat(mushaf): enhance mushaf reader, enhance asset editor
- feat(admin): enhance content editor with CSV copy/paste, undo/redo, and filtering
- feat(build): empty commit to re-deploy
- feat(build): empty commit to re-deploy
- style: format admin layout files for CI prettier check
- fix: linting
- fix: Linting
- feat(build): empty commit
- feat(build): empty commit
- refactor(recitations): improve code formatting and readability in various files
- feat(recitations): add 'Add' label to admin common section and improve folder switcher styles
- feat: add layout grid icon for /admin route polishing the sidebar tabs
- feat: add all the links as the sideNav with the same permissions
- fix: removing TAB_HOME from the sidebar revirting ADMIN.HOME
- feat(recitations): prevent folder deletion when conditions are not met
- fix(recitations): harden folder tab a11y and folder-switch race conditions
- feat(recitations): add tab-style recitation folder switcher and default selection (fixes #208)
- fix: correct object path handling in JSON update logic
- feat: Admin portal home/landing page (section cards)
- chore: revert unintentional formatting changes to auth and publisher files
- fix: Collabse Side Bar
- fix: add to localization files with English and Arabic translation strings
- feat: extract Content Ops layout and sidebar
- feat: editing part1
- feat(mushaf): infinite-scroll surah view and drop per-ayah navigation
- feat(mushaf): render mushaf as SVG pages from quranpedia CDN
- feat(mushaf): add ayah-by-ayah Quran reader

---

## [1.10.0] - 2026-09-28

Release 1.10.0.

## Changes

- fix(ci): fix prettier formatting and eslint rules for lint-and-test workflow
- fix(admin): address PR #246 code review feedback
- feat(admin): fold long unchanged text in content changes by default
- feat(admin): say language assignment covers tafsirs and translations only
- feat(admin): bring back surah and ayah number columns in the editor
- fix(admin): label the surah template's reference column 'Surah name'
- feat(admin): show review comments in the version list
- feat(admin): gate content editing behind its own permission
- fix(gallery): save downloads under the name the backend gives
- feat(gallery): show each asset's content template
- feat(admin): clarify the version list actions and changes panel
- feat(admin): show content changes in a readable before/after layout
- fix(admin): show the unit count for word assets in the editor title
- fix(admin): make long descriptions optional on asset forms
- fix(admin): create the content grid once its row model is known
- style: apply prettier to asset-templates files
- feat: render review changes by template unit label
- fix(admin): render commit diffs by template unit label
- feat: add template and layout selectors to asset create forms
- feat: show the content template badge on gallery asset cards
- feat: show the content template badge on translation and tafsir assets
- feat: add asset template badge component
- fix: gate cacheBlockSize on the infinite row model
- feat: add infinite row model for word based content editing
- fix: derive content grid template from loaded rows when unbound
- feat: drive content grid columns from the asset template
- feat: add template-shaped content models and mushaf layouts service
- style: apply prettier to files merged from staging
- fix(admin): normalize asset version page size
- fix(admin): address final previewer review comments
- style: apply prettier to members-list component
- fix(admin): address review feedback on the review grid PR
- feat(admin): add language support for asset versions (#240)
- feat(admin): add language assignment for members with permission checks
- fix(admin): enhance review grid UX, language persistence, and tests
- feat(admin): show last-approved to current diff in review grid
- feat(admin): move translation review to a dedicated full-screen page
- feat(admin): surface review grid on asset detail with i18n
- feat(admin): translation review grid component
- feat(admin): review models, service, and permission constant
- fix(admin): clamp asset version page size
- fix(admin): address universal asset previewer review feedback
- fix(admin): remove unrelated save error reload
- fix(admin): address asset previewer review feedback
- feat(admin): add commit functionality with change review support
- fix(auth): reject protocol-relative redirect targets in readNextQueryParam
- fix(admin): address asset previewer review feedback
- feat(admin): add universal asset previewer
- chore: restore environment configuration
- fix(auth): preserve redirect after login
- feat(admin): add file upload for seeding new languages and version restoration
- feat(admin): add language support for asset versions
- fix(admin): harden multilingual content editor against data loss
- fix(admin): standardize CSV column headers in asset grid (surah/ayah)
- feat(admin): add language management to content editor
- feat(content-editor): remove footnotes from editable fields and update related hints
- feat(admin): handle "no_changes_to_publish" error with friendly popup

---

## [1.11.0] - 2026-10-07

Release 1.11.0.

## Changes

- fix(admin): don't treat a failed or stale latest-number lookup as a first version
- feat(admin): version numbers and names for tafsir and translation versions
- fix(admin): keep Delete and Backspace from clearing the read-only source column
- fix(admin): keep the read-only version view from clearing cells
- fix(admin): ignore an older change count that answers after a newer one
- test(audio): look up a folder the timestamp editor's recitation has
- style(admin): shade before and after differently in change comparisons
- feat(admin): filter the review page by version and link to it from versions
- feat(admin): cut long changes short wherever diffs are shown
- feat(admin): disable Commit while the draft has no changes
- feat(admin): open a version change's full text in a popup
- feat(admin): colour version actions by what they do
- feat(admin): let the source language be shown or hidden
- feat(admin): view any version read-only in the editor's table
- feat(admin): show surah names beside numbers in the content editor
- fix(admin): show a first version's changes without waiting for every page
- feat(admin): show a change's review status as a chip on its header line
- feat(admin): open review full text in a popup and show each change's editor
- feat(admin): show review changes as before above after with highlighted words
- feat(admin): publish approved versions from the version list
- chore(audio): add an ayah timing fixture generator
- fix(audio): correct the timing file contract and load timings that exist
- fix(admin): default version language to the source, not the first listed
- feat(admin): add compact mode to content changes and highlight draft edits
- feat(admin): add read-only source column and refine saved-state logic
- feat(admin): fullscreen content editor with ayah context, narrower grid columns (#252)
- feat(admin): localize content grid filter UI and reduce cache block size
- feat(admin): rename the tafsirs sidebar item to "التفاسير وعلوم القرآن"
- feat(admin): narrow the position, surah and ayah columns in content grid
- feat(admin): near-fullscreen text editor with ayah context in content grid
- feat(admin): localize the content grid's loading overlay
- feat(admin): show a loading overlay while the content grid refetches
- feat(admin): infinite scrolling and server-side filters in content editor
- feat(admin): add CSV template download for translations and tafsirs
- fix(errors): stop reporting 4xx responses as server errors
- Update src/app/features/admin/audio/components/timestamp-editor/timestamp-editor.component.ts
- feat(audio): wire timestamp editor to the real timing contract
- feat: enhance timestamp editor and waveform renderer functionality
- feat: add waveform geometry utilities and tests

---

## [1.12.0] - 2026-10-08

Release 1.12.0.

## Changes

- fix(admin): drop the review selection when a new listing is requested
- feat(admin): bilingual version name and summary
- feat(admin): pre-approved checkbox when uploading a version
- feat(admin): bulk-approve changes on the review page

---

## [1.13.0] - 2026-10-12

Release 1.13.0.

## Changes

- fix(i18n): say "التحميل جارٍ" instead of "جاري التحميل" in Arabic
- feat(admin): number mushaf and font versions like tafsirs

---

## [1.14.0] - 2026-10-14

Release 1.14.0.

## Changes

- feat(gallery): show the itqan add command on installable assets
- feat(admin): publish mushaf and font versions
- feat(admin): let Itqan admins undo a version removal
- fix(i18n): clarify the Arabic rollback confirmation text
- feat(admin): show itqan CLI availability and ask for a rollback reason
- feat(admin): number mushaf and font versions like tafsirs
- fix(i18n): say "التحميل جارٍ" instead of "جاري التحميل" in Arabic
- fix(admin): drop the review selection when a new listing is requested
- feat(admin): bilingual version name and summary
- feat(admin): pre-approved checkbox when uploading a version
- feat(admin): bulk-approve changes on the review page

---

## [1.15.0] - 2026-10-25

Release 1.15.0.

## Changes

- fix(auth): don't lend a cached user's access to a different session user
- perf(editor): register only the AG Grid modules the grid uses
- perf(editor): open the draft alongside the languages and take its template
- fix(auth): keep the provisional session until the profile is applied
- fix(gallery): wrap long sample cells and show their full text on hover
- fix(gallery): rename the preview's languages when the interface language changes
- fix(content): show the generic message for column errors without a translation
- fix(content): keep unsaved edits when the columns can't be reloaded
- fix(content): call committed versions محفوظ, not معتمد, in the Arabic column messages
- fix(content): say column keys use a-z, 0-9 and underscores
- fix(review): name change columns whenever the asset has several
- feat(content): highlight only the changed cells of a row
- fix(content): steadier, clearer column management
- feat(gallery): show the file structure in the user's language, with a language switch
- fix(gallery): align file-structure cells under their headers in both directions
- fix(content): safe multi-column paste, quiet handled errors, per-column source
- docs: project map for multi-column text assets
- feat(gallery): file structure preview for text assets
- feat(review): show which column a change belongs to
- feat(content): require a major version after reordering columns
- feat(content): manage asset columns
- feat(content): edit every text column in the grid
- feat(content): column models and API client
- feat(usage): localize chart tooltips, dates and numbers
- fix(usage): never toast a 404 from the optional gallery counts
- fix(usage): ignore inherited object keys in the range preset
- fix(usage): relabel the leaderboard and unseen traffic on language change
- fix(usage): list every developer app in the app filter
- fix(usage): drop the previous board request when the publisher changes
- fix(api-keys): reject a cleared app slug instead of silently keeping it
- docs(usage): record the chart palette ruling and mark the plan done
- docs(usage): map the usage reports frontend
- fix(usage): pass an empty chart option while a chart has no data
- feat(account): show and edit the app slug of API keys
- feat(account): add the developer usage page
- feat(gallery): show public usage counts on asset pages
- feat(usage): show usage on asset admin pages
- feat(usage): replace the admin usage page with usage dashboards
- feat(usage): add the usage dashboard
- feat(usage): add chart option builders and the usage chart component
- feat(usage): add the usage reports API service and filter helpers
- build(usage): add echarts and ngx-echarts
- docs(usage): add the usage reports frontend plan
- feat(gallery): mark recitations with ayah timings as timed
- fix(gallery): label mushaf, linguistic, search and tajweed categories
- docs: update project map for AI translate rate limits and backend dependency
- fix(admin): require the asset type prefix on a typed identifier
- fix(admin): clear a recitation identifier when its reciter or riwayah changes
- feat(admin): translate create forms from Arabic and generate the asset identifier

---

## [1.16.0] - 2026-10-29

Release 1.16.0.

## Changes

- docs(map): /admin/publishers is gated by permissionGuard
- fix(issues): search the selected publisher's assets for staff too
- fix(usage): don't read near-zero unseen traffic as complete reports
- feat(usage): explain the unseen traffic tab
- fix(issues): limit the issue form's asset search to the selected publisher
- fix(admin): recognise Itqan staff from the profile's is_staff
- feat(recitations): explain the files-at-a-time picker in a tooltip
- refactor: rename sura/aya to surah/ayah (Marqoom naming)
- fix(gallery): hide the old font preview while another language loads
- feat(gallery): play recitation samples and render font previews
- fix(admin): drop a publisher response that arrives after the user changed
- fix(admin): keep a failed publisher load from looking like a post-switch denial
- fix(admin): drop the previous user's publisher permissions after signing in as someone else
- fix(admin): go to the admin home when a publisher switch lands on a page that publisher denies
- fix(admin): keep portal access when the selected publisher's role lacks it
- feat(admin): sort member roles by their name in the UI language
- feat(admin): gate portal actions on the selected publisher's permissions
- docs(map): group rows only have a delete action
- fix(admin): show the generic error for untranslated group range errors
- fix(auth): only offer passkey login on page load when the user has a passkey
- fix(recitations): associate the files-at-a-time label with its select
- fix(recitations): mark queued uploads cancelled when they never start
- feat(recitations): one upload queue with a user-chosen files-at-a-time limit
- perf(recitations): upload tracks in 8 MB parts instead of 32 MB
- build(deps): bump codecov/codecov-action from 6 to 7
- feat(admin): float the add-next-group button under the last row
- refactor(admin): drop the group edit button now that ranges are edited in the grid
- fix(admin): keep group delete visible and add-next button under the last row
- fix(i18n): call tafsir groups نطاق in Arabic
- feat(admin): edit tafsir group ranges in the grid
- perf(usage): don't reload recitation reports when only the metric, split or comparison changes
- fix(usage): leave missing buckets out of the spike baseline
- feat(admin): edit ayah-group and word-group tafsir groups in the content grid
- feat(usage): recitation reports on the asset tab and a Recitations overview
- fix(admin): open the section list after switching publisher on a record page
- feat(auth): save the UI language as the user's email language
- fix(admin): keep failed confirm dialogs open without rejecting

---

## [1.17.0] - 2026-10-29

Release 1.17.0.

## Changes

- fix(admin): drop stale role responses and label the permission checkboxes
- test(admin): stub only hasPermission in the roles tab spec
- fix(admin): ignore a refreshed publisher list that arrives after the user changed
- docs(agents): always show the backend's error message
- fix(errors): show one toast per failed role or member request
- fix(errors): show the backend's specific message even when it is not in the UI language
- fix(admin): confirm role deletion in a modal and show permission counts out of the total
- feat(admin): list roles by their name in the UI language with their permission count
- fix(admin): show the Arabic role name first in the roles table and form
- fix(admin): list roles right below members in the sidebar
- fix(admin): close the role editor after saving
- fix(admin): call it role, not group, on the members page
- feat(admin): group role permissions by usage and lock the ones a selection includes
- fix(i18n): translate portal as لوحة التحكم in member messages
- fix(admin): match the role row button's label to its view or edit text
- feat(admin): roles page to manage roles and their permissions

---

## [1.18.0] - 2026-10-29

Release 1.18.0.

## Changes

- fix(audio): hold the waveform decode until the track length is known
- feat(audio): let long tracks load their waveform on request

---

## [2.0.0] - 2026-11-13

Release 2.0.0.

## Changes

- fix(admin): address review on asset distribution channels
- feat(admin)!: choose each asset's distribution channels
- feat(admin)!: rename recitation folders to qualities
- feat(admin): add a draft switch to every asset form
- fix(admin): address review on version deletion
- feat(admin): explain why a version can't be deleted
- feat(review): move the review page to AG Grid with column filters
- fix(theme): address review on the dark theme
- feat(admin): filter page-template content by page number
- feat(theme): add a dark theme with a light/dark toggle
- feat(recitations): show upload progress for timing files
- fix(recitations): re-enable timings upload button after a failed upload
- fix(admin): keep a quote inside a pasted cell as text
- fix(admin): keep line breaks inside pasted spreadsheet cells

---

## [2.1.0] - 2026-11-14

Release 2.1.0.

## Changes

- fix(admin): address review on text assets and the portal updates
- feat(admin): show the Publisher website channel only for publishers with a website
- feat(usage): pick day, week or month buckets for usage charts
- feat(admin): require an asset location on issue reports
- feat(admin): pick a text asset's tags first so the AI identifier uses them
- feat(admin): send the Arabic fields to the AI buttons and fill Arabic descriptions from the web
- fix(theme): stop invalid fields turning white in the dark theme
- feat(admin): show asset counts per type on the portal home
- feat(admin): move asset analytics into their own tab
- feat(gallery): replace the download button with a "Use this asset" card
- fix(usage): cap tiles and charts per row on wide screens
- fix(i18n): say "not uploaded yet" instead of "missing" for surahs
- feat(admin)!: merge translations and tafsirs into text assets

---

## [2.2.0] - 2026-11-23

Release 2.2.0.

## Changes

- feat(admin): show recitation ayah-timing coverage
- feat(i18n): rename text assets to tafsirs, translations and Quranic sciences

---

## [2.3.0] - 2026-11-23

Release 2.3.0.

## Changes

- fix(text-assets): trim a column key before checking it
- feat(text-assets): set the columns when creating a text asset

---

## [2.4.0] - 2026-11-29

Release 2.4.0.

## Changes

- docs(project-map): note the version text translate button
- feat(content-editor): translate the commit message to English
- feat(versions): translate the version name and summary to English
- feat(admin): add a Translate to English button for version text
- fix(ai-translate): show one toast when an AI translate call fails
- fix(admin): keep a replacement content file blocked until its columns are ready
- feat(admin): match file columns in the new text asset form
- feat(admin): match file columns to the asset's fields before a content import
- fix(admin): show the backend's message when a version upload fails
- fix(issues): send X-Tenant on the portal issue create so the backend scopes its asset
- feat(issues): replace the mailto contact with a comment thread on the issue detail
- feat(issues): show the reporter's name; their email is staff only
- fix(gallery): filter assets by publisher with the publisher_id param
- fix(issues): call the issue-report-assets endpoint with the right path
- fix(issues): list only the publisher's own assets in the new issue form
- feat(issues): add a Contact reporter mailto button to the issue detail
- docs(brand): list the Fanar staging OAuth callback in the deploy table
- fix(brand): use the Arabic brand name in Arabic reciter titles
- fix(brand): keep the canonical site URL on cms.itqan.dev until fanar DNS is live
- docs: rename frontend docs to Fanar and list fanar.itqan.dev
- feat(brand): add fanar.itqan.dev alongside cms.itqan.dev hosts, canonical URL to fanar
- feat(brand): rename product to Fanar in page titles and SEO metadata
- feat(brand): rename product to Fanar in UI strings (en/ar)
- refactor(usage): remove the Mixpanel "Legacy board" tab and its board-url call
- fix(usage): default the metric from the category in the URL
- feat(usage): add text-asset reports for publishers
- fix(usage): show usage from every channel in the overall chart
- feat(usage): show CLI updates apart from installs

---

## [2.5.0] - 2026-12-01

Release 2.5.0.

## Changes

- fix(gallery): keep the grid open when its last filter is cleared
- fix(gallery): hide a shelf's prev/next buttons when it has nothing to scroll
- fix(gallery): soften the hero star so the headline leads
- fix(gallery): shrink the cover's kind chip to its label
- fix(gallery): clear the sticky header on shelf jumps and show the way back to the showcase
- fix(gallery): set the showcase hero apart in dark mode and fill its empty side
- fix(gallery): keep cover titles clear of the badges and badges in one style
- feat(gallery): open the catalog on a showcase of shelves by kind
- feat(gallery): add a scrolling catalog shelf for one kind of asset
- feat(gallery): add a drawn cover card for the catalog shelves
- feat(gallery): keep the catalog's search and categories in the URL
- feat(gallery): filter the catalog by mushaf and tajweed too
- fix(landing): say when a join form field is too long
- fix(landing): pause the showcase on hover and on focus separately
- fix(gallery): hide the developer journey strip on publisher hosts
- fix(gallery): mark only one developer journey step as current
- fix(theme): use the on-primary colour for the active page number
- fix(security-settings): keep the danger button's label white in dark mode
- feat(header): drop the content standards button from the nav
- feat(landing): present the showcase as samples, without a total
- feat(theme): move the light theme to the Fanar deck palette
- fix(theme): finish the navy dark palette on the leftovers the sweep found
- fix(header): show the light Itqan mark in dark mode
- fix(landing): keep headings readable on the navy hero in light mode
- docs: map the landing pages, contact form and navy dark theme
- feat(gallery): show the developer journey and pin the install command on phones
- feat(header): show the Fanar lockup and link the publisher and developer pages
- feat(landing): add the publisher contact-to-join form
- feat(landing): add the entry, publisher and developer pages (B9 v15)
- feat(landing): bake the catalogue counts in at build time
- feat(theme): move the dark theme to the Fanar navy palette
- feat(brand): add the Fanar deck tokens and brand faces
- docs(project-map): note the timing level badge
- feat(admin): show the timing level on the recitation list and detail
- feat(gallery): show the timing level on asset cards and the asset page
- feat(shared): add a timing level badge for recitations
- fix(issues): keep an older location that no longer fits the asset while editing a report
- fix(content-editor): mark the rows an issue names, by the asset's own row keys
- feat(issues): ask for the word or the asset's own page on text issue reports
- fix(content-editor): open a row's issues from the keyboard
- fix(content-editor): keep an issue description's own text direction
- docs(project-map): note the editor grid's issue markers
- feat(content-editor): mark rows with open issue reports in the editor grid
- docs(project-map): note the linked publisher name and calendar URL param
- feat(usage): keep the Hijri axis labels in the URL (calendar=hijri)
- fix(usage): name a linked publisher missing from the picker's first page
- docs(project-map): note the shareable usage page URL
- feat(usage): keep the usage page's tab, publisher and view in the URL
- fix(import-columns): keep the confirmed mapping's flagged rows when a draft is checked
- feat(asset-create): add translate to English to the first version fields
- feat(import-columns): preview the chosen mapping and list rows the import will reject

---

## [2.6.0] - 2026-12-01

Release 2.6.0.

## Changes

- fix(landing): describe Tahbeer as serving the ten Qira'at, not only Warsh
- feat(recitations): delete a quality's ayah timings
- fix(shared): keep the state of Markdown task-list items
- fix(shared): decode character references in Markdown links once
- fix(shared): keep path-relative Markdown links clickable
- fix(shared): let the Markdown styles reach the rendered HTML
- feat(admin): preview the Markdown long description while editing
- feat(admin): render asset long descriptions from Markdown on the detail pages
- feat(gallery): show the asset's long description, rendered from Markdown
- feat(shared): add a sanitized Markdown renderer
- feat: remove the content standards page and send its links to the catalog

---

## [2.7.0] - 2026-12-02

Release 2.7.0.

## Changes

- feat(timing): pan and scrub the zoomed waveform
- feat(usage): show which apps use text assets
- fix(usage): drop gallery downloads from the unseen-traffic guide
- fix(gallery): keep the asset page's sidebar on screen whatever the main column holds
- fix(gallery): pick among many file-structure languages from a select
- fix(shared): give Markdown headings a clear size scale
- feat(issues): require the word on reports for word-level assets
- feat(content-editor): show only the rows with open issues
- feat(audio): draw the server-computed waveform in the timestamp editor

---

## [2.8.0] - 2026-12-07

Release 2.8.0.

## Changes

- fix(audio): ignore a late play event from a player already paused again
- feat(audio): play one audio or video at a time across the app
- fix(audio): open one reload dialog per stale timing revision
- fix(audio): do not send an approval whose times a reload replaced
- fix(audio): replay a save's approvals before reviews asked for during the save
- fix(audio): send reviews, saves and reloads to the server one at a time
- fix(audio): keep reloaded review state when an older review succeeds late
- fix(audio): roll a failed review back to the server-confirmed state; reloads drop pending reviews
  (B32)
- docs(audio): spec and plan follow the after-save steps, review revision and sentence text (B32)
- feat(audio): send the read revision with reviews; a stale one opens the reload dialog (B32)
- fix(audio): keep the draft on a failed conflict reload; review and selection races (B32)
- fix(audio): assign words to a split sentence by midpoint so a re-split keeps them (B32)
- feat(audio): bring B34's boundary issue list into the review editor, at every level (B32)
- feat(audio): translate the duplicate_word save error (B32)
- fix(audio): the panel lists the ayah's sentences; review follow-ups (B32)
- fix(audio): Enter or Space on a right-click menu item no longer also runs a shortcut (B32)
- fix(audio): track each sentence's loaded origin; split ayah ranges and cut under the playhead
  (B32)
- fix(audio): join words only within their ayah; find the nearest handle in one pass (B32)
- fix(audio): name refused words and sentences by their place in the save error (B32)
- feat(audio): word chips with karaoke, repetitions and aligner confidence in the review (B32)
- feat(audio): search the ayah list by number, key or words (B32)
- fix(audio): keyboard access for the waveform's right-click menu items (B32)
- feat(audio): exact times, right-click menu, gap closing, centring and a resizable waveform (B32)
- feat(audio): edit timings at ayah, sentence or word level; split and merge sentences (B32)
- feat(audio): waveform time ruler, repetition tint, double-click and right-click requests (B32)
- feat(audio): ruler ticks and typed-time parsing for the timing editor (B32)
- feat(audio): helpers for sentence and word markers, splits, merges and gap closing (B32)
- feat(audio): load and save word and sentence timings (B32)
- feat(landing): show ayah timing review in the feature showcase (B32)
- fix(audio): screen-reader text for review status, hints and severity; pressed state on toggles
  (B32)
- perf(audio): find hidden joint ends in one pass per frame (B32)
- feat(audio): list rows show start–end; the panel says when an ayah was reviewed (B32)
- feat(audio): mark the handle of an ayah that may need a look with ⚠ (B32)
- fix(audio): keep the playing row on screen in the ayah list (B32)
- fix(audio): follow a language switch made while the timing editor is open (B32)
- fix(audio): name the refused ayahs when a save fails validation (B32)
- fix(audio): end a range on any outside pause; loop the last ayah past the media end (B32)
- fix(audio): keep editor shortcuts quiet behind dialogs and the drawer's Esc (B32)
- fix(audio): review keys act on the selected ayah; never send untimed ones (B32)
- fix(audio): select a joint by the handle the canvas draws (B32)
- chore(audio): drop the unused SAVE_REJECTED message and panel tooltip import (B32)
- fix(audio): leave tatweel out of the ayah letter count (B32)
- fix(audio): approve all non-suspects only after the sound check has run (B32)
- fix(audio): give Space back to playback after a mouse click on a control (B32)
- fix(audio): match editor shortcuts by physical key (B32)
- fix(audio): roll back only the failed review's ayahs; act once on held keys (B32)
- fix(audio): hold marker edits while a save is in flight (B32)
- fix(audio): decide a joint once per drag or nudge, not on every move (B32)
- fix(audio): keep an approval given after an edit when the edit is saved (B32)
- docs(timing): B32 review editor spec, plan, README and project map
- feat(recitations): show reviewed ayahs per track (B32)
- feat(timing): review layout with ayah panel, ayah list, review drawer and shortcuts (B32)
- feat(timing): tint ayah regions by review state and show the drag time (B32)
- feat(timing): bounded and looped playback with a frame-accurate playhead (B32)
- feat(timing): flag ayah timings that may need a look (B32)
- feat(timing): linked joints and an undo stack for the timing editor (B32)
- feat(issues): filter the issues list by where reports came from
- feat(issues): say in the comment box whether a reply reaches anyone
- feat(issues): show which app sent a report, and staff the address its user left
- fix(timestamps): fence markers by recitation order so a faulty pair can be fixed
- feat(timestamps): list each boundary issue with its kind and place
- fix(recitations): show a loading state while the uploaded files load

---

## [2.9.0] - 2026-12-07

Release 2.9.0.

## Changes

- style: wrap the long 2.8.0 changelog lines for prettier
- feat(recitations): show timing upload warnings in the result banner
- test(recitations): cover cancelling while the multipart abort never answers
- fix(recitations): release the duration probe when an upload is cancelled
- fix(recitations): let Cancel stop a stuck track upload and free its slot
- fix(recitations): handle a recitation delete the backend refuses
- fix(audio): ignore a pointer that is gone before the waveform can capture it

---

## [2.10.0] - 2026-12-07

Release 2.10.0.

## Changes

- chore(programs): call the mock SDK program the Fanar API SDK
- feat(landing): call the public API key FANAR_API_KEY in the API examples
- feat(i18n): name the quran-pm add command in the identifier tooltip
- feat(landing): show the commands as quran-pm, the CLI's main command
- feat(gallery): show the quran-pm add command
- refactor(gallery): rename the quran-add-command component to quran-pm-add-command
- docs: record the quran-pm CLI names in PROJECT_MAP
- feat(landing): show the real quran-pm names (quran command, quran-assets files, setup-quran-pm)
- chore: call the CLI quran-pm in code comments and test names
- feat(i18n): call the CLI quran-pm in the gallery and admin texts
- feat(gallery): show the quran add command and link to the quran-pm repo
- refactor(i18n): rename the GALLERY.ITQAN_CLI keys to GALLERY.QURAN_PM
- refactor(gallery): rename the itqan-add-command component to quran-add-command

---

## [2.11.0] - 2026-12-14

Release 2.11.0.

## Changes

- fix(recitations): select only the rows of the quality on screen
- feat(recitations): select many or all tracks and delete them at once

---

## [2.12.0] - 2026-12-16

Release 2.12.0.

## Changes

- fix(security): refuse to load any page in a frame on another site
- feat(admin): let publishers manage their shelves
- feat(gallery): label community packages from publishers' shelves
- docs: map generated qualities following their source's versions
- feat(recitations): generated qualities follow their source's versions in the versions panel
- fix(recitations): keep refreshing copies in progress after a failed track list request
- fix(recitations): keep a bitrate choice made while the default is saving
- fix(recitations): stop the generation poll for good once the recitation page is left
- fix(recitations): name the mp3 extension without a leading dot in the Arabic hint
- feat(recitations): generated qualities follow their source's visibility in the portal
- fix(recitations): keep file names left-to-right in the Arabic upload panel
- feat(recitations): generate lower qualities for a quality's uploaded tracks from the recitation
  page
- test(recitations): stub the upload duration probe's audio element in the orchestrator spec
- fix(recitations): show the backend message on a failed upload row
- feat(recitations): show generated qualities and copy status on the recitation page
- feat(recitations): send generated-quality options with track uploads
- fix(recitations): keep a collapsed row closed when its post-approve reload returns
- fix(recitations): offer publishing a version that was published before
- docs: map recitation unpublish
- feat(landing): showcase reviewed recitations
- feat(recitations): unpublish a quality with a reason
- fix(recitations): keep a collapsed changes row closed when its request returns
- fix(recitations): ignore version loads superseded by a newer one
- fix(recitations): clear the version rows when the quality changes
- fix(recitations): recreate the versions panel when the quality changes
- docs: recitation versions review and publish in the project map
- feat(recitations): show when a recitation quality is not published yet
- feat(recitations): create, review and publish versions from the draft
- fix(recitations): show surah names instead of numbers in the versions panel
- fix(recitations): publish modal title no longer shows a stale number
- feat(recitations): versions panel on the recitation page
- feat(recitations): API client for recitation versions
- fix(audio): draw report marks over the waveform trace
- feat(audio): let the recitation's editors change report status in the timing editor
- fix(audio): use plural forms for ayah counts in the timing editor
- feat(audio): name ayahs by surah in the timing editor's new texts
- fix(audio): centre the reviewed-progress block on the toolbar row
- feat(audio): show and close an ayah's issue reports in the timing editor
- feat(audio): approve all of a track's timings at once

---

## [2.13.0] - 2026-12-17

Release 2.13.0.

## Changes

- fix(issues): keep a triager's location fields read-only
- fix(issues): link to the issues list only with the permission its guard checks
- fix(issues): show edit and delete only where the backend allows them
- fix(issues): hide links to the issues list without the view permission
- fix(content-editor): hide grid issue markers without the view permission
- fix(audio): hide issue reports in the timing editor without the view permission
- fix(issues): gate issue reports on the view and reply permissions
- style(changelog): wrap a long 2.12.0 entry so prettier --check passes
- feat(oauth): show which account the consent page connects
- fix(profile): show app and publisher names as text in the revoke dialog
- fix(oauth): hide connected apps and the consent page while MCP is off
- fix(auth): keep the return page through the MFA step
- fix(oauth): refuse to show the consent page inside a frame
- feat(profile): list and revoke connected apps
- feat(oauth): consent page for apps connecting to Fanar
- feat(landing): showcase lower-quality copies made on the server

---

## [2.14.0] - 2026-12-20

Release 2.14.0.

## Changes

- docs: describe recheck failures, replaced sessions and requests sent without a session
- fix(auth): don't resend a request as an account that signed in meanwhile
- fix(auth): don't clear a newer sign-in on a 410 about the session it replaced
- fix(auth): still navigate on a sign-in adopted while a recheck runs
- fix(auth): don't count a discarded token refresh as signed in again
- docs: describe the shared per-session recheck and the public/protected split
- fix(auth): keep a token refresh from writing tokens back after a sign-out
- fix(auth): send a protected request to sign in after a recheck cleared its session
- fix(auth): give a newer session its own recheck instead of the old one's
- fix(auth): stay on a public page when a session recheck finds the session ended
- fix(auth): keep a sign-in made while an old session's answer was on its way
- fix(auth): finish a session recheck even when its requests are cancelled
- fix(gallery): follow the timings of the recording being played
- test(content-editor): open the grid as no one signed in, whatever another spec left
- fix(gallery): play preview tracks from a backend without timing levels
- fix(gallery): load the page decoder again after a failed download
- fix(gallery): clear the mushaf sheet while the page turned to is not loaded
- fix(gallery): keep the keyboard's word on the mushaf page shown
- fix(gallery): let a mushaf page that failed to load be tried again
- test(gallery): decode a mushaf page in the page service spec
- fix(gallery): drop a word jump still loading when another player starts
- fix(auth): treat the gallery's previews as public reads after a lost session
- feat(gallery): read the mushaf page word by word from the keyboard
- test(gallery): read the page scale off the drawn canvas in the click spec
- fix(gallery): let the reader look ahead while the sample plays
- fix(gallery): turn mushaf pages from buttons at the page's sides
- feat(gallery): follow the sample on the printed Madinah mushaf page
- feat(gallery): show the sample's text as a Madinah mushaf page, always
- fix(gallery): play from the clicked word even before the sample has loaded
- style(gallery): join a highlighted run of words into one band
- feat(landing): add Follow along to the feature showcase
- feat(gallery): follow along in Fanar's ayah text at every level
- feat(gallery): jump the sample to a word, sentence or ayah by clicking it
- feat(gallery): follow along with a recitation sample's ayah, sentence or word timings

---

## [2.15.0] - 2026-12-21

Release 2.15.0.

## Changes

- fix(recitations): show one error when the generate dialog cannot re-read the recitation
- fix(recitations): let the generate dialog turn automatic copies off on any quality
- feat(recitations): download a quality's timings at any level
- feat(recitations): one place to make lower qualities, below the uploaded bitrate
- fix(oauth): reload consent when another tab switched accounts
- fix(profile): open a connection's full publisher list with a button
- fix(oauth): offer all publishers to a single-publisher member
- fix(i18n): drop a stray separator key
- fix(profile): tidy the connected-apps publisher list
- feat(profile): show every publisher a connected app covers
- fix(oauth): label the publisher list for screen readers
- docs: update project map for multi-publisher consent
- feat(oauth): connect an app to several publishers
- feat(api-keys): tell users an API key is not a secret
- refactor(license): remove the /license/:id page
- feat(gallery): open a license's Creative Commons deed from its tag

---

## [2.16.0] - 2026-12-29

Release 2.16.0.

## Changes

- fix(auth): open the reset form after a sign-out even if the page's tab changed meanwhile
- fix(account): clear the access and reports lists when another account takes over the tab
- fix(account): do not reload the dashboard while a sign-out is finishing
- fix(account): reload the dashboard for the new account when another tab signs in
- fix(account): reload a report for the new account when another tab signs in
- fix(account): clear the sending account's draft when its reply is confirmed
- fix(account): keep an unsent report reply when the page is left and reopened
- feat(account): show the quran-pm install command on approved access rows
- fix(account): open the reset form after signing out only if the user stayed on the dashboard
- fix(account): render dashboard tabs independently of the overview call; finish sign-out after
  leaving; unknown sessions state; clearer 2FA hint
- fix(account): focus the reply box once enabled; keep an unsent reply draft per report
- fix(usage): empty state from the shown rows; keep the privacy floor in the hour-of-week tooltip
- style(account): line the password action up with the other security actions
- style(account): tighten the dashboard's key rows and security actions
- fix(account): leave sign-in methods and emails off the dashboard, as on the profile page
- feat(account): organize the dashboard overview into clear sections
- fix(usage): show developers which assets their apps use
- feat(account): put the full usage report in the dashboard's Statistics tab
- feat(usage): show developers how, where and on which assets their apps are used
- feat(account): move the dashboard's statistics into their own tab
- fix(account): flush render hooks in the get-asset scroll spec
- fix(account): cancel stale usage requests on retry and link the CLI step to the public site on
  publisher hosts
- fix(account): lock the report reply box while sending
- fix(account): scroll to the get-asset fragment once the asset has rendered
- fix(account): rejected access links to the asset as "View asset", not "Request again"
- fix(account): quote the asset page's Report issue button in the reports empty state
- fix(account): one label for reports awaiting your reply
- fix(account): one Arabic word for expired on the access page and keys
- fix(account): format failed-request counts like the tiles
- fix(account): one usage error and one retry when the usage card fails
- fix(account): fall back to the report title on the dashboard's report links
- fix(account): show each report's description summary in the lists
- fix(account): say an unrevoked key past its expiry has expired
- fix(account): type latest_version.published_at as nullable like the API
- fix(account): announce a sent reply and describe the reply box by its counter
- fix(account): hide the reply box when a reply finds the report closed
- fix(account): give the report reply box the theme's input style
- fix(account): show the access row's category label, not its slug
- fix(account): word the access page's get-asset link without naming quran-pm
- fix(account): short, non-overlapping dates on the dashboard usage chart
- fix(usage): reverse RTL date charts' data instead of the axis
- docs: map the developer dashboard
- fix(account): cover the All filter on the access page
- fix(account): never show an empty report link
- fix(account): cancel an in-flight reply when the report changes
- fix(account): label file requests, readable error border and key expiry spec on the dashboard
- feat(account): add the my reports pages
- feat(account): add the my access page
- style(account): use theme tokens for the dashboard's status colours
- fix(account): word a dismissed report apart from a rejected request in Arabic
- fix(account): show the dashboard's usage errors in place and list the top assets
- feat(usage): let a caller show usage report errors itself
- feat(account): open the developer dashboard from the header and profile
- feat(account): add the developer dashboard page
- fix(account): match the developer API's status values
- feat(account): add the developer dashboard data service
- fix(auth): keep and check a newer token when another tab's sign-out is heard late
- fix(auth): drop the account at once and reload once navigation lands when another tab changes the
  session
- fix(auth): reload a signed-in tab at once when another tab changes or removes its session
- fix(auth): reload for a different account as soon as its session is adopted, also after the
  sign-out was dealt with
- fix(auth): still adopt another tab's sign-in whose check answers after the wait ends
- fix(auth): leave a session another tab signed in with to its check when a CMS request is refused
- fix(auth): share the login redirect and message between a cross-tab sign-out and a session
  reported ended
- fix(auth): drop a cross-tab profile that comes after its token is gone
- fix(auth): give up on a cross-tab profile request that does not answer
- fix(auth): end this tab's account at once when another tab replaces its token
- fix(auth): reload the page when another tab signs in to a different account
- fix(auth): end this tab's account at once on another tab's sign-out and check any newer sign-in
  before deciding
- fix(auth): wait for another tab's sign-in to be checked before announcing its sign-out
- fix(auth): keep a newer sign-in when a sign-out from another tab is heard late
- fix(auth): log a login page that fails to open instead of leaving the error unhandled
- docs: say where a session that ended returns and what another tab's sign-out shows
- feat(auth): tell a tab its visitor was signed out in another tab
- feat(auth): return to the page after signing in again when a session ended
- docs: say a session gone or a sign-out in another tab follows the public-page rule
- fix(auth): judge a session gone (410) by the page instead of sending everyone to the gallery
- fix(auth): keep the page when another tab signs out and back in before it lands
- fix(auth): keep public pages in place when another tab signs out
- fix(auth): retry the sign-in redirect when a page kept the visitor from leaving
- fix(auth): don't warn again when a late request reports a session end already handled
- fix(auth): warn once, with the real reason, when a session ends
- fix(auth): judge the page that replaced a superseded navigation
- docs: say a session that ended sends to login only from pages that need one
- fix(auth): keep visitors on public pages when a cached session has ended
- test(recitations): catch a cancel during the MP3 scan's last read
- fix(recitations): check for cancel at every read of the MP3 scan
- fix(recitations): stop the MP3 scan on cancel and refuse mixed-format streams
- fix(recitations): judge a one-frame MP3 followed by a trailing tag
- fix(recitations): count only MP3 length headers that hold a frame count
- test(recitations): cover CRC-protected MP3 length headers at both offsets
- feat(recitations): add a missing MP3 length header in the browser before uploading
- fix(recitations): find the length header of CRC-protected MP3s at either offset
- feat(recitations): refuse MP3s with no length header before uploading them
- feat(gallery): list every bitrate recitations are served at as a quality filter
- feat(gallery): offer 192, 256 and 320 kbps as minimum audio quality
- feat(gallery): filter recitations by timing level, qiraah, riwayah and bitrate
- feat(gallery): show a badge for every timing level a recitation has

---

## [2.17.0] - 2026-12-29

Release 2.17.0.

## Changes

- style(changelog): wrap the long 2.16.0 entries so prettier --check passes
- feat(usage): show publisher sites as a channel
- fix(seo): let search engines crawl the Cloudflare production site
- fix(deploy): use the real Cloudflare Pages staging address
- docs: record the hosts, OAuth callbacks and passkey setup
- feat(brand): default staging links to staging.fanar.itqan.dev
- feat(brand): show fanar.itqan.dev on the landing pages
- feat(auth): let cms.itqan.dev passkeys work on the Fanar hosts
- feat(brand): make fanar.itqan.dev the canonical site URL
- fix(auth): provider sign-in on a page giving way to another tab's session reloads it instead of clearing that session
- fix(auth): startup keeps the check-first note when another tab's session came in while it ran
- fix(auth): a sign-out page giving way to another tab's session reloads onto the gallery, not itself
- fix(auth): signing out from a page giving way to another tab's session reloads it instead of ending that session
- fix(auth): a page giving way to another tab's session retries public reads without it too
- fix(auth): drop the account and reload even when this tab cannot write its sessionStorage notes
- fix(auth): a sign-out in another tab heard while the page waits to reload still holds after it
- fix(auth): keep checking with the server first until a startup check has answered
- fix(auth): startup applies a profile, and goes on, only for the token it checked or one its answer handed out
- docs: describe the cross-tab reload and startup session rules
- fix(auth): startup clears only a session the server says is signed out, and only while it is still stored
- fix(auth): a sign-out in another tab holds through the reload, browser session cookie or not
- fix(auth): a page reloaded for another tab's session trusts no saved account until the server answers
- fix(auth): a page giving way to another tab's session clears nothing and sends nothing as it

---

## [Unreleased]

### Added

- Upcoming features will be listed here

---

## [1.0.0] - 2025-01-XX

### Added

- **Quranic Asset Management System**
  - Gallery view for browsing Quranic content
  - Asset details pages with comprehensive information
  - Search and filter functionality
- **Publisher Portal**
  - Publisher profiles and management
  - Content submission and management
  - License tracking and enforcement
- **Content Standards Documentation**
  - Guidelines for Quranic content quality
  - Standards for authenticity and accuracy
- **Multi-language Support**
  - English and Arabic translations
  - RTL (Right-to-Left) support for Arabic
  - i18n infrastructure with @ngx-translate
- **Authentication System**
  - User registration and login
  - Profile completion workflow
  - Role-based access control
- **Development Infrastructure**
  - Netlify deployment configuration for 2 environments (staging, production)
  - Code formatting with Prettier
  - Pre-commit hooks with Husky and lint-staged
  - Comprehensive project documentation
  - CI/CD pipeline with GitHub Actions
- **Open Source Preparation**
  - MIT License
  - Contributing guidelines
  - Code of Conduct (Contributor Covenant)
  - Security policy
  - Issue and PR templates

### Tech Stack

- Angular 20.3.7
- TypeScript 5.9.2
- Ng-Zorro (Ant Design) 20.3.1
- RxJS 7.8.0
- @ngx-translate for i18n
- LESS for styling
- Karma + Jasmine for testing

---

## Release Template

### [Version] - YYYY-MM-DD

#### Added

- New features

#### Changed

- Changes in existing functionality

#### Deprecated

- Soon-to-be removed features

#### Removed

- Removed features

#### Fixed

- Bug fixes

#### Security

- Security updates

---

<!--
Versioning Guidelines:
- MAJOR version for incompatible API changes
- MINOR version for backwards-compatible functionality additions
- PATCH version for backwards-compatible bug fixes
-->

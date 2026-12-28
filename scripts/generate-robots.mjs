// Writes dist/browser/robots.txt. Only the production deployment may be crawled:
// staging, branch previews and local builds disallow everything and never ship
// the production sitemap URL. See deploy-context.mjs for how that is decided.
import { writeFileSync } from 'node:fs';
import { deployContext } from './deploy-context.mjs';

const context = deployContext();
const outPath = 'dist/browser/robots.txt';

const PRODUCTION_ROBOTS = `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /accounts/
Disallow: /complete-profile
Disallow: /unauthorized

Sitemap: https://fanar.itqan.dev/sitemap.xml
`;

const DISALLOW_ALL_ROBOTS = `User-agent: *
Disallow: /
`;

const content = context === 'production' ? PRODUCTION_ROBOTS : DISALLOW_ALL_ROBOTS;

writeFileSync(outPath, content);
console.log(`generate-robots: wrote ${outPath} for context "${context}"`);

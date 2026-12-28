// Which deployment this build is for: 'production', or anything else.
//
// Cloudflare Pages has no "production" variable; it only passes the branch being
// built, so its production branch (`master`) decides. An explicit CONTEXT
// (Netlify's variable) wins, and a build outside both hosts is 'local'.
const PAGES_PRODUCTION_BRANCH = 'master';

export function deployContext(env = process.env) {
  if (env.CONTEXT) {
    return env.CONTEXT;
  }
  if (env.CF_PAGES) {
    return env.CF_PAGES_BRANCH === PAGES_PRODUCTION_BRANCH ? 'production' : 'preview';
  }
  return 'local';
}

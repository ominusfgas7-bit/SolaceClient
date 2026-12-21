'use strict';
// Builds public/oneclient/tos.json and the HTML legal pages from
// content/terms.md, content/privacy.md and site.json.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const SITE = path.join(ROOT, 'site.json');
const STATE = path.join(ROOT, '.build-state.json');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(text) {
  let t = esc(text);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  return t;
}

// Small markdown subset: headings, paragraphs, bullet and numbered lists.
function markdownToHtml(md) {
  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
  const flushList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flushPara(); flushList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if ((m = line.match(/^[-*]\s+(.*)$/))) { flushPara(); if (list !== 'ul') { flushList(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); continue; }
    if ((m = line.match(/^\d+\.\s+(.*)$/))) { flushPara(); if (list !== 'ol') { flushList(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); continue; }
    flushList();
    para.push(line.trim());
  }
  flushPara(); flushList();
  return out.join('\n');
}

function page(title, body, site) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - ${esc(site.product)}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1a1d24;--mut:#5b6475;--ln:#e3e6ec;--ac:#2a49ff}
@media (prefers-color-scheme:dark){:root{--bg:#10151c;--fg:#e8ebf2;--mut:#8b93a7;--ln:#252c38;--ac:#7b93ff}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.65 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 16px 64px}
h1,h2,h3{line-height:1.25}h2{margin-top:2em;border-bottom:1px solid var(--ln);padding-bottom:.3em}
a{color:var(--ac)}code{background:var(--ln);padding:.1em .35em;border-radius:4px}
nav{font-size:14px;color:var(--mut);margin-bottom:24px}nav a{margin-right:14px}
footer{margin-top:48px;color:var(--mut);font-size:14px}
</style></head><body><main>
<nav><a href="/">${esc(site.product)}</a><a href="/legal/terms">Terms</a><a href="/legal/privacy">Privacy</a></nav>
${body}
<footer>&copy; ${new Date(site.updatedAt || Date.now()).getFullYear()} ${esc(site.company)}</footer>
</main></body></html>`;
}

function fill(text, site) {
  return text
    .replace(/\{\{company\}\}/g, site.company)
    .replace(/\{\{product\}\}/g, site.product)
    .replace(/\{\{contact\}\}/g, site.contact)
    .replace(/\{\{date\}\}/g, site.updatedAt)
    .replace(/\{\{server\}\}/g, site.publicUrl);
}

function build(log = console.log) {
  const site = JSON.parse(fs.readFileSync(SITE, 'utf8'));
  for (const k of ['company', 'product', 'publicUrl', 'contact', 'termsVersion', 'privacyVersion', 'updatedAt']) {
    if (site[k] === undefined || site[k] === '') throw new Error(`site.json is missing "${k}"`);
  }
  if (/example\.com|CHANGE-ME/i.test(site.contact)) log('WARNING: site.json "contact" is still a placeholder. Set a real contact address.');
  site.publicUrl = site.publicUrl.replace(/\/+$/, '');

  const terms = fill(fs.readFileSync(path.join(ROOT, 'content/terms.md'), 'utf8'), site).trim();
  const privacy = fill(fs.readFileSync(path.join(ROOT, 'content/privacy.md'), 'utf8'), site).trim();

  // Warn when the text changed but the version did not: users would not be asked to re-accept.
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { /* first build */ }
  const hash = (s) => crypto.createHash('sha1').update(s).digest('hex');
  const now = { terms: { v: site.termsVersion, h: hash(terms) }, privacy: { v: site.privacyVersion, h: hash(privacy) } };
  for (const k of ['terms', 'privacy']) {
    if (prev[k] && prev[k].h !== now[k].h && prev[k].v === now[k].v) {
      log(`WARNING: ${k} text changed but ${k}Version is still ${now[k].v}. Bump it in site.json so users must re-accept.`);
    }
  }
  fs.writeFileSync(STATE, JSON.stringify(now));

  const tos = {
    version: site.termsVersion,
    privacy_version: site.privacyVersion,
    updated_at: site.updatedAt,
    terms,
    privacy,
    terms_url: `${site.publicUrl}/legal/terms`,
    privacy_url: `${site.publicUrl}/legal/privacy`,
  };
  fs.mkdirSync(path.join(ROOT, 'public/oneclient'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'public/legal'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'public/oneclient/tos.json'), JSON.stringify(tos, null, 2));
  fs.writeFileSync(path.join(ROOT, 'public/legal/terms.html'), page('Terms of Service', markdownToHtml(terms), site));
  fs.writeFileSync(path.join(ROOT, 'public/legal/privacy.html'), page('Privacy Policy', markdownToHtml(privacy), site));

  const home = `<h1>${esc(site.product)}</h1>
<p>This is the content server for ${esc(site.product)}, a Minecraft client and launcher by ${esc(site.company)}.</p>
<ul><li><a href="/legal/terms">Terms of Service</a></li><li><a href="/legal/privacy">Privacy Policy</a></li><li><a href="/status/index.json">Service status</a></li></ul>`;
  fs.writeFileSync(path.join(ROOT, 'public/index.html'), page('Home', home, site));
  log(`built terms v${site.termsVersion}, privacy v${site.privacyVersion}`);
}

module.exports = { build, markdownToHtml };
if (require.main === module) build();

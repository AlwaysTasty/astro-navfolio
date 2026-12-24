import { head } from '@vercel/blob';
import { RESUME_PATH } from './_lib/files.js';

// /Resume.pdf (rewritten here by vercel.json) serves the résumé uploaded on /files,
// falling back to the committed copy if there is none or Blob is unreachable.
export default async function handler(req, res) {
  try {
    const blob = await head(RESUME_PATH);
    // The query string skips Blob's CDN copy of the previous version.
    const file = await fetch(`${blob.url}?v=${new Date(blob.uploadedAt).getTime()}`);
    if (!file.ok) throw new Error(`blob ${file.status}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Wang-Huiwen-Resume.pdf"');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    return res.status(200).send(Buffer.from(await file.arrayBuffer()));
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, '/resume-fallback.pdf');
  }
}

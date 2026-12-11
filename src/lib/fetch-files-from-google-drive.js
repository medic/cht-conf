const { pipeline } = require('node:stream/promises');
const fs = require('./sync-fs');
const google = require('googleapis').google;
const googleAuth = require('./google-auth');
const { info, warn } = require('./log');

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

// Failures of the connection rather than of the request: the same export asked again can succeed.
// node-fetch, under googleapis, reports a chunked response whose socket closed before the body
// ended as `ERR_STREAM_PREMATURE_CLOSE` (#828).
const TRANSIENT_CODES = new Set([
  'ERR_STREAM_PREMATURE_CLOSE',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
]);

const isTransient = err => Boolean(err && TRANSIENT_CODES.has(err.code));

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// List of valid MIME types: https://developers.google.com/drive/api/v3/manage-downloads#downloading_google_documents
module.exports = async (filesJson, targetDir, mimeType) => {
  const auth = await googleAuth();
  const drive = google.drive({ auth, version:'v3' });

  const files = fs.readJson(filesJson);

  for (const localName of Object.keys(files)) {
    await fetchFile(drive, auth, files[localName], `${targetDir}/${localName}`, mimeType);
  }
};

async function fetchFile(drive, auth, fileId, target, mimeType) {
  fs.mkdir(fs.path.dirname(target));
  info(`Exporting ${fileId} from google drive to ${target}…`);

  for (let attempt = 1; ; attempt++) {
    try {
      const res = await drive.files.export({ auth, fileId, mimeType }, { responseType:'stream' });
      // `pipeline` settles once the file is written and closed, and rejects on an error from
      // either stream, so the next export never starts while this file is still being flushed.
      await pipeline(res.data, fs.fs.createWriteStream(target));
      info(`Successfully wrote ${target}.`);
      return;
    } catch (err) {
      if (attempt >= MAX_ATTEMPTS || !isTransient(err)) {
        // A failed export leaves no partial file behind for a later step to read as a form.
        fs.fs.rmSync(target, { force: true });
        throw err;
      }
      warn(`Exporting ${fileId} failed (${err.message}); retrying, attempt ${attempt + 1} of ${MAX_ATTEMPTS}…`);
      await wait(RETRY_DELAY_MS * attempt);
    }
  }
}

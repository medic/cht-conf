const { expect } = require('chai');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const rewire = require('rewire');
const sinon = require('sinon');

// Loaded once: googleapis takes seconds to require, longer than one hook's timeout.
const fetchFiles = rewire('../../src/lib/fetch-files-from-google-drive');

const MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const premature = () => Object.assign(new Error('Premature close'), { code: 'ERR_STREAM_PREMATURE_CLOSE' });

// A body that sends `chunk` and then fails with `err`, as node-fetch does when the socket of a
// chunked response closes before the body ends.
const failingBody = (chunk, err) => {
  let sent = false;
  return new Readable({
    read() {
      if (!sent) {
        sent = true;
        this.push(chunk);
        return;
      }
      this.destroy(err);
    },
  });
};

describe('fetch-files-from-google-drive', () => {
  let exportStub;
  let waitStub;
  let revert;
  let tmp;
  let filesJson;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cht-conf-gdrive-'));
    filesJson = path.join(tmp, 'forms-on-google-drive.json');
    fs.writeFileSync(filesJson, JSON.stringify({
      'app/death_report.xlsx': 'death-report-id',
      'contact/person-create.xlsx': 'person-create-id',
    }));

    exportStub = sinon.stub();
    waitStub = sinon.stub().resolves();
    revert = fetchFiles.__set__({
      googleAuth: sinon.stub().resolves('auth'),
      google: { drive: () => ({ files: { export: exportStub } }) },
      info: () => {},
      warn: () => {},
      wait: waitStub,
    });
  });

  afterEach(() => {
    revert();
    sinon.restore();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const target = localName => path.join(tmp, 'forms', localName);

  it('writes every configured file and has flushed it when the promise resolves', async () => {
    exportStub.callsFake(({ fileId }) => Promise.resolve({ data: Readable.from([`content of ${fileId}`]) }));

    await fetchFiles(filesJson, path.join(tmp, 'forms'), MIME_TYPE);

    expect(fs.readFileSync(target('app/death_report.xlsx'), 'utf8')).to.equal('content of death-report-id');
    expect(fs.readFileSync(target('contact/person-create.xlsx'), 'utf8')).to.equal('content of person-create-id');
    expect(exportStub.firstCall.args[0])
      .to.deep.equal({ auth: 'auth', fileId: 'death-report-id', mimeType: MIME_TYPE });
    expect(exportStub.firstCall.args[1]).to.deep.equal({ responseType: 'stream' });
    expect(waitStub.callCount).to.equal(0);
  });

  it('asks again when the body closes early, and writes the whole file', async () => {
    exportStub.callsFake(({ fileId }) => Promise.resolve({ data: Readable.from([`content of ${fileId}`]) }));
    exportStub.onFirstCall().resolves({ data: failingBody('partial', premature()) });

    await fetchFiles(filesJson, path.join(tmp, 'forms'), MIME_TYPE);

    expect(exportStub.callCount).to.equal(3);
    expect(exportStub.args.map(([opts]) => opts.fileId))
      .to.deep.equal(['death-report-id', 'death-report-id', 'person-create-id']);
    expect(fs.readFileSync(target('app/death_report.xlsx'), 'utf8')).to.equal('content of death-report-id');
    expect(waitStub.callCount).to.equal(1);
  });

  it('gives up after the last attempt and leaves no partial file', async () => {
    exportStub.callsFake(() => Promise.resolve({ data: failingBody('partial', premature()) }));

    await expect(fetchFiles(filesJson, path.join(tmp, 'forms'), MIME_TYPE))
      .to.be.rejectedWith('Premature close');

    expect(exportStub.callCount).to.equal(3);
    expect(fs.existsSync(target('app/death_report.xlsx'))).to.be.false;
    expect(fs.existsSync(target('contact/person-create.xlsx'))).to.be.false;
  });

  it('does not ask again when the export itself is refused', async () => {
    exportStub.rejects(Object.assign(new Error('File not found: death-report-id.'), { code: 404 }));

    await expect(fetchFiles(filesJson, path.join(tmp, 'forms'), MIME_TYPE))
      .to.be.rejectedWith('File not found');

    expect(exportStub.callCount).to.equal(1);
    expect(waitStub.callCount).to.equal(0);
  });
});

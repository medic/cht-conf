const { expect } = require('chai');
const { validateBranding, validatePartners } = require('../../src/lib/validate-configuration-docs');

describe('validate-configuration-docs', () => {
  describe('validateBranding', () => {
    const attachments = { 'logo.png': {}, 'favicon.ico': {}, 'pwa-icon.svg': {} };

    it('returns valid for the documented branding.json', () => {
      const branding = {
        title: 'My App Name',
        resources: { logo: 'logo.png', favicon: 'favicon.ico', icon: 'pwa-icon.svg' },
      };

      expect(validateBranding(branding, attachments)).to.deep.equal({ valid: true });
    });

    it('returns valid with only a title, or with some of the resources', () => {
      expect(validateBranding({ title: 'My App Name' }, undefined)).to.deep.equal({ valid: true });
      expect(validateBranding({ title: 'My App Name', resources: { logo: 'logo.png' } }, attachments))
        .to.deep.equal({ valid: true });
    });

    it('returns invalid for an empty file', () => {
      const result = validateBranding({}, attachments);

      expect(result.valid).to.be.false;
      expect(result.error).to.equal('"title" is required');
    });

    it('returns invalid for a blank or non-string title', () => {
      expect(validateBranding({ title: '  ' }, attachments).error).to.equal('"title" is not allowed to be empty');
      expect(validateBranding({ title: 5 }, attachments).error).to.equal('"title" must be a string');
    });

    it('returns invalid when resources is not an object of file names', () => {
      expect(validateBranding({ title: 'App', resources: 'logo.png' }, attachments).error)
        .to.equal('"resources" must be of type object');
      expect(validateBranding({ title: 'App', resources: { logo: { file: 'logo.png' } } }, attachments).error)
        .to.equal('"resources.logo" must be a string');
    });

    it('reports every problem at once', () => {
      const result = validateBranding({ resources: { logo: 1, favicon: '' } }, attachments);

      expect(result.valid).to.be.false;
      expect(result.error).to.equal(
        '"title" is required; "resources.logo" must be a string; "resources.favicon" is not allowed to be empty'
      );
      expect(validateBranding({ resources: { logo: 'logo.png', icon: 'icon.png' } }, attachments).error).to.equal(
        '"title" is required; "resources.icon" refers to "icon.png", which is not in the branding directory'
      );
    });

    it('returns invalid when the file is not a JSON object', () => {
      expect(validateBranding(null, attachments).error).to.equal('"value" must be of type object');
      expect(validateBranding(['App'], attachments).error).to.equal('"value" must be of type object');
    });

    it('returns invalid when a resource is not in the branding directory', () => {
      const branding = { title: 'App', resources: { logo: 'logo.png', icon: 'icon.png' } };

      expect(validateBranding(branding, attachments)).to.deep.equal({
        valid: false,
        error: '"resources.icon" refers to "icon.png", which is not in the branding directory',
      });
      expect(validateBranding(branding, undefined).error).to.equal(
        '"resources.logo" refers to "logo.png", which is not in the branding directory; ' +
        '"resources.icon" refers to "icon.png", which is not in the branding directory'
      );
    });
  });

  describe('validatePartners', () => {
    const attachments = { 'partnerA.png': {}, 'partnerB.png': {} };

    it('returns valid for the documented partners.json', () => {
      const partners = { resources: { partnerA: 'partnerA.png', partnerB: 'partnerB.png' } };

      expect(validatePartners(partners, attachments)).to.deep.equal({ valid: true });
    });

    it('returns valid when there are no partners yet', () => {
      expect(validatePartners({ resources: {} }, undefined)).to.deep.equal({ valid: true });
    });

    it('returns invalid for an empty file', () => {
      expect(validatePartners({}, attachments)).to.deep.equal({ valid: false, error: '"resources" is required' });
    });

    it('returns invalid when a partner logo is not a file name', () => {
      expect(validatePartners({ resources: { partnerA: ['partnerA.png'] } }, attachments).error)
        .to.equal('"resources.partnerA" must be a string');
    });

    it('returns invalid when a partner logo is not in the partners directory', () => {
      const partners = { resources: { partnerA: 'partnerA.png', partnerC: 'partnerC.png' } };

      expect(validatePartners(partners, attachments)).to.deep.equal({
        valid: false,
        error: '"resources.partnerC" refers to "partnerC.png", which is not in the partners directory',
      });
    });
  });
});

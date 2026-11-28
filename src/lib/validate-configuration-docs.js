const joi = require('joi');

const fileName = joi.string().min(1);

// cht-core reads `title` for the app name and looks up `resources.logo`, `resources.favicon` and
// `resources.icon` in the doc's attachments.
const BrandingSchema = joi.object({
  title: joi.string().trim().min(1).required(),
  resources: joi.object({
    logo: fileName,
    favicon: fileName,
    icon: fileName,
  }).unknown(true),
}).unknown(true);

// The admin app lists every entry of `resources` as a partner name and the attachment holding its logo.
const PartnersSchema = joi.object({
  resources: joi.object().pattern(joi.string().min(1), fileName).required(),
}).unknown(true);

// File names that the schema rejects are reported by the schema, so only non-empty strings are looked up.
const findMissingAttachments = (resources, attachments = {}, directoryName) => {
  if (!resources || typeof resources !== 'object' || Array.isArray(resources)) {
    return [];
  }

  return Object
    .entries(resources)
    .filter(([, file]) => typeof file === 'string' && file && !Object.hasOwn(attachments, file))
    .map(([key, file]) => `"resources.${key}" refers to "${file}", which is not in the ${directoryName} directory`);
};

const validate = (schema, json, attachments, directoryName) => {
  const { error } = schema.validate(json, { abortEarly: false });
  const problems = [
    ...(error ? error.details.map(detail => detail.message) : []),
    ...findMissingAttachments(json?.resources, attachments, directoryName),
  ];

  return problems.length ? { valid: false, error: problems.join('; ') } : { valid: true };
};

module.exports = {
  /**
   * @param json Content of branding.json
   * @param attachments Attachments built from the branding directory, keyed by file name
   */
  validateBranding: (json, attachments) => validate(BrandingSchema, json, attachments, 'branding'),
  /**
   * @param json Content of partners.json
   * @param attachments Attachments built from the partners directory, keyed by file name
   */
  validatePartners: (json, attachments) => validate(PartnersSchema, json, attachments, 'partners'),
};

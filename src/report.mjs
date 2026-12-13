import { validateJsonSchema, buildSchemaRepairPrompt } from '../vendor/cospan/schema.mjs';
const strings = { type: 'array', items: { type: 'string' } };
const schema = {
  type: 'object', additionalProperties: false,
  required: ['verdict', 'summary', 'files', 'tests', 'risks'],
  properties: {
    verdict: { type: 'string', enum: ['pass', 'revise', 'blocked'] },
    summary: { type: 'string', pattern: '\\S' }, files: strings, tests: strings, risks: strings
  }
};
export function validateReport(value) {
  const { ok, errors } = validateJsonSchema(value, schema);
  if (!ok) throw new Error(buildSchemaRepairPrompt(schema, errors));
  return value;
}

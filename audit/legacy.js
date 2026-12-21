// The converter in the shape the audit scripts and their stored results use: { locator, status, reason?, warning?, hint? }.
// The library gives the shape of contract/report.schema.json; the audit keeps its own words, so that audit/spec/cases.js,
// audit/device/results/ and the corpus summary stay as they were recorded. One side at a time: `opts.loose` on or off.
'use strict';

const { attempt } = require('../lib/converter');

const STATUS = Object.freeze({ SUCCESS: 'success', SKIPPED_IOS: 'skipped_ios', SKIPPED: 'skipped' });

function convertXpathToUiSelector(xpath, opts) {
  const r = attempt(xpath, opts);
  if (r.locator) return { locator: r.locator, status: STATUS.SUCCESS, ...(r.warnings.length ? { warning: r.warnings.join('; ') } : {}) };
  return { locator: xpath, status: r.status === 'ignored' ? STATUS.SKIPPED_IOS : STATUS.SKIPPED, reason: r.reason.message, ...(r.hint ? { hint: r.hint } : {}) };
}

module.exports = { convertXpathToUiSelector, STATUS };

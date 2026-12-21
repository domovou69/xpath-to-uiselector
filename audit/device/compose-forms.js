// KR forms: R fuzz forms on the Compose screen (run.js --compose). The real-world fuzz builds its screens from JSON, which a
// Compose screen cannot be; so a few representative forms of the real-world locators (audit/corpus/frequencies.md)
// run here instead, with values taken from ComposeActivity.kt. The UiSelector is not written by hand: it is what the
// converter returns, so a wrong conversion shows as a difference on the device.
'use strict';

const { convert } = require('../../lib/converter');

const FORMS = [
  ['KR01', '@resource-id (35.5 % of the literals)', '//*[@resource-id="item_text"]'],
  ['KR02', 'contains() with a class step (9.4 %)', '//android.widget.TextView[contains(@text,"Item")]'],
  ['KR03', '(…)[n] instance (3.4 %)', '(//android.widget.TextView)[4]'],
  ['KR04', '//A//B descendant chain (5.5 %), repeated containers', '//*[@resource-id="item"]//android.widget.TextView'],
  ['KR05', 'and with a wildcard step (17.6 %)', '//*[@text="Item 1" and @resource-id="item_text"]'],
];

// case-shaped objects for run.js: the expected class is the converter's own (a warning = close)
function composeForms() {
  return FORMS.map(([id, form, xpath]) => {
    const r = convert(xpath);
    if (r.status !== 'exact' && r.status !== 'close') throw new Error(`${id} ${xpath}: the converter does not convert it (${r.reason.message})`);
    const warning = r.warnings.join('; ') || undefined;
    return { id, form, xpath, expect: r.status, uiselector: r.locator, warning, screen: 'compose' };
  });
}

module.exports = { composeForms, FORMS };

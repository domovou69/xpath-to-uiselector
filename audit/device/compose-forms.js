// KR forms: R fuzz forms on the Compose screen (run.js --compose). The real-world fuzz builds its screens from JSON, which a
// Compose screen cannot be; so a few representative forms of the real-world locators (audit/corpus/frequencies.md)
// run here instead, with values taken from ComposeActivity.kt. The UiSelector is not written by hand: it is what the
// converter returns, so a wrong conversion shows as a difference on the device.
'use strict';

const { convertXpathToUiSelector } = require('../../lib/converter');
const STATUS = require('../../lib/status');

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
    const r = convertXpathToUiSelector(xpath);
    if (r.status !== STATUS.SUCCESS) throw new Error(`${id} ${xpath}: the converter skips it (${r.reason})`);
    return { id, form, xpath, expect: r.warning ? 'close' : 'exact', uiselector: r.locator, warning: r.warning, screen: 'compose' };
  });
}

module.exports = { composeForms, FORMS };

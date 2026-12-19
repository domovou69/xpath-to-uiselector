// S-mode screens for LocatorLab (format: LocatorLab/app/src/main/kotlin/.../LabActivity.kt). Every S case
// runs on every screen, so each screen is both a place where cases match and a trap for the others:
//   attrs    one or more targets for every attribute, literal and function case, with near misses
//            (case variants, null vs. "", a Kelvin sign that lower-case() folds to "k", a range widget)
//   tree     duplicates at several depths, nested matches (a Button inside a Button, a ListView inside a
//            ListView), several matches per container, the same text inside and outside containers
//   deep     a 100-level chain with markers above and below the 70-level source limit
//   windows  a second window (PopupWindow) and a toast
//   nest     several containers of one class (one without matches, one nested in another), matches before,
//            between and after them; null vs. "" for text and content-desc, ids, a range widget
//   traps    near misses that kill the mutants of the S cases no other screen tells apart (run.js --mutants)
'use strict';

const P = 'com.example.app:id/';
const n = (c, t, x = {}) => ({ c, ...(t === undefined ? {} : { t }), ...x });
const TV = (t, x) => n('android.widget.TextView', t, x);
const BTN = (t, x) => n('android.widget.Button', t, x);
const box = (k, x = {}) => n('android.widget.LinearLayout', undefined, { k, ...x });
const row = (...k) => box(k, { row: true });
// lays leaves out in rows of `per`, so a screen with many leaves keeps readable sizes
const grid = (leaves, per = 4) => box(Array.from({ length: Math.ceil(leaves.length / per) }, (_, i) => row(...leaves.slice(i * per, i * per + per))));

const attrs = {
  name: 'attrs',
  root: grid([
    // A: attributes and class steps
    BTN('Sign in', { id: `${P}login`, b: { clickable: true, focusable: true } }),
    TV('Total'), TV('total'), TV('TOTAL'), TV('Subtotal'), TV(' Total '), TV('Total: 42'), TV('Grand Total USD'),
    n('android.widget.ImageButton', undefined, { d: 'Open menu', b: { clickable: true } }),
    n('android.widget.ImageView', undefined, { d: 'Main menu' }), n('android.widget.ImageView', undefined, { d: 'Menu open' }),
    n('android.widget.EditText', 'Email', { b: { focusable: true, clickable: true } }), n('android.widget.EditText', ''),
    TV('', { d: '' }), TV(undefined, { d: 'Has desc' }), TV('Has text'),
    TV('Empty id', { id: '' }), TV('Short id', { id: 'login' }), TV('Long id', { id: `${P}login_button` }),
    n('android.view.View', 'x'), n(null, 'x'), n('android.view.View', 'y'),
    n('com.example.app.Outer$Inner', 'Dollar class'),
    // B: booleans and index
    n('android.widget.CheckBox', 'Unchecked box', { b: { checkable: true } }),
    n('android.widget.CheckBox', 'Checked box', { b: { checkable: true, checked: true } }),
    TV('Disabled', { b: { enabled: false } }), TV('Focusable', { b: { focusable: true } }), TV('Focused', { b: { focusable: true, focused: true } }),
    TV('Long', { b: { 'long-clickable': true } }), TV('Scroll', { b: { scrollable: true } }), TV('Selected', { b: { selected: true } }),
    TV('Password', { b: { password: true } }),
    // C: string functions
    TV('v1.5'), TV('1x5'), n('android.widget.SeekBar', undefined, { range: 50 }), TV('50.0'),
    n('android.widget.SeekBar', undefined, { range: 1.5 }), n('android.widget.SeekBar', undefined, { range: 21.5 }), TV('21 items'),
    n('android.widget.RadioButton', 'Radio'),
    // normalize-space, string-length, translate: whitespace runs, a tab, CR LF, a character outside the BMP, a
    // 5-character float string, deleted characters
    TV('To tal'), TV('To  tal'), TV('To\ttal'), TV('Total\t'), TV('ab\r\nc'), TV('\u{1F600}abcd'),
    n('android.widget.SeekBar', undefined, { range: 10.25 }), TV('-A-b-'), TV('a-b'), TV('AB'),
    BTN('Hidden button', { hide: true }),
    // D: logic
    BTN('OK', { b: { clickable: true } }), BTN('OK', { b: { enabled: false } }), TV('Yes'), TV(undefined, { d: 'OK' }),
    TV('A', { b: { clickable: true } }), TV('B', { d: 'c' }), TV('A', { d: 'c' }), TV('B'), TV(undefined, { d: 'B' }),
    TV('ab'), TV('ba'), TV('a only'), TV('Ad banner'), TV('O'),
    // G: literals
    TV('Say "hi"'), TV('C:\\Temp\\'), TV("it's"), TV('a]b'), TV('a/b'), TV('Price: $5'), TV('Pay $5.00 (incl.) now'),
    TV('Line 1\nLine 2'), TV('Grüße'), TV('a;b'), TV('f(x)'), TV('bell\u0007'), TV('a"b'), TV('%s'), TV('${name}'), TV('xa\\by'),
    // H: regexes and case
    TV('Ok'), TV('ok'), TV('O\u212A'), TV('xyz'), TV('aeiou'), TV('Total: 4x'),
    // ^X$: $ also matches before a final \n, not before \r or a second \n; ^ only at the start
    TV('Total: 7\n'), TV('Total: 8\n\n'), TV('Total: 9\r'), TV('x\nTotal: 3'), TV('ok\n'),
    // V: numbers
    TV('1'), TV('1.0'), TV('01'),
    // E, X: classes and positions
    n('android.widget.ImageButton', 'Image', { b: { clickable: true } }), BTN('Add'), BTN('Add', { b: { enabled: false } }),
    TV('Hidden', { hide: true }),
  ]),
};

const item = (t, x) => row(TV(t, x), BTN('Add'));
const tree = {
  name: 'tree',
  root: box([
    row(BTN('Add'), TV('Name'), TV('Item')),
    n('android.widget.ListView', undefined, { id: `${P}list`, k: [item('Item'), item('Item'), box([item('Item'), TV('Deeper item')])] }),
    n('android.widget.ListView', undefined, { id: `${P}other_list`, k: [
      item('Item'),
      n('android.widget.ListView', undefined, { id: `${P}inner_list`, k: [item('Item'), item('Inner')] }),
    ] }),
    row(BTN('Outer', { k: [BTN('Inner button')] }), box([box([BTN('Deep button')])]), n('android.widget.ImageButton', 'Image')),
    row(TV('Name', { id: `${P}name_label` }), TV('Value'), TV('Total'), BTN('OK')),
    row(n('android.widget.CheckBox', 'Unchecked box', { b: { checkable: true } }), BTN('Add', { b: { enabled: false } }), TV('A'), TV('B')),
  ]),
};

// a chain of `depth` boxes; markers every 10 levels (the source stops at 70)
const chain = (depth) => {
  let node = TV('Deep marker');
  // each box has its own resource id, so equal bounds do not make fingerprints collide
  for (let d = depth; d > 0; d--) node = box(d % 10 === 0 ? [TV(`Depth ${d}`), node] : [node], { id: `${P}d${d}` });
  return node;
};
const deep = { name: 'deep', root: box([row(BTN('Add'), TV('Total')), box([chain(100)], { w: 4 })]) };

const windows = {
  name: 'windows',
  toast: 'Saved',
  root: box([row(BTN('Add'), TV('Item'), TV('Total')), box([BTN('OK'), TV('Name')], { w: 3 })]),
  popup: box([row(BTN('Popup button'), TV('Item', { id: `${P}popup_item` }), BTN('Add'))]),
};

const L = (id, k) => n('android.widget.ListView', undefined, { id: `${P}${id}`, k });
const nest = {
  name: 'nest',
  root: box([
    row(TV('Before'), BTN('Add'), TV(undefined, { d: 'menu before' })),
    L('empty', [row(BTN('No text'))]),
    L('first', [item('First 1'), item('First 2')]),
    row(TV('Between'), BTN('Add', { b: { clickable: true } })),
    // a first container with the id `second` and too few TextViews: the per-container instance then differs from
    // the XPath's position (E11)
    L('second', [item('Early 1'), item('Early 2')]),
    L('second', [item('Second 1'), L('nested', [item('Nested 1'), item('Nested 2')]), item('Second 2')]),
    L('third', [item('Third 1'), item('')]),
    row(TV('After'), n('android.widget.EditText', 'Typed'), n('android.widget.EditText', ''), n('android.widget.EditText')),
    row(TV('', { d: '' }), TV(undefined, { d: 'main menu' }), TV('No desc'), TV(''), n('android.widget.SeekBar', undefined, { range: 30 })),
    row(TV('Tagged', { id: `${P}tagged`, b: { clickable: true } }), TV('Untagged', { b: { clickable: true } }), TV('Short', { id: 'short' })),
  ]),
};

// Traps for the mutants of the S cases (audit/device/mutants.js, run.js --mutants): elements that tell a wrong
// conversion from the right one where no other screen does. Each element is close to a case's target but not it:
// the same value with more text after it or in another case, a subclass whose name ends like the class
// (CheckedTextView, ExpandableListView, MaterialButton), a lower-case package segment that a case-insensitive class
// regex would match, a container holding its match in another way. The order matters: the cases with instance(n),
// [1] or @index read the first element of a kind, so the traps of those come first or at index 0 of their row.
const CTV = 'android.widget.CheckedTextView';
const CHIP = 'com.example.app.buttons.Chip';
const MBTN = 'com.google.android.material.button.MaterialButton';
const traps = {
  name: 'traps',
  root: box([
    // C31: a lower-case "button" class before the buttons; E02, C29: "Add more" and "add" before the first "Add"
    row(n(CHIP, 'Chip'), BTN('Add more'), BTN('add'), n('com.example.app.ButtonBar', 'Bar')),
    // B15, A03, A25: a CheckedTextView first (index 0), then two TextViews; C29: the chip with the text "Add"
    row(n(CTV, 'Total'), n(CHIP, 'Add'), TV('Plain'), TV('Text')),
    // O01, D01, D02: an element at index 0 for each wrong form of Button + "OK"
    row(BTN('OK!', { b: { clickable: true } }), TV('Sign in!'), TV('Sign In'), TV('Deep marker 2')),
    row(BTN('ok', { b: { clickable: true } }), TV('deep marker'), TV('Hidden 2'), TV('hidden')),
    row(TV('OK'), TV(undefined, { d: 'Hidden' }), TV(undefined, { d: 'Open menu!' }), TV(undefined, { d: 'Open Menu' })),
    row(n(MBTN, 'OK'), TV(undefined, { d: 'OK!' }), TV(undefined, { d: 'ok' }), TV('Room 21')),
    // A16, X08: the class without its exact name, the text with more after it or in another case
    row(n('android.view.View', 'xy'), n('android.view.View', 'X'), n('android.widget.ImageView', 'x'), TV('TO TAL')),
    // D09, D10, X01, X04: the other branch, the other case, the description with more or in another case
    row(TV('a', { b: { clickable: true } }), TV('B', { b: { clickable: true } }), TV('A', { d: 'cc' }), TV('A', { d: 'C' })),
    row(TV(undefined, { d: 'c' }), TV('a', { d: 'c' }), TV('Total usd'), TV('USD total')),
    // G: each literal with more text after it and in another case
    grid([
      TV("it's!"), TV("IT'S"), TV('a]b!'), TV('A]B'), TV('a/b!'), TV('A/B'), TV('Price: $5!'), TV('PRICE: $5'),
      TV('Line 1\nLine 2!'), TV('LINE 1\nLINE 2'), TV('Grüße!'), TV('grüße'), TV('a;b!'), TV('A;B'), TV('f(x)!'), TV('F(X)'),
      TV('%s!'), TV('%S'), TV('${name}!'), TV('${NAME}'),
      TV('say "hi"'), TV('c:\\temp\\'), TV('$5.00 (INCL.)'), TV('A"B'), TV('xA\\By'), TV('total: 5'),
      // H11: the dot is one character (a letter, a CR), the description, another case
      TV('Line 1xLine 2'), TV('Line 1\rLine 2'), TV(undefined, { d: 'Line 1xLine 2' }), TV('line 1xline 2'),
    ]),
    // resource ids in another case or with more after them
    row(TV('Id 1', { id: `${P}Login` }), TV('Id 2', { id: 'Login' }), TV('Id 3', { id: 'login_extra' })),
    // subclasses whose names end like the class
    row(n('com.google.android.material.textfield.TextInputEditText', 'Typed'), n('androidx.appcompat.widget.AppCompatCheckBox', 'Agree', { b: { checkable: true } }),
      n('com.example.android.widget.ImageCard', 'Card')),
    // E09, E12, E13, E14, F01, F03, F10, F12, L05, C32: an ExpandableListView before the first ListView, with a
    // CheckedTextView first, a row and a ListView inside it. That ListView holds another: an outer instance(1) with a
    // childSelector starts at the inner one, finds no ListView in it and goes on to the next container (SEL-14), so it
    // finds another element than instance(0) (E13)
    n('android.widget.ExpandableListView', undefined, { id: `${P}list_more`, k: [n(CTV, 'Checked item'), item('Item'),
      L('exp_inner', [TV('E1'), L('exp_inner2', [TV('E2')])])] }),
    // the first ListView: a TextView straight inside it first, "Add more" and "add" but no "Add", two nested ListViews
    L('list', [TV('Direct item'), BTN('Add more'), BTN('add'), row(TV('Item 2'), BTN('Open')), row(TV('item'), BTN('Open')),
      L('in_a', [TV('A1')]), L('in_b', [TV('B1')])]),
    // F03: the id in another case; C32: a "listview" package segment
    box([TV('Item')], { id: `${P}List` }),
    n('com.example.app.listview.Feed', undefined, { k: [TV('Feed item')] }),
  ]),
};

const SCREENS = [attrs, tree, deep, windows, nest, traps];

// The Compose screen is not JSON: ComposeActivity.kt builds it. Only the K cases run on it (audit/spec/cases.js).
const COMPOSE = { name: 'compose', activity: '.ComposeActivity' };

module.exports = { SCREENS, COMPOSE };

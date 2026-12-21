// S cases: synthetic edge cases derived from reference/ (PLAN.md section 4).
//
// Each case is an XPath with its expected class and, where it converts, the
// UiSelector written by hand from the reference rows it cites:
//   exact  the UiSelector finds the same elements in the same order
//   close  it converts with `warning`; the difference is described
//   unsupported   no UiSelector; `reason` says why
// Stage 3 ran every case on the emulator before the converter exists
// (audit/device/, results in audit/device/results/s-summary.md). A case whose
// expectation the device corrected or refined carries `device`: what the device
// showed. `npm run spec:check` checks that every reference row is cited.
//
// Regex conventions (the converter emits the same):
//   - every regex metacharacter of a literal is escaped with `\`;
//   - `"` and `\` in a literal become `\x22` and `\x5c`, because the server's
//     string literal cannot hold `\` before `"` or at the end (SRV-23);
//   - `(?s)` wherever `.*` is added, so `.` also crosses line breaks.

const U = 'new UiSelector()';
const r = String.raw;

const exact = (id, xpath, uiselector, refs, note) => ({ id, xpath, expect: 'exact', uiselector, refs, ...(note ? { note } : {}) });
const close = (id, xpath, uiselector, refs, warning) => ({ id, xpath, expect: 'close', uiselector, refs, warning });
const unsupported = (id, xpath, reason, refs) => ({ id, xpath, expect: 'unsupported', reason, refs });
const dev = (c, device) => ({ ...c, device });
// the warning of every classNameMatches conversion: correct on server 11.5.0, not on the 10.6.6 of Appium 3
const CLASSES = 'classNameMatches: on Appium 3, findElements returns only some of the matches';
// a case for the loose side (`opts.loose`, `--loose`): a wider form with a warning, never exact. convert() gives a loose form only
// when no exact or other close form exists (L05 is no loose case); the other L cases are scored with attempt(xpath, { loose: true })
const loose = (id, xpath, uiselector, refs, warning) => ({ ...close(id, xpath, uiselector, refs, warning), opts: { loose: true } });

const CASES = [
  // --- A: attributes and class steps ---
  exact('A01', '//android.widget.Button', `${U}.className("android.widget.Button")`, ['SEL-01', 'SRV-03', 'SRV-20']),
  exact('A02', '//*[@text="Sign in"]', `${U}.text("Sign in")`, ['SEL-01', 'SRV-05']),
  exact('A03', '//android.widget.TextView[@text="Total"]', `${U}.className("android.widget.TextView").text("Total")`, ['SEL-01']),
  exact('A04', '//*[@content-desc="Open menu"]', `${U}.description("Open menu")`, ['SEL-01', 'SRV-08']),
  exact('A05', '//*[@resource-id="com.example.app:id/login"]', `${U}.resourceId("com.example.app:id/login")`, ['SEL-01', 'SRV-07']),
  exact('A06', '//*[@class="android.widget.EditText"]', `${U}.className("android.widget.EditText")`, ['SEL-01', 'SRV-08']),
  dev(exact('A07', '//*[@package="com.example.app"]', `${U}.packageName("com.example.app")`, ['SEL-01', 'SRV-08']),
    'run with LocatorLab\'s package: an app cannot set another package on its nodes'),
  unsupported('A08', '//*[@text=""]', 'every element without text has text="" in the page source; text("") needs a non-null text', ['SRV-05']),
  unsupported('A09', '//*[@resource-id=""]', 'an empty resource-id is never written, so the XPath matches nothing', ['SRV-07']),
  exact('A10', '//*[@content-desc=""]', `${U}.description("")`, ['SRV-04', 'SRV-08'], 'only a non-null empty description is written; oracle'),
  unsupported('A11', '//*[@bounds="[0,0][100,100]"]', 'bounds has no UiSelector criterion', ['SRV-11']),
  close('A12', '//android.widget.Button[@displayed="true"]', `${U}.className("android.widget.Button")`, ['SRV-11', 'SRV-12'],
    'displayed="true" is dropped: with the default settings the page source lists only displayed elements; with allowInvisibleElements on, the XPath leaves hidden elements out and the UiSelector does not'),
  unsupported('A28', '//*[@displayed="false"]', 'with the default settings the page source lists only displayed elements, so the XPath matches nothing', ['SRV-12']),
  unsupported('A13', '//*[@password="true"]', 'password has no UiSelector criterion', ['SRV-11']),
  unsupported('A14', '//*[@hint="Email"]', 'hint has no UiSelector criterion', ['SRV-11']),
  dev(unsupported('A15', '//com.example.app.Outer$Inner', 'the XPath parser rejects $ in a name test, and the page source writes the tag with . for $', ['SRV-03']),
    'the XPath fails (invalid selector, col 24: $); the tag is <com.example.app.Outer.Inner>, @class keeps the $'),
  dev(close('A16', '//android.view.View[@text="x"]', `${U}.className("android.view.View").text("x")`, ['SRV-03'],
    'elements with no class name also appear as android.view.View in the page source'), 'XPath 2, UiSelector 1: the node without a class name'),
  exact('A17', '//*[@resource-id="login"]', `${U}.resourceId("login")`, ['SEL-01'], 'a short id matches only a short resource id on both sides'),
  unsupported('A18', '//*[@name="OK"]', 'the page source has no name attribute (name is an alias of text for getAttribute only)', ['SRV-11']),
  // existence tests (skipped-form coverage)
  exact('A20', '//android.widget.EditText[@text]', `${U}.className("android.widget.EditText")`, ['SRV-05'], 'text is written on every element: dropped'),
  exact('A21', '//*[@content-desc]', `${U}.descriptionMatches("(?s).*")`, ['SRV-04', 'SRV-08'], 'content-desc is written when non-null, "" included'),
  exact('A22', '//*[@resource-id]', `${U}.resourceIdMatches("(?s).+")`, ['SRV-07']),
  exact('A23', '//*[@content-desc!=""]', `${U}.descriptionMatches("(?s).+")`, ['SRV-04', 'SRV-08']),
  close('A24', '//*[@text!=""]', `${U}.textMatches("(?s).+")`, ['SRV-05', 'SRV-06'],
    'a range widget (SeekBar, ProgressBar) has a text only in the page source, so the XPath also finds it'),
  close('A25', '(//android.widget.TextView[@text and @text!=""])[2]', `${U}.className("android.widget.TextView").textMatches("(?s).+").instance(1)`, ['SRV-05', 'SEL-10'],
    'a range widget (SeekBar, ProgressBar) has a text only in the page source, so the XPath also finds it'),
  exact('A26', '//*[@content-desc and contains(@content-desc,"menu")]', `${U}.descriptionMatches("(?s).*menu.*")`, ['SRV-04', 'XP-02']),
  exact('A27', '//*[@resource-id!=""][@clickable="true"]', `${U}.resourceIdMatches("(?s).+").clickable(true)`, ['SRV-07', 'SEL-04']),
  unsupported('A19', '//*[@resourceId="com.example.app:id/login"]', 'the page source has no resourceId attribute (alias for getAttribute only)', ['SRV-11']),

  // --- B: booleans and index ---
  exact('B01', '//*[@checked="true"]', `${U}.checked(true)`, ['SEL-04', 'SRV-09']),
  exact('B02', '//android.widget.CheckBox[@checked="false"]', `${U}.className("android.widget.CheckBox").checked(false)`, ['SEL-04']),
  exact('B03', '//*[@checkable="true"]', `${U}.checkable(true)`, ['SEL-04']),
  exact('B04', '//*[@clickable="true"]', `${U}.clickable(true)`, ['SEL-04']),
  exact('B05', '//*[@enabled="false"]', `${U}.enabled(false)`, ['SEL-04']),
  exact('B06', '//*[@focusable="true"]', `${U}.focusable(true)`, ['SEL-04']),
  exact('B07', '//*[@focused="true"]', `${U}.focused(true)`, ['SEL-04']),
  exact('B08', '//*[@long-clickable="true"]', `${U}.longClickable(true)`, ['SEL-04']),
  exact('B09', '//*[@scrollable="true"]', `${U}.scrollable(true)`, ['SEL-04']),
  exact('B10', '//*[@selected="true"]', `${U}.selected(true)`, ['SEL-04']),
  exact('B11', '//*[@enabled=true()]', `${U}.enabled(true)`, ['SRV-09', 'XP-06']),
  dev(exact('B12', '//*[not(@checked="true")]', `${U}.checked(false)`, ['SRV-09', 'SEL-04']),
    'while a toast is in the page source, the XPath also returns it (SRV-13); every other screen EQUAL'),
  unsupported('B13', '//*[@checked="TRUE"]', 'booleans are written as lower-case true/false, so the XPath matches nothing', ['SRV-09']),
  exact('B14', '//*[@index="2"]', `${U}.index(2)`, ['SEL-09', 'SRV-10']),
  exact('B15', '//android.widget.TextView[@index=0]', `${U}.className("android.widget.TextView").index(0)`, ['SEL-09', 'XP-06']),
  unsupported('B16', '//*[@index="02"]', 'a string comparison with "02" never matches the written index', ['SRV-10', 'SRV-24']),
  // was a skip; an always-true test is dropped (user's decision, skipped-form coverage)
  exact('B17', '//*[@checked]', U, ['SRV-09'], 'checked is written on every element, so the test is always true and is dropped'),
  exact('B18', '//android.widget.TextView[@index]', `${U}.className("android.widget.TextView")`, ['SRV-10']),

  // --- C: string functions ---
  exact('C01', '//*[contains(@text,"Total")]', `${U}.textMatches("(?s).*Total.*")`, ['XP-02', 'SEL-02', 'SEL-03']),
  exact('C02', '//*[starts-with(@text,"Total")]', `${U}.textMatches("(?s)Total.*")`, ['XP-02', 'SEL-02', 'SEL-03']),
  exact('C03', '//*[ends-with(@text,"USD")]', `${U}.textMatches("(?s).*USD")`, ['XP-02', 'SEL-03']),
  exact('C04', '//*[contains(@content-desc,"menu")]', `${U}.descriptionMatches("(?s).*menu.*")`, ['XP-02', 'SEL-02', 'SEL-03']),
  exact('C05', '//*[contains(@resource-id,":id/login")]', `${U}.resourceIdMatches("(?s).*:id/login.*")`, ['XP-02', 'SEL-03']),
  dev(close('C06', '//*[contains(@class,"Button")]', r`${U}.classNameMatches("(?s).*Button.*")`, ['XP-02', 'SEL-03', 'SRV-33'], CLASSES),
    'server 10.6.6 (Appium 3): findElements returned 1 to 3 of 8 elements (attrs) and 4 of 13 (tree); 11.5.0 returns all'),
  exact('C07', '//*[starts-with(@package,"com.example")]', r`${U}.packageNameMatches("(?s)com\.example.*")`, ['XP-02', 'SEL-03']),
  exact('C08', '//*[contains(@text,"")]', U, ['XP-02'], 'true for every element: dropped, as //*'),
  dev(close('C09', '//*[contains(@text,"1.5")]', r`${U}.textMatches("(?s).*1\.5.*")`, ['XP-02', 'SEL-03', 'SRV-06'],
    'a range widget (SeekBar, ProgressBar) has a text only in the page source, so the XPath also finds it'),
    'a SeekBar at 1.5 and one at 21.5 (attrs) match the XPath only; found by the LLM comparison pilot (audit/llm/)'),
  unsupported('C10', '//android.widget.SeekBar[@text="50.0"]', 'a range widget\'s text in the page source is its current value, not getText()', ['SRV-06']),
  unsupported('C11', '//*[@text="50.0"]', 'a float-shaped text may be a range widget\'s value, which only the page source has', ['SRV-06']),
  dev(unsupported('C12', '//*[contains(text(),"Total")]', 'the page source has no text nodes; on the device the XPath fails with a type error', ['XP-07']),
    'XPath error "Value does not match a required type" on every screen'),
  unsupported('C13', '//*[text()="Total"]', 'the page source has no text nodes, so text() matches nothing', ['XP-07']),
  exact('C14', '//*[normalize-space(@text)="Total"]', r`${U}.textMatches("[ \t\n\r]*Total[ \t\n\r]*")`, ['XP-10']),
  close('C15', '//*[string-length(@text)=5]', r`${U}.textMatches("[\s\S]{5}")`, ['XP-10', 'SRV-06'], 'a range widget (SeekBar, ProgressBar) has a text only in the page source, so the XPath also finds it'),
  exact('C16', '//*[@text=concat("Tot","al")]', `${U}.text("Total")`, ['XP-01']),
  unsupported('C17', '//*[substring(@text,1,3)="Tot"]', 'substring() is not converted', ['XP-01']),
  close('C18', '//*[starts-with(@text,"21")]', r`${U}.textMatches("(?s)21.*")`, ['XP-02', 'SRV-06'],
    'a range widget (SeekBar, ProgressBar) has a text only in the page source, so the XPath also finds it'),
  exact('C19', '//*[normalize-space(@text)="To tal"]', r`${U}.textMatches("[ \t\n\r]*To[ \t\n\r]+tal[ \t\n\r]*")`, ['XP-10']),
  unsupported('C20', '//*[normalize-space(@text)=" Total"]', 'normalize-space() never returns a value with leading, trailing, repeated or non-space whitespace, so the XPath matches nothing', ['XP-10']),
  exact('C21', '//*[string-length(@text)=2]', r`${U}.textMatches("[\s\S]{2}")`, ['XP-10'], 'no float string is shorter than 3 ("0.0"), so no range widget'),
  unsupported('C22', '//*[string-length(@text)=0]', 'the test holds for "", which every element without text has in the page source', ['XP-10', 'SRV-05']),
  close('C23', '//*[starts-with(@class,"android.widget.Image")]', r`${U}.classNameMatches("(?s)android\.widget\.Image.*")`, ['XP-02', 'SEL-03', 'SRV-33'], CLASSES),
  close('C24', '//*[ends-with(@class,"Button")]', `${U}.classNameMatches("(?s).*Button")`, ['XP-02', 'SEL-03', 'SRV-33'], CLASSES),
  close('C25', '//*[matches(@class,"Image(Button|View)$")]', `${U}.classNameMatches("(?d)(?s:.*)(?-s:Image(Button|View)$)(?s:.*)")`, ['XP-03', 'SEL-03', 'SRV-33'], CLASSES),
  close('C26', '//*[@class="android.widget.Button" or @class="android.widget.ImageButton"]', r`${U}.classNameMatches("android\.widget\.Button|android\.widget\.ImageButton")`, ['SEL-03', 'SRV-33'], CLASSES),
  close('C27', '//*[self::android.widget.Button or self::android.widget.ImageButton][@enabled="true"]', r`${U}.classNameMatches("android\.widget\.Button|android\.widget\.ImageButton").enabled(true)`, ['SEL-03', 'SEL-04', 'SRV-33'], CLASSES),
  close('C28', '//android.widget.ImageButton[contains(@class,"Button")]', `${U}.className("android.widget.ImageButton").classNameMatches("(?s).*Button.*")`, ['SEL-01', 'SEL-03', 'SRV-33'], CLASSES),
  close('C29', '//*[contains(@class,"Button") and @text="Add"]', `${U}.classNameMatches("(?s).*Button.*").text("Add")`, ['XP-02', 'SEL-03', 'SRV-33'], CLASSES),
  close('C30', '//*[contains(lower-case(@class),"imagebutton")]', `${U}.classNameMatches("(?s)(?i).*imagebutton.*")`, ['XP-05', 'SEL-03', 'SRV-33'], CLASSES),
  close('C31', '(//*[contains(@class,"Button")])[2]', `${U}.classNameMatches("(?s).*Button.*").instance(1)`, ['XP-08', 'SEL-10', 'SRV-31', 'SRV-33'], CLASSES),
  close('C32', '//*[contains(@class,"ListView")]//android.widget.TextView', `${U}.classNameMatches("(?s).*ListView.*").childSelector(${U}.className("android.widget.TextView"))`, ['SEL-14', 'SRV-33'], CLASSES),
  unsupported('C33', '//android.widget.Button[contains(@class,"Image")]', 'the conditions contradict each other, so the XPath matches nothing', ['XP-02', 'SRV-08']),

  // --- D: logic ---
  exact('D01', '//android.widget.Button[@text="OK" and @enabled="true"]', `${U}.className("android.widget.Button").text("OK").enabled(true)`, ['SEL-01', 'SEL-04']),
  exact('D02', '//*[@text="OK"][@clickable="true"]', `${U}.text("OK").clickable(true)`, ['SEL-01', 'SEL-04']),
  exact('D03', '//*[@text="Yes" or @text="OK"]', `${U}.textMatches("Yes|OK")`, ['SEL-03', 'SEL-05']),
  unsupported('D04', '//*[@text="OK" or @content-desc="OK"]', 'or across attributes has no UiSelector form', ['SEL-13', 'SRV-21']),
  exact('D05', '//*[contains(@text,"a") and contains(@text,"b")]', `${U}.textMatches("(?s)(?=.*a)(?=.*b).*")`, ['SEL-05', 'SEL-03']),
  exact('D06', '//*[@text="OK" and contains(@text,"O")]', `${U}.textMatches("(?s)(?=.*O)OK")`, ['SEL-05']),
  unsupported('D07', '//*[not(contains(@text,"Ad"))]', 'UiSelector has no negation for text', ['SEL-13']),
  unsupported('D08', '//*[@text!="OK"]', 'UiSelector has no negation for text', ['SEL-13']),
  exact('D09', '//*[@clickable="true" and (@text="A" or @text="B")]', `${U}.clickable(true).textMatches("A|B")`, ['SEL-03', 'SEL-04']),
  exact('D10', '//*[(@text="A" or @text="B") and @content-desc="c"]', `${U}.textMatches("A|B").description("c")`, ['SEL-03', 'SEL-01']),
  unsupported('D11', '//*[@text="A" and @text="B"]', 'the two conditions contradict each other, so the XPath matches nothing', ['SEL-05']),
  unsupported('D12', '//*[@checked="true" or @selected="true"]', 'or across attributes has no UiSelector form', ['SEL-13']),

  // --- E: positions ---
  exact('E01', '(//android.widget.Button)[2]', `${U}.className("android.widget.Button").instance(1)`, ['SEL-10', 'XP-08', 'SRV-31']),
  exact('E02', '(//*[@text="Add"])[1]', `${U}.text("Add").instance(0)`, ['SEL-10', 'SRV-31'], 'instance(0) keeps findElements at one element, as the XPath'),
  unsupported('E03', '(//*[@text="Add"])[last()]', 'last() has no UiSelector form', ['XP-08']),
  unsupported('E04', '//android.widget.Button[2]', 'a position among siblings has no UiSelector form', ['XP-08']),
  exact('E05', '(//android.widget.Button)[position()=2]', `${U}.className("android.widget.Button").instance(1)`, ['XP-08', 'SEL-10']),
  unsupported('E06', '(//android.widget.Button)[position()<3]', 'a position range has no UiSelector form', ['XP-08']),
  unsupported('E07', '//*[@text="Add"][1]', 'a position among siblings has no UiSelector form', ['XP-08']),
  // a position over a nested path (skipped-form coverage): UiSelector counts within each container (SEL-14), so
  // only [1] agrees; instance(0) on the outer selector keeps findElements at one element (SRV-35)
  dev(exact('E09', '(//android.widget.ListView//android.widget.TextView)[1]',
    `${U}.className("android.widget.ListView").instance(0).childSelector(${U}.className("android.widget.TextView").instance(0))`, ['SEL-14', 'SRV-35', 'XP-08']),
    'without the outer instance(0) (the probe), findElements returned 3 elements on tree'),
  dev(unsupported('E10', '(//android.widget.ListView//android.widget.TextView)[5]', 'a position over a nested path counts within each container in UiSelector, so only [1] converts', ['SEL-14']),
    'was an exact candidate: the probe A.instance(0).childSelector(B.instance(4)) found nothing on tree, where the fifth TextView lies in the second ListView'),
  unsupported('E11', '(//*[@resource-id="com.example.app:id/second"]/descendant::android.widget.TextView)[3]', 'a position over a nested path counts within each container in UiSelector, so only [1] converts', ['SEL-14']),
  exact('E12', '(//android.widget.ListView//android.widget.LinearLayout//android.widget.TextView)[1]',
    `${U}.className("android.widget.ListView").instance(0).childSelector(${U}.className("android.widget.LinearLayout").childSelector(${U}.className("android.widget.TextView").instance(0)))`, ['SEL-14', 'SRV-35']),
  exact('E13', '(//android.widget.ListView//android.widget.ListView)[1]',
    `${U}.className("android.widget.ListView").instance(0).childSelector(${U}.className("android.widget.ListView").instance(0))`, ['SEL-14'],
    'the container class inside itself'),
  exact('E14', '(//android.widget.ListView//android.widget.Button[@text="Add"])[1]',
    `${U}.className("android.widget.ListView").instance(0).childSelector(${U}.className("android.widget.Button").text("Add").instance(0))`, ['SEL-14', 'SRV-35']),
  unsupported('E15', '(//android.widget.ListView)[2]//android.widget.TextView', 'a path that continues after a filter expression', ['SEL-10', 'SEL-11']),
  exact('E08', '(//android.widget.Button[@enabled="true"])[3]', `${U}.className("android.widget.Button").enabled(true).instance(2)`, ['SEL-10', 'SRV-31']),

  // --- F: paths ---
  dev(close('F01', '//android.widget.ListView//android.widget.TextView[@text="Item"]',
    `${U}.className("android.widget.ListView").childSelector(${U}.className("android.widget.TextView").text("Item"))`, ['SEL-11'],
    'findElements returns at most one match per container'), 'findElements: XPath 5, UiSelector 3 (one per ListView); the first element is the same'),
  dev(close('F03', '//*[@resource-id="com.example.app:id/list"]//*[@text="Item"]',
    `${U}.resourceId("com.example.app:id/list").childSelector(${U}.text("Item"))`, ['SEL-11'],
    'findElements returns at most one match per container'), 'findElements: XPath 3, UiSelector 1; the first element is the same'),
  unsupported('F04', '//android.widget.LinearLayout[.//android.widget.Button]', 'UiSelector has no has-descendant filter', ['SEL-13']),
  unsupported('F05', '//*[@text="Name"]/following-sibling::*[1]', 'sibling axes are not converted', ['SEL-12']),
  unsupported('F06', '//*[@text="Name"]/..', 'the parent step is not converted', ['SEL-12']),
  unsupported('F07', '//*[@text="Name"]/parent::*', 'the parent axis is not converted', ['SEL-12']),
  unsupported('F08', '//*[@text="Item"]/ancestor::android.widget.LinearLayout', 'the ancestor axis is not converted', ['SEL-12']),
  exact('F09', './/android.widget.Button', `${U}.className("android.widget.Button")`, ['SRV-02'], 'a driver-level lookup starts at the document'),
  dev(close('F10', '//android.widget.ListView//android.widget.LinearLayout//android.widget.TextView',
    `${U}.className("android.widget.ListView").childSelector(${U}.className("android.widget.LinearLayout").childSelector(${U}.className("android.widget.TextView")))`, ['SEL-11'],
    'findElements returns at most one match per container'), 'findElements: XPath 7, UiSelector 3; the first element is the same'),
  exact('F11', '//descendant::android.widget.Button', `${U}.className("android.widget.Button")`, ['XP-01']),
  dev(close('F12', '//android.widget.ListView/descendant::android.widget.TextView',
    `${U}.className("android.widget.ListView").childSelector(${U}.className("android.widget.TextView"))`, ['SEL-11'],
    'findElements returns at most one match per container'), 'findElements: XPath 7, UiSelector 3; the first element is the same'),

  // --- G: literals ---
  exact('G01', `//*[@text='Say "hi"']`, r`${U}.textMatches("Say \x22hi\x22")`, ['SRV-23']),
  exact('G02', r`//*[@text="C:\Temp\"]`, r`${U}.textMatches("C:\x5cTemp\x5c")`, ['SRV-23']),
  exact('G03', `//*[@text="it's"]`, `${U}.text("it's")`, ['SEL-01']),
  exact('G04', '//*[@text="a]b"]', `${U}.text("a]b")`, ['SEL-01']),
  exact('G05', '//*[@text="a/b"]', `${U}.text("a/b")`, ['SEL-01']),
  exact('G06', '//*[@text="Price: $5"]', `${U}.text("Price: $5")`, ['SEL-01']),
  exact('G07', '//*[contains(@text,"$5.00 (incl.)")]', r`${U}.textMatches("(?s).*\$5\.00 \(incl\.\).*")`, ['SEL-03']),
  exact('G08', '//*[@text="Line 1\nLine 2"]', `${U}.text("Line 1\nLine 2")`, ['SEL-01'], 'the literal holds a real line break'),
  exact('G09', '//*[@text="Grüße"]', `${U}.text("Grüße")`, ['SEL-01']),
  exact('G10', '//*[@text="a;b"]', `${U}.text("a;b")`, ['SRV-20']),
  exact('G11', '//*[@text="f(x)"]', `${U}.text("f(x)")`, ['SRV-22']),
  unsupported('G12', '//*[@text="bell\u0007"]', 'characters that are not valid XML are replaced in the page source', ['SRV-14']),
  exact('G13', '//*[@text="a""b"]', r`${U}.textMatches("a\x22b")`, ['SRV-23', 'XP-01'], 'XPath 2.0 doubles a quote inside a literal'),
  exact('G14', '//*[@text="%s"]', `${U}.text("%s")`, ['SEL-01'], 'a String.format placeholder stays a placeholder'),
  exact('G15', '//*[@text="${name}"]', `${U}.text("\${name}")`, ['SEL-01'], 'a template placeholder stays a placeholder'),
  exact('G16', r`//*[contains(@text,"a\b")]`, r`${U}.textMatches("(?s).*a\x5cb.*")`, ['SRV-23', 'SEL-03']),

  // --- H: regexes and case ---
  exact('H01', r`//*[matches(@text,"^Total: \d+$")]`, r`${U}.textMatches("(?d)Total: \d+\n?")`, ['XP-03'],
    '^X$ under find() is a whole-string match of X, and $ also matches before a final \n (UNIX_LINES): X\n?'),
  exact('H14', '//*[matches(@text,"^Total.*$")]', r`${U}.textMatches("(?d)(?-s:Total.*)\n?")`, ['XP-03', 'SEL-03'], 'a . keeps the (?-s:…) group'),
  exact('H15', '//*[matches(@text,"^ok$","i")]', r`${U}.textMatches("(?d)(?i-s:ok)\n?")`, ['XP-03', 'XP-04']),
  exact('H02', '//*[matches(@text,"total","i")]', `${U}.textMatches("(?d)(?s:.*)(?i-s:total)(?s:.*)")`, ['XP-03', 'XP-04']),
  unsupported('H03', '//*[matches(@text,"a*")]', 'the pattern matches "", which XPath also matches on elements without the attribute', ['XP-03']),
  exact('H04', '//*[matches(@text,"[a-z-[aeiou]]+")]', `${U}.textMatches("(?d)(?s:.*)(?-s:[a-z&&[^aeiou]]+)(?s:.*)")`, ['XP-03'], 'PsychoPath rewrites -[ to &&[^'),
  dev(close('H05', '//*[lower-case(@text)="ok"]', `${U}.textMatches("(?i)ok")`, ['XP-05'],
    'Android regexes are ICU: (?i) folds Unicode letters like lower-case() does; one-to-many folds (İ, ß) are not checked'),
    'EQUAL on every screen, the Kelvin sign "OK" (lower-case → "ok") included'),
  dev(close('H06', '//*[contains(lower-case(@text),"total")]', `${U}.textMatches("(?s)(?i).*total.*")`, ['XP-05'],
    'Android regexes are ICU: (?i) folds Unicode letters like lower-case() does; one-to-many folds (İ, ß) are not checked'),
    'EQUAL on every screen'),
  exact('H07', '//*[translate(@text,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz")="ok"]', `${U}.textMatches("[oO][kK]")`, ['XP-05'],
    'each character of the value as a class of the characters translate() maps to it: the Kelvin sign is not one'),
  exact('H13', '//*[translate(@text,"AB-","ab")="ab"]', r`${U}.textMatches("[\-]*[aA][\-]*[bB][\-]*")`, ['XP-05'], 'a character of the first string with none in the second is deleted'),
  dev(unsupported('H08', '//*[upper-case(@text)="OK"]', 'upper-case() leaves the Kelvin sign as is (it is upper case already); (?i) folds it to k', ['XP-05']),
    'XPath 4, textMatches("(?i)OK") 5: it also finds "O" + Kelvin sign'),
  unsupported('H09', '//*[matches(@text,"x","q")]', 'q is not a valid flag, so the XPath fails', ['XP-03']),
  exact('H10', '//*[matches(@content-desc,"^Menu")]', `${U}.descriptionMatches("(?d)(?s:.*)(?-s:^Menu)(?s:.*)")`, ['XP-03']),
  // textMatches compiles with DOTALL (SEL-03); PsychoPath's . stops at a line break unless the s flag is given
  exact('H11', '//*[matches(@text,"Line 1.Line 2")]', `${U}.textMatches("(?d)(?s:.*)(?-s:Line 1.Line 2)(?s:.*)")`, ['XP-03', 'SEL-03'],
    'found by the R fuzz mutants (stage 4b): without (?-s:…) the UiSelector also finds "Line 1\\nLine 2"'),
  exact('H12', '//*[matches(@text,"Line 1.Line 2","s")]', `${U}.textMatches("(?d)(?s:.*)(?s:Line 1.Line 2)(?s:.*)")`, ['XP-03', 'XP-04', 'SEL-03']),

  // --- L: loose mode (wider forms, each with a warning) ---
  loose('L01', '//*[contains(@text,"Total")]', `${U}.textContains("Total")`, ['SEL-03'],
    'loose: textContains / textStartsWith / descriptionContains / descriptionStartsWith ignore case, so the UiSelector also finds other casings ("TOTAL" for "Total")'),
  loose('L02', '//*[starts-with(@text,"Total")]', `${U}.textStartsWith("Total")`, ['SEL-03'],
    'loose: textContains / textStartsWith / descriptionContains / descriptionStartsWith ignore case, so the UiSelector also finds other casings ("TOTAL" for "Total")'),
  loose('L03', '//*[contains(@content-desc,"menu")]', `${U}.descriptionContains("menu")`, ['SEL-03'],
    'loose: textContains / textStartsWith / descriptionContains / descriptionStartsWith ignore case, so the UiSelector also finds other casings ("TOTAL" for "Total")'),
  loose('L04', '//*[starts-with(@content-desc,"Menu")]', `${U}.descriptionStartsWith("Menu")`, ['SEL-03'],
    'loose: textContains / textStartsWith / descriptionContains / descriptionStartsWith ignore case, so the UiSelector also finds other casings ("TOTAL" for "Total")'),
  // before --loose this XPath was an unsupported case (F02); convert() now gives the loose form as close, so it needs no flag here
  close('L05', '//android.widget.ListView/android.widget.TextView', `${U}.className("android.widget.ListView").childSelector(${U}.className("android.widget.TextView"))`, ['SEL-13', 'SEL-14'],
    'loose: a direct child step became childSelector, which also finds deeper descendants; findElements returns at most one match per container'),
  loose('L06', '//*[translate(@text,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz")="ok"]', `${U}.textMatches("(?i)ok")`, ['XP-05'],
    'loose: (?i) folds every letter, so it also matches non-ASCII case variants and the Kelvin sign, which translate() leaves as they are'),

  // --- X: unions and sequences ---
  exact('X01', '//*[@text="A"] | //*[@text="B"]', `${U}.textMatches("A|B")`, ['XP-09', 'SEL-03']),
  dev(close('X02', '//android.widget.Button | //android.widget.ImageButton', r`${U}.classNameMatches("android\.widget\.Button|android\.widget\.ImageButton")`, ['XP-09', 'SEL-03', 'SRV-33'], CLASSES),
    'server 10.6.6 (Appium 3): findElements returned 1 to 3 of 7 elements (attrs) and 4 of 13 (tree); 11.5.0 returns all'),
  unsupported('X03', '//*[@text="A"] | //*[@content-desc="B"]', 'a union of different attributes has no UiSelector form', ['XP-09', 'SRV-21']),
  exact('X04', '//*[@text=("A","B")]', `${U}.textMatches("A|B")`, ['XP-06']),
  exact('X05', '//*[@resource-id="com.example.app:id/login"] | //*[@id="login"] | //*[@resource-id="login"]', r`${U}.resourceIdMatches("com\.example\.app:id/login|login")`, ['XP-09'],
    'a branch on a web or iOS attribute matches nothing and drops out'),
  exact('X06', '//*[@id="Total" or @text="Total"]', `${U}.text("Total")`, ['XP-09']),
  close('X07', '//android.widget.Button[@enabled="true"] | //android.widget.ImageButton[@enabled="true"]', r`${U}.classNameMatches("android\.widget\.Button|android\.widget\.ImageButton").enabled(true)`, ['XP-09', 'SEL-03', 'SRV-33'], CLASSES),
  close('X08', '//*[self::android.widget.TextView or self::android.view.View][@text="x"]', r`${U}.classNameMatches("android\.widget\.TextView|android\.view\.View").text("x")`, ['SRV-03', 'SRV-08', 'SRV-33'], CLASSES),
  close('X09', '(//*[@label="x"] | //*[@class="android.widget.ImageButton"] | //*[@class="android.widget.Button"])', r`${U}.classNameMatches("android\.widget\.ImageButton|android\.widget\.Button")`, ['XP-09', 'SEL-03', 'SRV-33'], CLASSES),

  // --- P: root and absolute paths ---
  unsupported('P01', '/hierarchy/android.widget.FrameLayout/android.widget.LinearLayout/android.widget.Button', 'absolute path from the page source root', ['SRV-02']),
  unsupported('P02', '//hierarchy', 'the page source root is not an element on screen', ['SRV-02']),
  unsupported('P03', '//android.widget.Toast[@text="Saved"]', 'toasts exist only in the page source', ['SRV-13']),
  dev(exact('P04', '//*', U, ['SRV-02']),
    'was a skip ("also matches the page source root"): findElements never returns <hierarchy>, and new UiSelector() returned the same elements in the same order on every screen'),
  exact('P05', '/hierarchy//android.widget.Button', `${U}.className("android.widget.Button")`, ['SRV-02']),

  // --- T: tree and traversal (need the device; the XPath is ordinary) ---
  exact('T01', '//android.widget.Button', `${U}.className("android.widget.Button")`, ['SEL-06', 'SRV-30', 'SRV-32', 'SRV-34'],
    'screen with buttons at several depths: same elements in the same order with findElements'),
  dev(exact('T02', '//*[@text="Deep marker"]', `${U}.text("Deep marker")`, ['SEL-08', 'SRV-12'],
    'marker deeper than 70 levels: XPath finds nothing, UiSelector finds it (favourable, documented)'),
    'deep: XPath 0, UiSelector 1; any XPath that matches nodes on both sides of level 70 loses the deep ones (DEPTH in the summary)'),
  dev(exact('T03', '//*[@text="Hidden"]', `${U}.text("Hidden")`, ['SEL-07', 'SRV-12'], 'an invisible element is found by neither'),
    'neither finds the INVISIBLE node'),

  // --- V: XPath 2.0 syntax and invalid input ---
  exact('V01', '//*[@text eq "OK"]', `${U}.text("OK")`, ['SRV-01', 'XP-01']),
  exact('V02', '//*[@text="OK" or @text="Yes"][@enabled="true"]', `${U}.textMatches("OK|Yes").enabled(true)`, ['SEL-03', 'SEL-04']),
  exact('V03', '//*[some $t in @text satisfies $t="OK"]', `${U}.text("OK")`, ['XP-11']),
  exact('V04', '//*[if (@checked="true") then true() else false()]', `${U}.checked(true)`, ['XP-11']),
  unsupported('V05', '//*[@text="OK"', 'not a valid XPath', ['SRV-01']),
  exact('V06', `//*[ @text = 'OK' ]`, `${U}.text("OK")`, ['SEL-01']),
  exact('V07', '//*[@text="1"]', `${U}.text("1")`, ['SEL-01']),
  exact('V09', '//*[if (@checked="true") then false() else true()]', `${U}.checked(false)`, ['XP-11']),
  exact('V10', '//*[some $d in @content-desc satisfies $d="OK"]', `${U}.description("OK")`, ['XP-11']),
  unsupported('V11', '//*[every $t in @text satisfies $t="OK"]', 'every … satisfies is true for elements without the attribute: not converted', ['XP-11']),
  dev(unsupported('V08', '//*[@text=1]', 'a numeric comparison casts every text to a number: it fails on a non-numeric text and also matches "1.0" and "01"', ['XP-06']),
    'XPath error "Can\'t cast to required type" on every screen (all have non-numeric texts)'),

  // --- O: output form ---
  exact('O01', '//android.widget.Button[@text="OK"][@checked="false"][@index="0"]',
    `${U}.className("android.widget.Button").text("OK").checked(false).index(0)`, ['SRV-22', 'SRV-24']),
];

// K: Jetpack Compose (series K). They run only on the Compose screen (audit/device/LocatorLab ComposeActivity, the
// `compose` screen of audit/device/screens.js), never on the S screens: those are View screens, so an S case gives
// 0 / 0 on a Compose screen, which proves nothing. Each case is chosen from one Compose behaviour, found in the page
// source of that screen. `empty: true` = both sides are expected to find nothing; the case then proves that
// the element is not in the page source, and another case of the series shows the element exists.
//   - testTag is a resource-id only below a `testTagsAsResourceId = true` node; otherwise it is not reported
//   - a clickable Row and a Button become an `android.view.View` node (clickable, text "") with the Text children
//     below it as `android.widget.TextView`; a Button also adds an empty `android.widget.Button` child next to them
//   - a Box with a contentDescription is an `android.view.View` with content-desc; a Text with one has both
//   - LazyColumn composes only the rows near the viewport; a scrollable Column lists only what is in view
const k = (c, empty) => ({ ...c, screen: 'compose', ...(empty ? { empty: true } : {}) });
const K_CASES = [
  k(exact('K01', '//*[@resource-id="tagged_text"]', `${U}.resourceId("tagged_text")`, ['SEL-01', 'SRV-07'],
    'testTag below testTagsAsResourceId = true is the resource-id, with no package prefix')),
  k(exact('K02', '//*[@resource-id="untagged_text"]', `${U}.resourceId("untagged_text")`, ['SEL-01', 'SRV-07'],
    'the same testTag without testTagsAsResourceId is not reported: both sides find nothing (K03 finds the element)'), true),
  k(exact('K03', '//*[@text="Untagged text"]', `${U}.text("Untagged text")`, ['SEL-01', 'SRV-05'],
    'the element of K02, found by its text')),
  k(close('K04', '//android.view.View[@resource-id="merged_row"]', `${U}.className("android.view.View").resourceId("merged_row")`, ['SRV-03', 'SRV-07'],
    'elements with no class name also appear as android.view.View in the page source')),
  k(close('K05', '//*[@resource-id="merged_row"]//*[@text="Second"]',
    `${U}.resourceId("merged_row").childSelector(${U}.text("Second"))`, ['SEL-11', 'SRV-31'],
    'findElements returns at most one match per container')),
  k(exact('K06', '//*[@content-desc="Compose icon"]', `${U}.description("Compose icon")`, ['SEL-01', 'SRV-08'],
    'a Box with semantics { contentDescription }: an android.view.View')),
  k(exact('K07', '//android.widget.TextView[@content-desc="Label description"]',
    `${U}.className("android.widget.TextView").description("Label description")`, ['SEL-01', 'SRV-08'],
    'a Text with a contentDescription keeps its text and its class')),
  k(exact('K08', '//android.widget.TextView[@text="Press"]', `${U}.className("android.widget.TextView").text("Press")`, ['SEL-01', 'SRV-03'],
    'the Text of a Button is a TextView node of its own; two buttons, two matches in screen order')),
  k(exact('K09', '//android.widget.Button', `${U}.className("android.widget.Button")`, ['SEL-01', 'SRV-03', 'SRV-32'],
    'the Button class is an empty child node next to the Text, not the clickable node')),
  k(exact('K10', '(//*[@resource-id="item"])[5]', `${U}.resourceId("item").instance(4)`, ['SEL-10', 'SRV-31', 'XP-08'],
    'fifth LazyColumn row, partly clipped by the list: counted by both sides')),
  k(close('K11', '//*[@resource-id="tagged_button"]//android.widget.TextView',
    `${U}.resourceId("tagged_button").childSelector(${U}.className("android.widget.TextView"))`, ['SEL-11', 'SRV-31'],
    'findElements returns at most one match per container')),
  k(close('K12', '//android.widget.Button//android.widget.TextView',
    `${U}.className("android.widget.Button").childSelector(${U}.className("android.widget.TextView"))`, ['SEL-11', 'SRV-31'],
    'findElements returns at most one match per container'), true),
  k(exact('K13', '//*[@resource-id="hidden_text"]', `${U}.resourceId("hidden_text")`, ['SEL-07', 'SRV-12', 'SRV-07'],
    'ten Texts in a Column that shows two: only the two in view are in the page source')),
  k(exact('K14', '//*[@text="Item 20"]', `${U}.text("Item 20")`, ['SEL-07', 'SRV-12', 'SEL-01'],
    'a LazyColumn row that is not composed yet: neither side finds it'), true),
  k(exact('K15', '//android.widget.TextView[@text="Second"][@index="1"]', `${U}.className("android.widget.TextView").text("Second").index(1)`, ['SEL-09', 'SRV-10'],
    'index is the position among the parent\'s children; the virtual nodes of Compose count like views')),
  k(exact('K16', '//*[@clickable="true"][@focusable="true"]', `${U}.clickable(true).focusable(true)`, ['SEL-04', 'SRV-09'],
    'clickable Row and Buttons are clickable and focusable; three nodes, all of class android.view.View')),
];

module.exports = { CASES, K_CASES };

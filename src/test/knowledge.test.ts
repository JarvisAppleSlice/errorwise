/**
 * Plain Node tests (no VS Code needed): run with `npm test`.
 * Checks that real error messages match the right built-in guide,
 * and that AI replies are parsed safely.
 */
import assert from 'node:assert/strict';
import { matchError, matchKnown } from '../knowledge';
import { isOutOfQuota, orderModels } from '../models';
import { PERSONALITIES, PLAIN, personalityFor } from '../personality';
import { buildPrompt, cleanWording, findBannedWords, parseExplanation } from '../prompt';
import { findEarlierError } from '../cascade';
import { referenceLines, renderHtml } from '../render';
import { ErrorContext } from '../types';
import { findLocation, lastMeaningfulLine } from '../traceback';

const cases: [message: string, expectedId: string, mustMention?: string][] = [
  // Python runtime
  ["NameError: name 'totl' is not defined", 'undefined-name', 'totl'],
  ['IndentationError: expected an indented block after \'if\' statement on line 3', 'expected-indent'],
  ['IndentationError: unexpected indent', 'unexpected-indent'],
  ['IndentationError: unindent does not match any outer indentation level', 'unindent-mismatch'],
  ["SyntaxError: expected ':'", 'missing-colon'],
  ["SyntaxError: '(' was never closed", 'unclosed-bracket'],
  ['SyntaxError: unterminated string literal (detected at line 1)', 'unterminated-string'],
  ['SyntaxError: invalid syntax', 'invalid-syntax'],
  ['TypeError: can only concatenate str (not "int") to str', 'str-int-concat'],
  ["TypeError: unsupported operand type(s) for +: 'int' and 'str'", 'str-int-concat'],
  ["TypeError: 'NoneType' object is not subscriptable", 'none-value'],
  ["AttributeError: 'NoneType' object has no attribute 'append'", 'none-value'],
  ["TypeError: 'int' object is not callable", 'not-callable', 'int'],
  ['TypeError: greet() takes 1 positional argument but 2 were given', 'wrong-arg-count'],
  ["TypeError: greet() missing 1 required positional argument: 'name'", 'wrong-arg-count'],
  ['IndexError: list index out of range', 'index-out-of-range'],
  ["KeyError: 'age'", 'key-error', 'age'],
  ["AttributeError: 'str' object has no attribute 'push'", 'no-attribute', 'push'],
  ["ModuleNotFoundError: No module named 'requests'", 'module-not-found', 'pip install requests'],
  ['ZeroDivisionError: division by zero', 'zero-division'],
  ["ValueError: invalid literal for int() with base 10: 'abc'", 'bad-number-text', 'abc'],
  ["ValueError: invalid literal for int() with base 10: ''", 'bad-number-text', '(empty)'],
  ['RecursionError: maximum recursion depth exceeded', 'recursion'],
  ["UnboundLocalError: cannot access local variable 'count' where it is not associated with a value", 'unbound-local', 'count'],
  ["TypeError: 'int' object is not iterable", 'not-iterable', 'int'],
  ["TypeError: 'int' object is not subscriptable", 'not-subscriptable', 'int'],
  ['TypeError: list indices must be integers or slices, not str', 'bad-index-type'],
  ["TypeError: 'str' object does not support item assignment", 'immutable-item', 'str'],
  ['ValueError: too many values to unpack (expected 2, got 3)', 'unpack-mismatch'],
  ['ValueError: not enough values to unpack (expected 3, got 2)', 'unpack-mismatch'],
  ["TypeError: '>=' not supported between instances of 'str' and 'int'", 'comparison-types', 'int(age)'],
  ["TypeError: unsupported operand type(s) for -: 'str' and 'int'", 'wrong-types-math', 'between str and int'],
  ["TypeError: unsupported operand type(s) for +: 'NoneType' and 'int'", 'none-value'],
  ["SyntaxError: invalid syntax. Maybe you meant '==' or ':=' instead of '='?", 'assign-in-condition'],
  ['SyntaxError: invalid syntax. Perhaps you forgot a comma?', 'missing-comma'],
  ["SyntaxError: closing parenthesis ')' does not match opening parenthesis '['", 'bracket-mismatch', 'opens a `[`'],
  ["SyntaxError: unmatched ')'", 'bracket-mismatch', 'no opening bracket'],
  ["SyntaxError: 'return' outside function", 'return-outside-function', 'def'],
  // Pylance (squiggles in the editor)
  ['"totl" is not defined', 'undefined-name', 'totl'],
  ['"items_sold" is unbound', 'unbound-local', 'items_sold'],
  ['Object of type "Literal[100]" is not callable\n  Attribute "__call__" is unknown', 'not-callable', '`int`'],
  ['"Literal[5]" is not iterable\n  "__iter__" method not defined', 'not-iterable', 'This int'],
  ['"__getitem__" method not defined on type "Literal[250]"', 'not-subscriptable', 'this int'],
  ['No overloads for "__getitem__" match the provided arguments\n  Argument types: (Literal[\'Ada\'])', 'bad-index-type'],
  ['"__setitem__" method not defined on type "Literal[\'Bread\']"', 'immutable-item', 'this str'],
  [
    'Expression with type "tuple[Literal[\'Ada\'], Literal[120], Literal[\'gold\']]" cannot be assigned to target tuple\n  Type "tuple[Literal[\'Ada\'], Literal[120], Literal[\'gold\']]" is incompatible with target tuple\n    Tuple size mismatch; expected 2 but received 3',
    'unpack-mismatch',
  ],
  ['Operator ">=" not supported for types "str" and "Literal[18]"', 'comparison-types', '`int`'],
  ['Operator "-" not supported for types "str" and "Literal[4]"', 'wrong-types-math', 'between str and int'],
  ['"return" can be used only within a function', 'return-outside-function', 'print('],
  ['Code is unreachable', 'unreachable-code'],
  ['Expected indented block', 'expected-indent'],
  ['Import "numpy" could not be resolved', 'module-not-found', 'numpy'],
  ['Cannot access attribute "push" for class "list[int]"', 'no-attribute', 'push'],
  ['"x" is possibly unbound', 'unbound-local', 'x'],
  ['String literal is unterminated', 'unterminated-string'],
  // JavaScript / TypeScript
  ["Cannot find name 'conut'.", 'undefined-name', 'conut'],
  ['ReferenceError: total is not defined', 'undefined-name', 'total'],
  ["TypeError: Cannot read properties of undefined (reading 'name')", 'undefined-property-js', '.name'],
  ['TypeError: user.getName is not a function', 'not-callable', 'user.getName'],
  ["Type 'string' is not assignable to type 'number'.", 'type-mismatch', 'number'],
  ["Property 'lenght' does not exist on type 'string[]'.", 'no-attribute', 'lenght'],
  ["';' expected.", 'missing-semicolon'],
  ["Cannot find module './utils' or its corresponding type declarations.", 'module-not-found', 'npm install'],
  ["'found' is possibly 'undefined'.", 'undefined-property-js'],
  ["')' expected.", 'unclosed-bracket', 'opening `(`'],
  ["',' expected.", 'missing-comma'],
  ["Cannot assign to 'taxRate' because it is a constant.", 'const-reassign', 'taxRate'],
  ['TypeError: Assignment to constant variable.', 'const-reassign'],
  ["Cannot redeclare block-scoped variable 'shipping'.", 'redeclared', 'shipping'],
  ["SyntaxError: Identifier 'shipping' has already been declared", 'redeclared', 'shipping'],
  ["Function lacks ending return statement and return type does not include 'undefined'.", 'missing-return'],
  ["Parameter 'price' implicitly has an 'any' type.", 'implicit-any', 'price: number'],
  ["Property 'quantity' is missing in type '{ id: number; item: string; }' but required in type 'Order'.", 'missing-property', 'quantity: ...'],
  ['Unreachable code detected.', 'unreachable-code'],
  ["Operator '>' cannot be applied to types 'number' and 'string'.", 'comparison-types', 'Number(text)'],
  ["A 'return' statement can only be used within a function body.", 'return-outside-function', 'console.log'],
  // C# squiggles (wording copied from the real compiler)
  ["A local variable or function named 'total' is already defined in this scope", 'redeclared', 'without the type'],
  ["The name 'totl' does not exist in the current context", 'undefined-name', 'totl'],
  ["Use of unassigned local variable 'count'", 'unassigned-local', 'int count = 0;'],
  ["The type or namespace name 'StringBuilder' could not be found (are you missing a using directive or an assembly reference?)", 'missing-using', 'using System.Text;'],
  ["An object reference is required for the non-static field, method, or property 'Program.ShowTotal()'", 'static-context', 'static int ShowTotal()'],
  ["Operator '>' cannot be applied to operands of type 'string' and 'int'", 'comparison-types', 'int.Parse(age)'],
  ["Operator '-' cannot be applied to operands of type 'string' and 'int'", 'wrong-types-math', 'Console.ReadLine()'],
  ["There is no argument given that corresponds to the required parameter 'quantity' of 'Program.LineTotal(double, int)'", 'wrong-arg-count'],
  ["'Program.Discount(int)': not all code paths return a value", 'missing-return'],
  ["Cannot implicitly convert type 'double' to 'int'. An explicit conversion exists (are you missing a cast?)", 'type-mismatch'],
  ["'string' does not contain a definition for 'Lenght' and no accessible extension method 'Lenght' accepting a first argument of type 'string' could be found (are you missing a using directive or an assembly reference?)", 'no-attribute', 'Lenght'],
  ['Converting null literal or possible null value to non-nullable type.', 'possibly-null', '??'],
  ["Possible null reference argument for parameter 's' in 'int int.Parse(string s)'.", 'possibly-null'],
  ['Dereference of a possibly null reference.', 'possibly-null'],
  ['; expected', 'missing-semicolon'],
  [') expected', 'unclosed-bracket', 'opening `(`'],
  // C# runtime
  ['System.NullReferenceException: Object reference not set to an instance of an object.', 'null-reference', '?.'],
  ["System.FormatException: The input string 'three' was not in a correct format.", 'bad-number-text', 'int.TryParse'],
  ['System.IndexOutOfRangeException: Index was outside the bounds of the array.', 'index-out-of-range', 'items.Length - 1'],
  ["System.ArgumentOutOfRangeException: Index was out of range. Must be non-negative and less than the size of the collection. (Parameter 'index')", 'index-out-of-range', 'foreach'],
  ["System.Collections.Generic.KeyNotFoundException: The given key 'milk' was not present in the dictionary.", 'key-error', 'TryGetValue'],
  ["System.InvalidCastException: Unable to cast object of type 'System.String' to type 'System.Int32'.", 'invalid-cast', 'int.Parse(text)'],
  ["System.IO.FileNotFoundException: Could not find file 'C:\\shop\\sales_last_year.csv'.", 'file-not-found', '`sales_last_year.csv`'],
  // Missing files in Python and Node
  ["FileNotFoundError: [Errno 2] No such file or directory: 'sales_last_year.csv'", 'file-not-found', '`sales_last_year.csv`'],
  ["Error: ENOENT: no such file or directory, open 'prices.json'", 'file-not-found', '`prices.json`'],
  // Python guides keep their Python advice
  ['IndexError: list index out of range', 'index-out-of-range', 'len(my_list) - 1'],
  ["KeyError: 'age'", 'key-error', 'my_dict.get'],
  ["Cannot implicitly convert type 'string' to 'int'", 'type-mismatch', 'int'],
];

let passed = 0;
for (const [message, id, mention] of cases) {
  const m = matchKnown(message);
  assert.ok(m, `No match for: ${message}`);
  assert.equal(m.id, id, `Wrong guide for: ${message}`);
  const all = JSON.stringify(m.explanation);
  if (id !== 'undefined-property-js') {
    assert.ok(!all.includes('undefined'), `A missing name leaked as "undefined" in: ${message}`);
  }
  if (mention) {
    assert.ok(all.includes(mention), `Expected "${mention}" in explanation for: ${message}`);
  }
  // Writing rules apply to built-in text too.
  assert.ok(!/\b(simply|obviously|trivial)\b/i.test(all), `Banned word in: ${id}`);
  passed++;
}

// A full traceback: the last line should decide.
const traceback = `Traceback (most recent call last):
  File "/home/sam/app.py", line 4, in <module>
    print("Total: " + total)
TypeError: can only concatenate str (not "int") to str`;
assert.equal(matchKnown(traceback.split('\n').pop())?.id, 'str-int-concat');
passed++;

// Something we don't know.
assert.equal(matchKnown('PermissionError: [Errno 13] Permission denied: data.csv'), undefined);
passed++;

// Error text copied from the terminal: find the error line, and the file and line it points at.
assert.equal(lastMeaningfulLine(traceback), 'TypeError: can only concatenate str (not "int") to str');
assert.deepEqual(findLocation(traceback), { file: '/home/sam/app.py', line: 4 });
passed++;

// Node prints its version last, and this folder name has a space in it.
const nodeError = `C:\\My Code\\web shop\\orders.js:25
  return order.customer.name;
                        ^

TypeError: Cannot read properties of undefined (reading 'name')
    at customerName (C:\\My Code\\web shop\\orders.js:25:25)
    at Object.<anonymous> (C:\\My Code\\web shop\\orders.js:62:37)
    at Module._compile (node:internal/modules/cjs/loader:1730:14)

Node.js v25.3.0`;
assert.equal(lastMeaningfulLine(nodeError), "TypeError: Cannot read properties of undefined (reading 'name')");
assert.deepEqual(findLocation(nodeError), { file: 'C:\\My Code\\web shop\\orders.js', line: 25 });
assert.equal(matchKnown(lastMeaningfulLine(nodeError))?.id, 'undefined-property-js');
passed++;

// Node's "module not found" puts other lines between the error and the "at" lines.
const nodeMissingModule = `Error: Cannot find module './discounts'
Require stack:
- /home/sam/shop/orders.js
    at Function._resolveFilename (node:internal/modules/cjs/loader:1401:15)
    at loadDiscounts (/home/sam/shop/orders.js:37:10)`;
assert.equal(lastMeaningfulLine(nodeMissingModule), "Error: Cannot find module './discounts'");
assert.deepEqual(findLocation(nodeMissingModule), { file: '/home/sam/shop/orders.js', line: 37 });
passed++;

// A stack with no brackets around the file, and a library frame before the learner's own code.
const libraryFirst = `ReferenceError: totl is not defined
    at helper (/home/sam/shop/node_modules/lib/index.js:3:1)
    at /home/sam/shop/app.js:12:5`;
assert.equal(lastMeaningfulLine(libraryFirst), 'ReferenceError: totl is not defined');
assert.deepEqual(findLocation(libraryFirst), { file: '/home/sam/shop/app.js', line: 12 });
passed++;

// A single line stays as it is, and text with no file in it has no location.
assert.equal(lastMeaningfulLine("NameError: name 'totl' is not defined"), "NameError: name 'totl' is not defined");
assert.equal(findLocation("NameError: name 'totl' is not defined"), undefined);
passed++;

// C# errors copied from the terminal (the real .NET 8 output).
const csError = `Unhandled exception. System.NullReferenceException: Object reference not set to an instance of an object.
   at Shop.NicknameLength(String name) in C:\\My Code\\csharp_shop\\Shop.cs:line 18
   at Program.<Main>$(String[] args) in C:\\My Code\\csharp_shop\\Program.cs:line 36`;
assert.equal(lastMeaningfulLine(csError), 'System.NullReferenceException: Object reference not set to an instance of an object.');
assert.deepEqual(findLocation(csError), { file: 'C:\\My Code\\csharp_shop\\Shop.cs', line: 18 });
const csFormat = `Unhandled exception. System.FormatException: The input string 'three' was not in a correct format.
   at System.Number.ThrowFormatException[TChar](ReadOnlySpan\`1 value)
   at System.Int32.Parse(String s)
   at Shop.ReadQuantity(String typed) in /Users/sam/shop/Shop.cs:line 23`;
assert.deepEqual(findLocation(csFormat), { file: '/Users/sam/shop/Shop.cs', line: 23 });
const csMissingFile = `Unhandled exception. System.IO.FileNotFoundException: Could not find file 'C:\\shop\\sales.csv'.
File name: 'C:\\shop\\sales.csv'
   at Microsoft.Win32.SafeHandles.SafeFileHandle.CreateFile(String fullPath)`;
assert.equal(matchKnown(lastMeaningfulLine(csMissingFile))?.id, 'file-not-found');
const csStackOverflow = `Stack overflow.
Repeat 24082 times:
--------------------------------
   at Shop.CountDown(Int32)
--------------------------------`;
assert.equal(lastMeaningfulLine(csStackOverflow), 'Stack overflow.');
assert.equal(matchKnown(lastMeaningfulLine(csStackOverflow))?.id, 'recursion');
passed++;

// Reading the code line: some squiggles describe a symptom, and the line shows the real mistake.
const withLine = (message: string, codeLine: string) => matchError({ message, codeLine })?.id;
assert.equal(withLine('Expected ":"', 'if price = 3:'), 'assign-in-condition');
assert.equal(withLine('Expected ":"', 'if stock < 5'), 'missing-colon');
assert.equal(withLine('Expected ":"', 'if total >= 3'), 'missing-colon');
assert.equal(withLine('"[" was not closed', 'prices = [0.5 2.25, 0.3]'), 'missing-comma');
assert.equal(withLine('"[" was not closed', 'names = [n for n in names if n'), 'unclosed-bracket');
assert.equal(withLine('"(" was not closed', 'print(prices[0)]'), 'bracket-mismatch');
assert.equal(withLine('"(" was not closed', 'print("Your total is", round(total, 2)'), 'unclosed-bracket');
assert.equal(withLine('"(" was not closed', 'print("[)", round(total, 2)'), 'unclosed-bracket');
assert.equal(withLine("Cannot implicitly convert type 'int' to 'bool'", '        if (count = 5)'), 'assign-in-condition');
assert.equal(withLine("Cannot implicitly convert type 'int' to 'bool'", 'if (items.Any(x => x > 3) + 1)'), 'type-mismatch');
assert.equal(withLine("Cannot implicitly convert type 'string' to 'int'", 'int quantity = "3";'), 'type-mismatch');
assert.equal(withLine(') expected', 'static double LineTotal(double price, int quantity'), 'unclosed-bracket');
assert.equal(withLine("NameError: name 'totl' is not defined", 'if totl = 3:'), 'undefined-name');
assert.ok(matchError({ message: '"(" was not closed', codeLine: 'print(prices[0)]' })!.explanation.whatHappened.includes('opens a `[`'));
passed++;

// The panel shows a "Reference line" button and a short note for each related line.
const missingQuantity = matchKnown("Property 'quantity' is missing in type '{ id: number; item: string; }' but required in type 'Order'.")!;
const panel = renderHtml(
  {
    ctx: {
      message: 'Property missing',
      fileName: 'checkout.ts',
      line: 27,
      uri: 'file:///shop/checkout.ts',
      related: [
        { uri: 'file:///shop/checkout.ts', line: 8, fileName: 'checkout.ts', note: "'quantity' is declared here." },
        { uri: 'file:///shop/types.ts', line: 3, fileName: 'types.ts', note: "'Order' is declared here." },
      ],
    },
    explanation: missingQuantity.explanation,
    loading: false,
    canRetry: false,
  },
  { nonce: 'n', cspSource: 'c' }
);
for (const piece of [
  'Go to line 27',
  'data-action="goToRelated" data-index="0">Reference line 8<',
  'Reference line 3 in types.ts',
  '<strong>Line 8:</strong> <code>quantity</code> is declared here.',
]) {
  assert.ok(panel.includes(piece), `Panel missing: ${piece}`);
}
const plainPanel = renderHtml(
  { ctx: { message: 'x', line: 3, uri: 'file:///a.py' }, explanation: missingQuantity.explanation, loading: false, canRetry: false },
  { nonce: 'n', cspSource: 'c' }
);
assert.ok(!plainPanel.includes('Reference line'), 'No reference buttons when there are no related lines');
passed++;

// Knock-on errors: the real C# compiler messages for `nnew Product { Id = 1, ... }` (0-based lines).
const spot = (line: number, character: number, message: string, isError = true) => ({
  line,
  character,
  endLine: line,
  endCharacter: character + 4,
  message,
  isError,
});
const nnew = spot(12, 12, "The name 'nnew' does not exist in the current context");
const cascade = [
  nnew,
  spot(12, 17, "Syntax error, ',' expected"),
  spot(12, 17, "'Product' is a type, which is not valid in the given context"),
  spot(12, 24, "Syntax error, ',' expected"),
  spot(14, 16, "The name 'Id' does not exist in the current context"),
  spot(15, 16, "The name 'Name' does not exist in the current context"),
  spot(16, 16, "The name 'Price' does not exist in the current context"),
  spot(17, 16, "The name 'Description' does not exist in the current context"),
  spot(17, 58, "Invalid expression term '}'"),
];
const others = (target: ReturnType<typeof spot>) => cascade.filter((d) => d !== target);
for (const target of cascade.slice(1)) {
  assert.equal(findEarlierError(target, others(target)), nnew, `Should point back to nnew from: ${target.message}`);
}
assert.equal(findEarlierError(nnew, others(nnew)), undefined, 'The first error has nothing earlier');
// An unrelated error further up, with a gap of more than two lines, is not blamed.
const farAway = spot(2, 0, "The name 'totl' does not exist in the current context");
assert.equal(findEarlierError(cascade[4], [farAway, ...others(cascade[4])]), nnew);
assert.equal(findEarlierError(spot(9, 0, 'x'), [farAway]), undefined);
// Warnings never start a chain.
assert.equal(findEarlierError(cascade[4], [spot(13, 0, 'Possible null reference', false)]), undefined);
// Side-by-side type errors are separate mistakes, not a chain: no syntax error links them.
// From examples/web_shop: `function lineTotal(price, quantity)`.
const price = spot(22, 19, "Parameter 'price' implicitly has an 'any' type.");
const quantity = spot(22, 26, "Parameter 'quantity' implicitly has an 'any' type.");
assert.equal(findEarlierError(quantity, [price]), undefined, 'Two missing types on one line are not a chain');
assert.equal(
  findEarlierError(spot(11, 4, 'Expected 2 arguments, but got 1.'), [spot(10, 4, "Cannot find name 'totl'.")]),
  undefined,
  '"Expected 2 arguments" is not a syntax error'
);
// TypeScript and Python syntax errors still link a chain.
assert.equal(findEarlierError(spot(5, 0, "Cannot find name 'b'."), [spot(4, 9, "',' expected.")])?.line, 4);
assert.equal(findEarlierError(spot(3, 0, 'Expected expression'), [spot(2, 7, '"(" was not closed')])?.line, 2);
passed++;

// The panel shows a "Check line 13 first" box and a Reference line button for the earlier error,
// and the AI is told about it.
const knockOn: ErrorContext = {
  message: "The name 'Description' does not exist in the current context",
  fileName: 'ProductsController.cs',
  line: 19,
  uri: 'file:///shop/ProductsController.cs',
  earlierError: {
    uri: 'file:///shop/ProductsController.cs',
    line: 14,
    fileName: 'ProductsController.cs',
    note: "The name 'nnew' does not exist in the current context",
    column: 12,
    endLine: 14,
    endColumn: 16,
    code: 'nnew Product',
  },
};
const knockOnPanel = renderHtml(
  { ctx: knockOn, explanation: matchKnown(knockOn.message)!.explanation, loading: false, canRetry: false },
  { nonce: 'n', cspSource: 'c' }
);
for (const piece of [
  'Check line 14 first',
  'On line 14, there&#39;s another error',
  'The name <code>nnew</code> does not exist',
  '<code>nnew Product</code>',
  'data-action="goToRelated" data-index="0">Reference line 14<',
  'earlier error, fix this first',
]) {
  assert.ok(knockOnPanel.includes(piece.replace('&#39;', "'")), `Knock-on panel missing: ${piece}`);
}
assert.equal(referenceLines(knockOn)[0], knockOn.earlierError, 'The earlier error is the first Reference line button');
const knockOnPrompt = buildPrompt(knockOn, { experienceLevel: 'brand new', metaphorTheme: 'anything relatable' });
for (const piece of ['earlier error', 'line 14', 'nnew Product', "The name 'nnew' does not exist", 'Do not tell them to change code', 'form whose title is smudged']) {
  assert.ok(knockOnPrompt.includes(piece), `Prompt missing: ${piece}`);
}
assert.ok(!buildPrompt({ message: 'x' }, { experienceLevel: 'brand new', metaphorTheme: 'x' }).includes('earlier error'));
passed++;

// Which AI model to try first. Copilot's own list starts with models the free plan doesn't include.
const copilotList = [
  { id: 'claude-fable-5.1', family: 'claude-fable-5.1' },
  { id: 'gpt-5', family: 'gpt-5' },
  { id: 'claude-haiku-4.5', family: 'claude-haiku-4.5' },
  { id: 'gpt-5-mini', family: 'gpt-5-mini' },
  { id: 'gpt-4.1', family: 'gpt-4.1' },
];
assert.deepEqual(
  orderModels(copilotList).map((m) => m.id),
  ['gpt-4.1', 'gpt-5-mini', 'claude-haiku-4.5', 'claude-fable-5.1', 'gpt-5']
);
assert.equal(orderModels(copilotList, 'gpt-5')[0].id, 'gpt-5', 'The model that worked last time goes first');
assert.equal(orderModels([]).length, 0);
assert.ok(isOutOfQuota('You have exceeded your free request allowance'));
assert.ok(isOutOfQuota('Request Failed: 429 rate limit'));
assert.ok(!isOutOfQuota('Request Failed: 400 {"error":{"message":"The requested model is not supported."}}'));
passed++;

// AI replies: fenced JSON with chatter around it.
const reply = 'Sure!\n```json\n{"title":"Missing colon","whatHappened":"Line 3 has no colon.","metaphor":"Like a recipe card.","steps":["Find line 3.","Add a colon."],"fix":{"explanation":"Adds the colon.","code":"if x > 3:"},"remember":"Colons start blocks."}\n```';
const parsed = parseExplanation(reply);
assert.equal(parsed.title, 'Missing colon');
assert.equal(parsed.steps.length, 2);
assert.equal(parsed.fix?.code, 'if x > 3:');
assert.equal(parsed.source, 'ai');
passed++;

assert.throws(() => parseExplanation('I am not sure.'));
assert.throws(() => parseExplanation('{"title":"x"}'));
passed++;

// Banned words in AI replies: deleted where the sentence still works, never inside code.
const wording: [string, string][] = [
  // From a real Copilot reply.
  ['The code on line 10 tries to loop over `boxes`, but `boxes` is just the number 5.', 'The code on line 10 tries to loop over `boxes`, but `boxes` is the number 5.'],
  ['Just add a colon at the end of line 3.', 'Add a colon at the end of line 3.'],
  ['Simply change `5` to `range(5)`.', 'Change `5` to `range(5)`.'],
  ['Obviously, the loop needs a list.', 'The loop needs a list.'],
  ['This is, of course, a typo.', 'This is a typo.'],
  ['It still works, of course.', 'It still works.'],
  ['Lists can hold not just numbers but text too.', 'Lists can hold not only numbers but text too.'],
  // From a real Copilot reply: no "but", so "not only" would change the meaning.
  ['A loop needs a list or something similar, not just a number.', 'A loop needs a list or something similar, not a number.'],
  ['Look at line 4. Just like before, the name is misspelled.', 'Look at line 4. Like before, the name is misspelled.'],
  ['Use `just_one` and `simply()` here.', 'Use `just_one` and `simply()` here.'],
  ['Check the adjustment on line 2.', 'Check the adjustment on line 2.'],
];
for (const [before, after] of wording) {
  assert.equal(cleanWording(before), after, `cleanWording: ${before}`);
}
const banned = parseExplanation(
  '{"title":"Just a typo","whatHappened":"It is an easy fix.","metaphor":"Like a label.","steps":["Simply rename it."],"fix":{"explanation":"Just renames it.","code":"just = 1"},"remember":"Names must match."}'
);
assert.equal(banned.title, 'A typo');
assert.equal(banned.steps[0], 'Rename it.');
assert.equal(banned.fix?.explanation, 'Renames it.');
assert.equal(banned.fix?.code, 'just = 1', 'Code in the fix is never changed');
assert.deepEqual(findBannedWords(banned), ['easy'], '"easy" cannot be deleted safely, so it is reported');
assert.deepEqual(findBannedWords(parsed), []);
passed++;

// Prompt includes the learner's code, hint, and avoided metaphor.
const prompt = buildPrompt(
  { message: 'NameError', codeSnippet: '>> 3 | print(totl)', line: 3, languageId: 'python' },
  { experienceLevel: 'brand new', metaphorTheme: 'video games', teacherHint: 'labeled boxes', avoidMetaphor: 'jars on a shelf' }
);
for (const piece of ['print(totl)', 'video games', 'labeled boxes', 'jars on a shelf', 'started learning to code last week', 'Never write the corrected word']) {
  assert.ok(prompt.includes(piece), `Prompt missing: ${piece}`);
}
passed++;

// Personalities: every voice in the setting has a personality, and the prompt and badge use it.
const settingValues: string[] = require('../../package.json').contributes.configuration.properties['errorwise.personality'].enum;
assert.deepEqual(
  settingValues.filter((v) => v !== PLAIN).sort(),
  Object.keys(PERSONALITIES).sort(),
  'The personality setting and personality.ts list the same voices'
);
assert.equal(personalityFor(PLAIN), undefined);
assert.equal(personalityFor('no such voice'), undefined);
for (const [name, p] of Object.entries(PERSONALITIES)) {
  const all = `${p.voice} ${p.sample} ${p.metaphorSample}`;
  assert.ok(!/\b(simply|just|obviously|easy|trivial)\b/i.test(all), `Banned word in personality: ${name}`);
  assert.ok(!/\*/.test(all), `No asterisk stage directions in personality: ${name}`);
  // Each example metaphor is for the same error, and ends by linking back to the code.
  assert.ok(/`boxes`\.?!?$/.test(p.metaphorSample), `Example metaphor should end on \`boxes\`: ${name}`);
}
const surferPrompt = buildPrompt(
  { message: 'x' },
  { experienceLevel: 'brand new', metaphorTheme: 'sports', personality: 'surfer dude', teacherHint: 'labeled boxes' }
);
for (const piece of [
  'you speak as a laid-back surfer',
  'from the first word to the last',
  'THE VOICE (Surfer dude)',
  'Whoa, dude',
  'every step, the fix explanation and the remember line',
  'never what it teaches',
  'never about the learner',
  'No stage directions',
  'the beach, surfing',
  'lonely ripple',
  "Retell it in the character's world",
  'written in character as surfer dude',
]) {
  assert.ok(surferPrompt.includes(piece), `Surfer prompt missing: ${piece}`);
}
assert.ok(!surferPrompt.includes('sports, teams, and games'), 'With a personality, metaphors come from its world, not the metaphor theme');
assert.ok(!surferPrompt.includes('Warm, calm'), '"Calm" would fight voices like the dog and the coach');
for (const personality of [undefined, PLAIN]) {
  const plainPrompt = buildPrompt({ message: 'x' }, { experienceLevel: 'brand new', metaphorTheme: 'sports', personality });
  for (const piece of ['THE VOICE', 'in character', 'speak as']) {
    assert.ok(!plainPrompt.includes(piece), `The plain voice adds nothing to the prompt: ${piece}`);
  }
  assert.ok(plainPrompt.includes('sports, teams, and games'), 'The plain voice still uses the metaphor theme');
}
assert.equal(cleanWording('*yawns* Line 10 has **one** number, not `a*b`.'), 'yawns Line 10 has one number, not `a*b`.', 'Stars are dropped, code is kept');
assert.equal(cleanWording('Here 2 * 3 * 4 is 24.'), 'Here 2 * 3 * 4 is 24.', 'Math stars with spaces around them stay');
for (const name of ['valley girl', 'pirate', 'bard']) {
  const prompt = buildPrompt({ message: 'x' }, { experienceLevel: 'brand new', metaphorTheme: 'sports', personality: name });
  assert.ok(!/\bdude\b/.test(prompt), `Surfer slang leaks into the ${name} prompt`);
}
const voicePanel = (source: 'ai' | 'built-in') =>
  renderHtml(
    { ctx: { message: 'x' }, explanation: { ...missingQuantity.explanation, source }, loading: false, canRetry: true, voice: '🏄 Surfer dude' },
    { nonce: 'n', cspSource: 'c' }
  );
assert.ok(voicePanel('ai').includes('🏄 Surfer dude'), 'AI explanations show the voice on the badge');
assert.ok(!voicePanel('built-in').includes('Surfer dude'), 'Built-in guides are plain, so no voice badge');
passed++;

console.log(`✔ ${passed} checks passed (${cases.length} error messages matched)`);

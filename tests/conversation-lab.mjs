import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../MD_Conversation_Lab.html', import.meta.url), 'utf8');
const ids = new Map();
const cases = [];
let focused;
function node(tag = '', props = {}) {
  return {
    listeners: {}, children: [], textContent: '', value: '', checked: false, ...props,
    setAttribute(key, value) { this[key] = value; },
    addEventListener(event, handler) { this.listeners[event] = handler; },
    fire(event) { this.listeners[event](); },
    focus() { focused = this; },
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); },
    replaceChildren() { this.children.length = 0; },
    querySelectorAll(selector) {
      assert.equal(selector, 'input:checked');
      return this.children.flatMap((label) => label.children).filter((child) => child.tag === 'input' && child.checked);
    },
    tag
  };
}
for (const match of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) {
  const [markup, tag, id] = match;
  ids.set(id, node(tag, { hidden: /\bhidden\b/.test(markup) }));
}
for (const match of html.matchAll(/data-case="([^"]+)"/g)) cases.push(node('button', { dataset: { case: match[1] } }));
const get = (id) => ids.get(id);
const doc = {
  getElementById: get,
  querySelectorAll: (selector) => { assert.equal(selector, '[data-case]'); return cases; },
  createElement: (tag) => node(tag),
  createTextNode: (text) => ({ text })
};
const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet/);
assert.doesNotMatch(script, /\b(fetch|XMLHttpRequest|localStorage|sessionStorage|sendBeacon)\b/);
runInNewContext(script, { document: doc });
assert.equal(get('stage').textContent, 'Reply 1 of 2');
assert.equal(get('review').hidden, true);
get('next').fire('click');
assert.equal(get('status').textContent, 'Write a short reply first.');
assert.equal(focused, get('reply'));
for (const [i, initial] of ['My term policy', 'If this fictional IUL', 'In this fictional illustration'].entries()) {
  cases[i].fire('click');
  assert.equal(cases[i]['aria-pressed'], 'true');
  assert(get('prompt').textContent.startsWith(initial));
  assert.match(get('source-link').href, /^https:\/\/(?:[^/]+\.)?(?:transamerica\.com|naic\.org)\//);
  get('reply').value = '<b>First fictional reply</b>';
  get('reply').fire('input');
  cases[(i + 1) % 3].fire('click');
  cases[i].fire('click');
  assert.equal(get('reply').value, '<b>First fictional reply</b>');
  get('next').fire('click');
  assert.equal(get('stage').textContent, 'Reply 2 of 2');
  get('reply').value = 'Second fictional reply';
  get('next').fire('click');
  assert.equal(get('review').hidden, false);
  assert.equal(get('reply-box').hidden, true);
  assert.equal(get('first-answer').textContent, '<b>First fictional reply</b>');
  assert.equal(get('second-answer').textContent, 'Second fictional reply');
  assert.equal(get('checks').children.length, 3);
  assert.equal(get('result').textContent, '0 of 3 points marked by you.');
  const checkbox = get('checks').children[0].children[0];
  checkbox.checked = true;
  checkbox.fire('change');
  assert.equal(get('result').textContent, '1 of 3 points marked by you.');
  get('retry').fire('click');
  assert.equal(get('review').hidden, true);
  assert.equal(get('stage').textContent, 'Reply 1 of 2');
  assert.equal(get('reply').value, '');
}
console.log('Conversation Lab: 3/3 cases passed; blank reply, tab-local draft, follow-up, rubric, source and restart checks.');

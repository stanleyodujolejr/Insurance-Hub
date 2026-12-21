import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const html=readFileSync(new URL('../Coach_Huddle.html',import.meta.url),'utf8');
const bank=JSON.parse(html.match(/<script id="coach-drills" type="application\/json">([\s\S]+?)<\/script>/)[1]);
const script=html.match(/<script id="coach-core">([\s\S]+?)<\/script>/)[1];
const box=vm.createContext({});
vm.runInContext(script,box);
const {parseReport,groupFocus}=box.COACH_HUDDLE_TEST;
const headers={MD:'Maryland Life & Health (MD Exam Prep)',VA:'Virginia Life & Health (VA Exam Prep)',GA:'Georgia Life, Accident & Sickness practice (GA Exam Prep)'};
function report(state,...rows){
  return ['EXAM PREP - PROGRESS REPORT',headers[state],'Generated 12/01/2026','','BY OFFICIAL EXAM DOMAIN (KNOWN ANSWERS)',...rows,'','FOCUS NEXT','  not kept'].join('\r\n');
}
const row=(domain,c,n)=>'  [XX]  '+Math.round(100*c/n)+'%  '+domain+'  ('+c+'/'+n+')';
test('accepts only the known-answer domain section and exact cohort',()=>{
  assert.equal(Object.keys(bank).length,9);
  for(const key of Object.keys(bank)){
    const [state,track]=key.split('-');
    const domain=Object.keys(bank[key])[0];
    const parsed=parseReport(report(state,row(domain,6,10)),track,bank);
    assert.equal(parsed.key,key);
    assert.equal(parsed.domains.size,1);
    assert.equal(parsed.domains.get(domain).correct,6);
    assert.ok(bank[key][domain].options[bank[key][domain].correct]);
  }
});
test('rejects invalid rows, duplicate domains, unknown tracks and empty reports',()=>{
  const [a]=Object.keys(bank['MD-combo']);
  for(const invalid of [
    'not an exam progress report', report('MD','  Nothing practiced yet'),
    report('MD',row(a,6,5)), report('MD',row(a,4,10),row(a,4,10)),
    report('MD',row('Another domain',4,10)),
    report('MD','  [XX] 90%  '+a+' (1/10)'),
  ]) assert.throws(()=>parseReport(invalid,'combo',bank));
  assert.throws(()=>parseReport(report('MD',row(a,4,10)),'other',bank));
});
test('focus weights learners equally, requires two and excludes tiny samples',()=>{
  const [a,b]=Object.keys(bank['MD-combo']);
  const one=parseReport(report('MD',row(a,25,100),row(b,1,2)),'combo',bank);
  const two=parseReport(report('MD',row(a,3,5),row(b,4,5)),'combo',bank);
  assert.equal(groupFocus([one]),null);
  const focus=groupFocus([one,two]);
  assert.equal(focus.domain,a);
  assert.equal(focus.people,2);
  assert.equal(focus.total,105);
  assert.equal(focus.rate,.425);
});
test('offline markup has no network services or persistent browser storage',()=>{
  assert.doesNotMatch(html,/<script[^>]*\bsrc=|<link[^>]*\bhref=|fetch\(|localStorage|sessionStorage|sendBeacon/);
});


import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {bootPage} from './page-boot.mjs';

const html=fs.readFileSync(new URL('../MD_Exam_Prep.html',import.meta.url),'utf8');
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
for(const href of ['MD_Exam_Prep.html','MD_Conversation_Lab.html','Coach_Huddle.html']){
  assert.ok(index.includes('href="'+href+'"'));
  assert.ok(fs.existsSync(new URL('../'+href,import.meta.url)));
}
const page=bootPage(html,'MD pilot');
const run=s=>vm.runInContext(s,page);

page.todayPaint();
assert.match(page.document.getElementById('today-card').innerHTML,/Start guided session.*I have 5 minutes.*Ready to Book/s);
assert.equal(page.bookingStatus().status,'Not enough evidence');
assert.equal(page.bookingStatus().action,'drill');
page.todayStart(true);
assert.equal(run('practiceSet.qs.length'),5);
run('state.total+=50');
page.todayCheck();
assert.equal(page.todayGet().answered,0,'Unrelated answers cannot complete the sprint');
run('todayCountAnswer("wrong-set-0")');
assert.equal(page.todayGet().answered,0);
for(let i=0;i<5;i++){
  run('practiceSet.i='+i+'; todayCountAnswer(practiceSet.uid+"-"+practiceSet.i); todayCountAnswer(practiceSet.uid+"-"+practiceSet.i);');
}
assert.equal(page.todayGet().answered,5);
assert.equal(page.todayGet().done,true);
assert.equal(page.todaySessions7(),1);
page.todayStart(false);
assert.ok(run('practiceSet.qs.length')>5);
assert.equal(run('new Set(practiceSet.qs.map(qid)).size'),run('practiceSet.qs.length'));
page.localStorage.setItem(page.trackKey(),'life');
page.trackApply();
page.todayStart(true);
assert.equal(run('practiceSet.qs.every(q=>inTrack(q.topic))'),true);
page.localStorage.removeItem(page.trackKey());
page.trackApply();

page.startFinalExam(140);
const full=run('finalState.shape.scored');
run('finalState.questions.forEach((q,i)=>{finalState.answers[i]=q.correct;});');
page.submitFinalExam(true);
assert.equal(run('state.examHistory.at(-1).track'),'lh');
assert.equal(run('state.examHistory.at(-1).full'),true);
assert.equal(run('state.examHistory.at(-1).fresh'),full);
assert.equal(run('state.examHistory.at(-1).freshCorrect'),full);
assert.ok(run('state.examHistory.at(-1).ids.length>state.examHistory.at(-1).total'));
const now=Date.now();
page.pilotNow=now;
run([
 'var all=activeDomains();',
 'var domains=Object.fromEntries(all.map(d=>[d.key,{n:10,c:9}]));',
 'var ids=BANK.map(qid);',
 'var baseMock={full:true,track:"lh",total:examShape(140).scored,correct:Math.ceil(examShape(140).scored*.85),fresh:Math.ceil(examShape(140).scored*.2),freshCorrect:Math.ceil(examShape(140).scored*.2),ids:ids,domains:domains};',
 'var day=86400000;',
 'state.examHistory=[{...baseMock,ts:pilotNow-2*day},{...baseMock,ts:pilotNow-day}];',
].join('\n'));
assert.equal(page.bookingStatus(now).status,'Consistent on timed mocks');
assert.match(page.bookingHtml(),/not a pass prediction/i);
run('state.examHistory.at(-1).fresh=0;state.examHistory.at(-1).freshCorrect=0;');
assert.match(page.bookingStatus(now).reason,/first-seen/);
run('state.examHistory.at(-1).fresh=baseMock.fresh;state.examHistory.at(-1).freshCorrect=baseMock.fresh;');
run('state.examHistory.at(-1).correct=2;');
assert.equal(page.bookingStatus(now).status,'Getting close');
run('state.examHistory.at(-1).correct=baseMock.correct;domains[all[0].key]={n:10,c:3};');
assert.equal(page.bookingStatus(now).action,'drill');
run('domains[all[0].key]={n:10,c:9};state.examHistory.at(-1).ts=pilotNow+day;');
assert.equal(page.bookingStatus(now).mocks.length,1);
run('state.examHistory.at(-1).ts=pilotNow-25*day;');
assert.equal(page.bookingStatus(now).mocks.length,1);
run('state.examHistory.at(-1).ts=state.examHistory[0].ts;');
assert.equal(page.bookingStatus(now).mocks.length,1);
run('state.examHistory.at(-1).ts=pilotNow-day;state.examHistory.at(-1).track="health";');
assert.equal(page.bookingStatus(now).mocks.length,1);
run('state.examHistory.at(-1).track="lh";state.examHistory.at(-1).full=false;');
assert.equal(page.bookingStatus(now).mocks.length,1);
console.log('md-pilot: navigation, guided sprint, mock evidence, domain gaps and track isolation passed');

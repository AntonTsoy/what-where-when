import test from 'node:test';
import assert from 'node:assert/strict';
import {blankDeck,newGame,selectQuestion,award,undoAward,unplayed,remaining,validateDeck,ready,pairs,pauseDiscussion,judgeBlitz} from '../dist/state.mjs';
const timeUp=game=>({...game,timer:{seconds:0,deadline:null}});
const fixture=()=>{const d=blankDeck();d.questions.forEach((q,i)=>pairs(q).forEach(pair=>{pair.question.text=`Вопрос ${i+1}`;pair.answer.text=`СЕКРЕТ ${i+1}`;}));return d;};
test('13 cards, incomplete deck cannot launch; media-only sides are ready',()=>{const d=blankDeck();assert.equal(d.questions.length,13);assert.throws(()=>newGame(d));d.questions[0].question.media.push({id:'img'});d.questions[0].answer.media.push({id:'video'});assert.equal(ready(d.questions[0]),true);});
test('game uses a frozen copy of the prepared deck',()=>{const d=fixture(),g=newGame(d);d.questions[0].answer.text='Changed';assert.equal(g.deck.questions[0].answer.text,'СЕКРЕТ 1');});
test('answer disclosure required to award; played sectors cannot repeat; undo restores',()=>{let g=newGame(fixture());g=selectQuestion(g,13);assert.throws(()=>award(g,0,false));assert.throws(()=>selectQuestion(g,2));g=award(g,0,true);assert.deepEqual(g.scores,[1,0]);assert.equal(unplayed(g).length,12);assert.throws(()=>selectQuestion(g,13));assert.throws(()=>award(g,0,true));g=undoAward(g);assert.equal(g.current,13);assert.deepEqual(g.scores,[0,0]);assert.equal(unplayed(g).length,13);assert.throws(()=>award(g,0,false));});
test('all 13 questions are playable once with exact scores',()=>{let g=newGame(fixture());for(let i=1;i<=11;i++)g=award(selectQuestion(g,i),i%2,true);for(let i=12;i<=13;i++){g={...selectQuestion(g,i),phase:'question'};g=judgeBlitz(timeUp(g),false,true);g={...g,current:null};}assert.equal(unplayed(g).length,0);assert.equal(g.history.length,13);assert.equal(g.scores.reduce((a,b)=>a+b),13);});
test('deadline handles delayed ticks and expires without changing game or answer',()=>{const g=selectQuestion(newGame(fixture()),1);g.timer={seconds:60,deadline:61000};assert.equal(remaining(g.timer,1000),60);assert.equal(remaining(g.timer,60900),1);assert.equal(remaining(g.timer,99999),0);assert.equal(g.current,1);assert.equal(g.history.length,0);assert.equal('revealed' in g,false);});
test('backup validation rejects wrong card count, missing media, and invalid clips',()=>{const d=fixture();assert.equal(validateDeck(d,new Set()).questions.length,13);assert.throws(()=>validateDeck({...d,questions:d.questions.slice(1)},new Set()));d.questions[0].answer.media.push({id:'a',name:'answer.mp4',type:'video',start:20,end:10});assert.throws(()=>validateDeck(d,new Set()));assert.throws(()=>validateDeck(d,new Set(['a'])));d.questions[0].answer.media[0].end=25;assert.equal(validateDeck(d,new Set(['a'])).questions[0].answer.media[0].end,25);});

test('special sectors require three complete pairs and retain media in backups', () => {
  const deck = fixture(), blitz = deck.questions[11];
  assert.equal(blitz.type, 'blitz');
  assert.equal(deck.questions[12].type, 'superblitz');
  const answer = blitz.extra[1].answer;
  answer.text = '';
  assert.equal(ready(blitz), false);
  answer.media.push({id: 'third-answer', type: 'audio', name: 'answer.mp3', start: 0, end: null});
  assert.equal(ready(blitz), true);
  assert.throws(() => validateDeck(deck, new Set()));
  const restored = validateDeck(deck, new Set(['third-answer']));
  assert.deepEqual(restored.questions[11], blitz);
  assert.throws(() => validateDeck({...deck, questions: deck.questions.map(q => q === blitz ? {...q, extra: []} : q)}, new Set()));
  for (const q of deck.questions) {
    delete q.type;
    delete q.extra;
  }
  const old = validateDeck(deck, new Set());
  assert.ok(old.questions.every(q => q.type === 'regular'));
  assert.doesNotThrow(() => newGame(old));
});

test('three correct answers award one point and undo reopens the special sector', () => {
  let game = {...selectQuestion(newGame(fixture()), 12), phase: 'question'};
  assert.equal(remaining(game.timer), 20);
  game = judgeBlitz(timeUp(game), true, true);
  assert.equal(game.blitz.correct, 1);
  assert.equal(game.history.length, 0);
  assert.deepEqual(game.timer, {seconds: 20, deadline: null});
  game = judgeBlitz(timeUp(judgeBlitz(timeUp(game), true, true)), true, true);
  assert.deepEqual(game.scores, [1, 0]);
  assert.equal(game.phase, 'blitz-result');
  assert.throws(() => judgeBlitz(game, true));
  const restored = undoAward({...game, current: null, phase: null});
  assert.deepEqual(restored.scores, [0, 0]);
  assert.equal(restored.current, 12);
  assert.equal(restored.phase, 'intro');
  assert.equal(restored.blitz.correct, 0);
});

test('an expired blitz or superblitz timer waits for reveal and the host’s ruling', () => {
  for (const number of [12, 13]) {
    const initial = {...selectQuestion(newGame(fixture()), number), phase: 'question'};
    const game = judgeBlitz(timeUp(initial), true, true);
    const running = {...game, timer: {seconds: 20, deadline: 21000}};
    const paused = pauseDiscussion(running.timer, 10500);
    assert.deepEqual(paused, {seconds: 11, deadline: null, ms: 10500});
    assert.throws(() => judgeBlitz(running, false, true));
    const expired = {...running, timer: pauseDiscussion(running.timer, 31000)};
    assert.deepEqual(expired.scores, [0, 0]);
    assert.deepEqual(expired.history, []);
    assert.equal(expired.blitz.correct, 1);
    assert.equal(expired.phase, 'question');
    assert.throws(() => judgeBlitz(expired, false, false));
    assert.equal(judgeBlitz(expired, true, true).blitz.correct, 2);
    const result = judgeBlitz(expired, false, true);
    assert.equal(result.blitz.reason, 'incorrect');
    assert.deepEqual(result.history, [{number, team: 1}]);
    assert.deepEqual(result.scores, [0, 1]);
  }
});


test('an early ruling is accepted only after the timer pauses and the host reveals the answer', () => {
  for (const number of [12, 13]) {
    const initial = {...selectQuestion(newGame(fixture()), number), phase: 'question'};
    const running = {...initial, timer: {seconds: 20, deadline: 21000}};
    const paused = {...running, timer: pauseDiscussion(running.timer, 5000)};
    assert.throws(() => judgeBlitz(running, true, true));
    assert.throws(() => judgeBlitz(paused, true, false));
    const next = judgeBlitz(paused, true, true);
    assert.equal(next.blitz.correct, 1);
    assert.equal(next.timer.seconds, 20);
    assert.deepEqual(next.scores, [0, 0]);
    assert.deepEqual(judgeBlitz(paused, false, true).scores, [0, 1]);
  }
});

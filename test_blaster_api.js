// A11y-blaster REST endpoints: exam-bank questions without answers, grading, missed log, scores.
// Run: node test_blaster_api.js
import { spawn } from 'child_process';
import assert from 'assert/strict';

const PORT = process.env.BLASTER_TEST_PORT || '3129';
const URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (path, body) => fetch(URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function run() {
  const server = spawn('node', ['server/index.js'], { env: { ...process.env, PORT }, stdio: ['ignore', 'ignore', 'inherit'] });
  let failed = false;
  try {
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(`${URL}/api/health`); if (r.ok) break; } catch { /* starting */ }
      await sleep(150);
    }

    // Question: no answer key in the payload
    const r1 = await fetch(`${URL}/api/blaster/question?track=cpacc&topic=web`);
    assert.equal(r1.status, 200);
    const { question: q } = await r1.json();
    assert.ok(q.id && q.stem && q.choices.length >= 2, 'question has id, stem and choices');
    const raw = JSON.stringify(q);
    assert.ok(!/isCorrect|correctAnswer|explanation/.test(raw), 'answer key is not sent');
    assert.equal(q.certification, 'CPACC');
    for (const t of ['was', 'ads', 'all']) assert.equal((await fetch(`${URL}/api/blaster/question?track=${t}`)).status, 200, `${t} track works`);
    assert.equal((await fetch(`${URL}/api/blaster/question?track=nope`)).status, 400, 'bad track rejected');
    console.log('✓ questions come without answer keys');

    // Grading: exactly one choice is correct
    const nick = `blastertest${Date.now() % 100000}`;
    let rightCount = 0, wrongId = null;
    for (const c of q.choices) {
      const j = await (await post('/api/blaster/check', { id: q.id, choice: c.id, nickname: nick })).json();
      assert.equal(j.success, true);
      assert.ok(j.answer && j.answer.id, 'answer revealed after answering');
      if (j.correct) rightCount++; else wrongId = c.id;
    }
    assert.equal(rightCount, 1, 'one correct choice');
    assert.equal((await post('/api/blaster/check', { id: q.id, choice: 'Z' })).status, 400, 'unknown choice');
    assert.equal((await post('/api/blaster/check', { id: 'nope', choice: 'A' })).status, 404, 'unknown question');
    console.log('✓ answers graded on the server');

    // Misses land in the study hub
    const missed = await (await fetch(`${URL}/api/study/missed?nickname=${nick}`)).json();
    assert.ok(missed.missed.some((m) => m.questionId === q.id && m.selectedChoiceId === wrongId), 'miss logged');
    console.log('✓ misses logged to Missed Questions');

    // Scores: clamped and on the weekly board
    const s = await (await post('/api/blaster/result', { nickname: nick, fixed: 9999, total: 30, right: 5, asked: 8 })).json();
    assert.equal(s.success, true);
    assert.equal(s.score, 30 * 100 + 5 * 50, 'fixed clamped to total');
    assert.equal((await post('/api/blaster/result', { nickname: '', fixed: 1, total: 1 })).status, 400, 'name required');
    const weekly = await (await fetch(`${URL}/api/leaderboard/weekly`)).json();
    assert.ok(JSON.stringify(weekly).includes(nick), 'on weekly leaderboard');
    console.log('✓ scores saved to the leaderboard');

    // Registered names need their passcode
    const reg = `blasterpin${Date.now() % 100000}`;
    assert.equal((await (await post('/api/user/auth', { nickname: reg, pin: '4821' })).json()).success, true);
    const noPin = await post('/api/blaster/result', { nickname: reg, fixed: 1, total: 1 });
    assert.equal(noPin.status, 401);
    assert.equal((await noPin.json()).needsPin, true);
    assert.equal((await post('/api/blaster/result', { nickname: reg, fixed: 1, total: 1, pin: '0000' })).status, 401, 'wrong pin');
    assert.equal((await post('/api/blaster/result', { nickname: reg, fixed: 1, total: 1, pin: '4821' })).status, 200, 'right pin');
    console.log('✓ registered names need their passcode');

    console.log('\nAll A11y-blaster API tests passed.');
  } catch (e) {
    failed = true;
    console.error('✗', e.message);
  } finally {
    server.kill();
  }
  process.exit(failed ? 1 : 0);
}

run();

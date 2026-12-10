import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,applyPlan,simulate,emptyLog,type Scenario} from './simulation.ts';
test('事件记录与数量变化一致', () => {
  for (const sc of ['drought','crowding'] as Scenario[]) for (let seed=10; seed<25; seed++) {
    const h = simulate(seed, sc, [{tool:'water',cell:20},{tool:'plant',cell:5}]);
    assert.deepEqual(h[0].log, emptyLog());
    for (let r=1; r<h.length; r++) {
      const prev=h[r-1], next=h[r], log=next.log;
      const killed = log.hunts.filter(x=>x.success).map(x=>x.deer);
      const expected = new Set(prev.animals.map(a=>a.id));
      for (const id of [...killed, ...log.starved]) assert.ok(expected.delete(id));
      for (const b of log.births) expected.add(b.child);
      assert.deepEqual(new Set(next.animals.map(a=>a.id)), expected);
      assert.equal(log.moves.length, prev.animals.length);
      assert.equal(log.grazed.length, prev.animals.filter(a=>a.species==='deer').length);
      const said = next.events.join('').match(/本轮发生 (\d+) 次捕食/);
      assert.equal(killed.length, said ? +said[1] : 0);
      for (const b of log.births) assert.equal(next.animals.find(a=>a.id===b.child)!.born, r);
    }
  }
});
test('默认旱季原岛 24 轮共 13 次捕食得手', () => {
  assert.equal(simulate(731,'drought').flatMap(s=>s.log.hunts).filter(x=>x.success).length, 13);
});
test('开局和投放的动物没有出生轮次', () => {
  const s = applyPlan(createWorld(), [{tool:'deer',cell:3}]);
  assert.ok(s.animals.every(a=>a.born===undefined));
  assert.deepEqual(s.log, emptyLog());
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB_SPOTS,HUB_START,clampHubPoint,advanceHub,nearestHubZone } from '../src/game/world-hub/illustratedMotion.mjs';
test('all four illustrated portals retain unique reachable positions',()=>{
  assert.equal(Object.keys(HUB_SPOTS).length,4);
  for(const [id,point] of Object.entries(HUB_SPOTS)){
    assert.deepEqual(clampHubPoint(point.x,point.y),point);
    assert.equal(nearestHubZone(point,.65),id);
    assert.equal(nearestHubZone(point,2),id);
  }
  assert.equal(nearestHubZone(HUB_START,1),null);
});
test('walking is bounded and diagonal movement is normalized',()=>{
  assert.deepEqual(clampHubPoint(-2,4),{x:.1,y:.89});
  const p={x:.5,y:.5};
  const straight=advanceHub(p,1,0,.1,1);
  const diag=advanceHub(p,1,1,.1,1);
  assert.ok(Math.abs(Math.hypot(diag.x-p.x,diag.y-p.y)-(straight.x-p.x))<1e-8);
  assert.equal(advanceHub({x:.9,y:.5},1,0,.1,1).x,.9);
});

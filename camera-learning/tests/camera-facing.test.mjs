import test from 'node:test';
import assert from 'node:assert/strict';
import {flipCamera,cameraRequest} from '../src/vision/camera-facing.mjs';
test('Front/back toggle changes requested camera, round trips correctly',()=>{
 assert.equal(flipCamera('user'),'environment');
 assert.equal(flipCamera('environment'),'user');
 assert.equal(flipCamera(flipCamera('user')),'user');
});
test('Camera constraints request the actual physical lens, not a preferred hint',()=>{
 assert.deepEqual(cameraRequest('user').video.facingMode,{exact:'user'});
 assert.deepEqual(cameraRequest('environment').video.facingMode,{exact:'environment'});
 assert.equal(cameraRequest('user',true).video.facingMode,undefined);
 assert.throws(()=>cameraRequest('invalid'));
});

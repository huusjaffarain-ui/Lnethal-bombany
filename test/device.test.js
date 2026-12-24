import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDevice } from '../src/device.js';

test('device detection prefers the browser mobile hint when available', () => {
  assert.equal(detectDevice({ userAgentData: { mobile: true } }, () => ({ matches: false })), 'mobile');
  assert.equal(detectDevice({ userAgentData: { mobile: false }, maxTouchPoints: 5 }), 'desktop');
});

test('device detection uses touch and coarse-pointer capabilities as a fallback', () => {
  assert.equal(detectDevice({ maxTouchPoints: 5 }, () => ({ matches: true })), 'mobile');
  assert.equal(detectDevice({ maxTouchPoints: 5 }, () => ({ matches: false })), 'desktop');
  assert.equal(detectDevice({ maxTouchPoints: 0 }, () => ({ matches: true })), 'desktop');
});

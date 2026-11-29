import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCoordinate,
  classifyOcrText,
  DEFAULT_CONFIG,
  serializeConfig,
  validateLobbyCode,
} from './lobbyLogic';

test('validateLobbyCode accepts 6 letters and normalizes case', () => {
  assert.equal(validateLobbyCode(' abcdef '), 'ABCDEF');
  assert.equal(validateLobbyCode('ABC123'), null);
  assert.equal(validateLobbyCode('SHORT'), null);
});

test('classifyOcrText detects German and English lobby states accurately', () => {
  const open = classifyOcrText('PRIVATE ABCDEF Customize 6/15');
  assert.equal(open.status, 'OPEN');
  assert.equal(open.playerCount, '6/15');

  const started = classifyOcrText('Das Spiel hat bereits begonnen.');
  assert.equal(started.status, 'ALREADY_STARTED');

  const full = classifyOcrText('The game you tried to join is full.');
  assert.equal(full.status, 'FULL');

  const notFound = classifyOcrText('Spiel konnte nicht gefunden werden.');
  assert.equal(notFound.status, 'NOT_FOUND');

  const rateLimited = classifyOcrText('Too many lobby requests');
  assert.equal(rateLimited.status, 'RATE_LIMITED');
});

test('clampCoordinate keeps coordinates within screen bounds', () => {
  assert.equal(clampCoordinate(-12, 1280), 0);
  assert.equal(clampCoordinate(1400, 1280), 1280);
  assert.equal(clampCoordinate(640.4, 1280), 640);
});

test('serializeConfig outputs valid JSON matching config.json structure', () => {
  const parsed = JSON.parse(serializeConfig(DEFAULT_CONFIG));
  assert.equal(parsed.package_name, 'com.innersloth.spacemafia');
  assert.equal(parsed.cooldown_sec, 20);
});

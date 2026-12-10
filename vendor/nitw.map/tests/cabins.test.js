import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WALLS, byWall, direction, plainName, cabinLabel } from '../js/cabins.js';

const B = { name: 'Cluster B', cabins: [
  { room: 'C-11', teacher: 'Dr. A. Rao', wall: 'left' }, { room: 'C-12', teacher: 'Dr. R. Kumar', wall: 'left' },
  { room: 'C-13', teacher: 'Dr. S. Reddy', wall: 'front' },
  { room: 'C-14', wall: 'right' }, { teacher: 'Prof. K. Varma', wall: 'right' }, { room: 'C-16', wall: 'back' }] };

test('walls are listed from the door round', () => {
  assert.deepEqual(WALLS, ['left', 'front', 'right', 'back']);
});

test('groups cabins by wall in order', () => {
  assert.deepEqual(byWall(B).left.map(x => x.index), [0, 1]);
  assert.deepEqual(byWall(B).back.map(x => x.cabin.room), ['C-16']);
  assert.deepEqual(byWall({ cabins: [] }), { left: [], front: [], right: [], back: [] });
});

test('direction phrases', () => {
  assert.equal(direction(B, 0), 'First cabin on your left as you walk in');
  assert.equal(direction(B, 1), 'Second cabin on your left as you walk in');
  assert.equal(direction(B, 4), 'Second cabin on your right as you walk in');
  assert.equal(direction(B, 2), 'Facing you as you walk in');
  assert.equal(direction({ cabins: [{ wall: 'front' }, { wall: 'front' }] }, 1), 'Far wall, second from the left');
  assert.equal(direction(B, 5), 'Beside the door, first from the left');
  const many = { cabins: Array.from({ length: 12 }, () => ({ wall: 'left' })) };
  assert.equal(direction(many, 10), '11th cabin on your left as you walk in');
});

test('plain names drop titles', () => {
  assert.equal(plainName('Dr. R. Kumar'), 'r kumar');
  assert.equal(plainName('PROF K.V. Rao'), 'k v rao');
  assert.equal(plainName('Mrs.Sita'), 'sita');
  assert.equal(plainName('Drona Das'), 'drona das');
});

test('cabin labels', () => {
  assert.equal(cabinLabel(B.cabins[0]), 'C-11 · Dr. A. Rao');
  assert.equal(cabinLabel(B.cabins[3]), 'C-14');
  assert.equal(cabinLabel(B.cabins[4]), 'Prof. K. Varma');
});

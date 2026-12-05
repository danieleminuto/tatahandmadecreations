import test from 'node:test';
import assert from 'node:assert/strict';
import { validaApi, eIndirizzoDiProva } from '../docs/js/dati.js';

test('collegamento: solo l\'indirizzo pubblicato /exec, non quello di prova /dev', () => {
  assert.equal(validaApi('https://script.google.com/macros/s/AKfy123/exec'), true);
  assert.equal(validaApi('https://script.google.com/macros/s/AKfy123/dev'), false);
  assert.equal(eIndirizzoDiProva('https://script.google.com/macros/s/AKfy123/dev'), true);
  assert.equal(eIndirizzoDiProva('https://script.google.com/macros/s/AKfy123/exec'), false);
  assert.equal(validaApi('https://esempio.it/exec'), false);
});

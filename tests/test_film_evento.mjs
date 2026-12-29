// Evento del calendario e film in programmazione. Si esegue con: node tests/test_film_evento.mjs
import assert from 'node:assert/strict';
import { filmDellEvento } from '../film-evento.js';
const film = [{ id: 'a', titolo: 'Un Giorno Senza Donne' }, { id: 'b', titolo: 'Perché no?' }, { id: 'c', titolo: 'Up' }];
const pr = [{ film_id: 'a', data: '2026-12-28', ora: '20:45' }, { film_id: 'b', data: '2026-12-28' }, { film_id: 'c', data: '2026-12-28' }];
const f = (titolo, data = '2026-12-28', elenco = film) => filmDellEvento({ titolo, data }, pr, elenco)?.film.id;
assert.equal(f('Un giorno senza donne'), 'a');
assert.equal(f('film: UN GIORNO SENZA DONNE!'), 'a');
assert.equal(f('Perche no'), 'b', 'accenti e punteggiatura non contano');
assert.equal(f('Un giorno senza donne', '2026-12-17'), undefined, 'un altro giorno non basta');
assert.equal(f('Un giorno'), undefined);
assert.equal(f('Un giorno senza donnette'), undefined, 'solo parole intere');
assert.equal(f('Up serata di moda'), undefined, 'titoli troppo corti: nel dubbio la scheda si chiede');
assert.equal(f('Un giorno senza donne', '2026-12-28', []), undefined);
assert.equal(filmDellEvento({ titolo: 'x', data: 'y' }), null);
console.log('Film ed eventi del calendario: collegamento verificato.');

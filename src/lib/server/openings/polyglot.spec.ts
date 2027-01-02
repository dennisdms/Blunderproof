import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { expect, it } from 'vitest';
import { polyglotKey } from './polyglot';

// The examples that come with the format: http://hgm.nubati.net/book_format.html
it.each([
	['', '463b96181691fc9c'],
	['e4', '823c9b50fd114196'],
	['e4 d5', '0756b94461c50fb0'],
	['e4 d5 e5', '662fafb965db29d4'],
	['e4 d5 e5 f5', '22a48b5a8e47ff78'],
	['e4 d5 e5 f5 Ke2', '652a607ca3f242c1'],
	['e4 d5 e5 f5 Ke2 Kf7', '00fdd303c946bdd9'],
	['a4 b5 h4 b4 c4', '3c8123ea7b067637'],
	['a4 b5 h4 b4 c4 bxc3 Ra3', '5c3f9b829b279560']
])('gives the position after "%s" its Polyglot key', (line, key) => {
	const pos = Chess.default();
	for (const san of line.split(' ').filter(Boolean)) pos.play(parseSan(pos, san)!);
	expect(BigInt.asUintN(64, polyglotKey(pos)).toString(16).padStart(16, '0')).toBe(key);
});

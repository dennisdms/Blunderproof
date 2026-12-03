// A stand-in UCI engine for tests: it answers like a stockfish.js worker, with one fixed line.
let fen = '';
onmessage = (e) => {
	const command = String(e.data);
	if (command === 'uci') {
		postMessage('id name Fake Engine 1');
		postMessage('uciok');
	} else if (command === 'isready') postMessage('readyok');
	else if (command.startsWith('position fen ')) fen = command.slice('position fen '.length);
	else if (command.startsWith('go')) {
		const start = fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w');
		const pv = start ? 'e2e4 e7e5 g1f3' : '0000';
		postMessage(`info depth 12 multipv 1 score cp ${start ? 35 : -120} nodes 1 pv ${pv}`);
		postMessage(`bestmove ${pv.split(' ')[0]}`);
	} else if (command === 'stop') postMessage('bestmove 0000');
};

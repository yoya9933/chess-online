importScripts('/ai-core.js');

self.onmessage = ({ data: { board, color, variant, difficulty } }) => {
  const move = self.ChuheAI.chooseMove(board, color, variant, difficulty);
  self.postMessage({ move, stats: self.ChuheAI.getLastSearchStats() });
};

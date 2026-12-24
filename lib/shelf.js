// Models worth trying on your own machines, for people who do not want to search first. The names and download sizes
// (in GB) were checked against ollama.com on 24 December 2026. Any other name can be typed in as well.
export const SHELF = [
  {
    id: 'deepseek', name: 'DeepSeek without refusals', about: 'Abliterated: the part that says no was taken out of the finished model.', models: [
      { name: 'huihui_ai/deepseek-r1-abliterated:8b', label: 'DeepSeek R1 8B', gb: 5.0, about: 'The smallest one that used the tools of this app correctly in our tries' },
      { name: 'huihui_ai/deepseek-r1-abliterated:14b', label: 'DeepSeek R1 14B', gb: 9.0, about: 'A good first choice for a Mac with 24 GB' },
      { name: 'huihui_ai/deepseek-r1-abliterated:32b', label: 'DeepSeek R1 32B', gb: 19.9, about: 'For 36 GB and more' },
      { name: 'huihui_ai/deepseek-r1-abliterated:70b', label: 'DeepSeek R1 70B', gb: 42.5, about: 'For 96 GB and more' },
      { name: 'orcarouter/DeepSeek-V4.1-Flash-1017-abliterated:mix-256g', label: 'DeepSeek V4.1 Flash', gb: 347.3, needs: 256, about: 'The full current one. Needs Ollama 0.40.16 and a fast disk' },
    ],
  },
  {
    id: 'others', name: 'Others without refusals', about: 'Also abliterated, and often better with tools at the same size.', models: [
      { name: 'huihui_ai/qwen3.5-abliterated:4b', label: 'Qwen 3.5 4B', gb: 3.3, about: 'For 8 GB' },
      { name: 'huihui_ai/qwen3.5-abliterated:9b', label: 'Qwen 3.5 9B', gb: 6.6, about: 'For 16 GB' },
      { name: 'huihui_ai/gpt-oss-abliterated:20b', label: 'gpt-oss 20B', gb: 13.8, about: 'Fast for its size' },
      { name: 'huihui_ai/qwen3.8-abliterated:27b', label: 'Qwen 3.8 27B', gb: 17.7, about: 'Sees images' },
      { name: 'huihui_ai/qwen3.6-abliterated:35b', label: 'Qwen 3.6 35B', gb: 23.9, about: 'Faster than its size suggests' },
      { name: 'huihui_ai/qwen3-coder-next-abliterated:latest', label: 'Qwen3 Coder Next', gb: 51.7, about: 'Made for coding agents' },
    ],
  },
  {
    id: 'plain', name: 'As their makers published them', about: 'For ordinary work, and to compare.', models: [
      { name: 'deepseek-r1:8b', label: 'DeepSeek R1 8B', gb: 5.2 },
      { name: 'deepseek-r1:14b', label: 'DeepSeek R1 14B', gb: 9.0 },
      { name: 'gpt-oss:20b', label: 'gpt-oss 20B', gb: 13.8 },
      { name: 'devstral-small-2:24b', label: 'Devstral Small 2 24B', gb: 15.2 },
      { name: 'qwen3.8:27b', label: 'Qwen 3.8 27B', gb: 17.7 },
      { name: 'deepseek-r1:32b', label: 'DeepSeek R1 32B', gb: 19.9 },
      { name: 'qwen3.6:35b', label: 'Qwen 3.6 35B', gb: 22.6 },
      { name: 'qwen3-coder-next:latest', label: 'Qwen3 Coder Next', gb: 51.7 },
      { name: 'gpt-oss:120b', label: 'gpt-oss 120B', gb: 65.4 },
    ],
  },
];
export const MEMORY = [8, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192, 256, 512];

// A model needs its own size, some more to work with, and room for the window. A Mac gives models about three quarters
// of its memory. This is a rule of thumb, so it only sorts and advises. Nothing is locked.
export function fitsIn(model, memory) {
  if (!memory) return '';
  if (model.needs) return memory >= model.needs ? 'fits' : 'big';
  const share = (model.gb * 1.1 + 1.5) / memory;
  return share <= 0.72 ? 'fits' : share <= 0.85 ? 'tight' : 'big';
}

// The name of an abliterated model says so. It matters where nothing asks any more.
export const lacksRefusals = (p, id = '') => p?.id === 'abliteration' || /abliterat|uncensored|heretic|unrestricted/i.test(id);

/** App changelog, newest first. APP_VERSION is the newest entry's version. */
export const CHANGELOG: { version: string; date: string; title: string; items: string[] }[] = [
  {
    version: '0.3.2',
    date: '2026-12-18',
    title: 'Phone fixes, Mezzanine addon',
    items: [
      'Phone: the prompt boxes no longer shrink to a sliver after switching between the Images and Assistant tabs.',
      'Phone: the bottom tabs keep their full height above the gesture bar.',
      'Alembic now also runs inside Mezzanine 0.4 as an addon: design character portraits and a world\'s NPC portraits and location backdrops, using your Mezzanine connections.',
    ],
  },
  {
    version: '0.3.1',
    date: '2026-12-18',
    title: 'Small fix',
    items: [
      'Fixed a UI design slip-up: the selected tab in the right panel is grey again, like in Mezzanine, instead of gold.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-18',
    title: 'New look',
    items: [
      'New logo and a darker look with the same colours and fonts as Mezzanine.',
      'Projects in a sidebar; the open project fills the middle.',
      'Assistant, Generate and Image tools side by side on the right; the image tools work on the open image without covering it.',
      'Models for this project in the Generate tab.',
      'Settings open as a dialog over your work.',
      'Phone: bottom tabs Images, Assistant, Generate and Projects, a composer on the Images tab and a tool panel under the image.',
    ],
  },
  {
    version: '0.2.8',
    date: '2026-12-11',
    title: 'Agents and presets',
    items: [
      'Chat through ACP agents (Mistral Vibe, Gemini CLI, Codex, Copilot CLI, Qwen Code, OpenCode, Kimi Code) in the local version.',
      'Saved assistant persona presets, and a switch to block img2img.',
      'Only switched-on characters reach the model.',
    ],
  },
  {
    version: '0.2.6',
    date: '2026-11-30',
    title: 'Animate, crop and more',
    items: [
      'Animate tab: Sogni, OpenRouter and NanoGPT video models turned into looping animated WebPs.',
      'Crop & resize tab with ratio presets.',
      'Select and delete many images at once in the gallery.',
      'Several image requests per provider at the same time.',
    ],
  },
];

export const APP_VERSION = CHANGELOG[0].version;

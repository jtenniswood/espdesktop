export type DemoCard = {
  entity: string
  label: string
  icon: string
  message?: string
  url?: string
  scene?: boolean
  toggle?: { on: string; off: string }
}

type DemoLayout = {
  id: string
  label: string
  prompt: string
  cards?: readonly DemoCard[]
  // Uses the display's slot order, including size suffixes and covered cells.
  gridOrder?: string
}

export const homepageDemoLayouts: readonly DemoLayout[] = [
  {
    id: 'apps',
    label: 'Apps',
    prompt: 'Tap Slack for its shortcuts or Finder for its folders.',
  },
  {
    id: 'workday',
    label: 'Workday',
    prompt: 'Keep the sites and folders you open every day within reach.',
    gridOrder: '1w,,2,4w,,3,5w,,6',
    cards: [
      { entity: 'system.default_browser', label: 'Calendar', icon: 'Calendar', url: 'https://example.com/calendar', message: 'Opened your calendar in the browser.' },
      { entity: 'system.default_browser', label: 'Dashboard', icon: 'Desktop Dashboard', url: 'https://example.com/dashboard', message: 'Opened your project dashboard.' },
      { entity: 'system.default_browser', label: 'Team wiki', icon: 'Web', url: 'https://example.com/wiki', message: 'Opened the team wiki.' },
      { entity: 'folder.projects', label: 'Projects', icon: 'Folder Open Outline', message: 'Opened your Projects folder.' },
      { entity: 'folder.downloads', label: 'Downloads', icon: 'Folder Outline', message: 'Opened your Downloads folder.' },
      { entity: 'folder.documents', label: 'Documents', icon: 'Folder Outline', message: 'Opened your Documents folder.' },
    ],
  },
  {
    id: 'keyboard',
    label: 'Keyboard shortcuts',
    prompt: 'Turn key combinations into labelled buttons. This example uses Windows shortcuts.',
    gridOrder: '1w,,5,2w,,3,4w,,6',
    cards: [
      { entity: 'shortcut.control+f', label: 'Find', icon: 'Search', message: 'Pressed Ctrl + F.' },
      { entity: 'shortcut.control+c', label: 'Copy', icon: 'Copy', message: 'Pressed Ctrl + C.' },
      { entity: 'shortcut.control+v', label: 'Paste', icon: 'Paste', message: 'Pressed Ctrl + V.' },
      { entity: 'shortcut.control+z', label: 'Undo', icon: 'Undo', message: 'Pressed Ctrl + Z.' },
      { entity: 'shortcut.control+s', label: 'Save', icon: 'Save', message: 'Pressed Ctrl + S.' },
      { entity: 'shortcut.control+shift+s', label: 'Save as', icon: 'Save As', message: 'Pressed Ctrl + Shift + S.' },
    ],
  },
  {
    id: 'automations',
    label: 'Apple Shortcuts',
    prompt: 'Run a saved Mac workflow with a single tap.',
    gridOrder: '1b,,2,,,3,4,5,6',
    cards: [
      { entity: 'appleshortcut.focus', label: 'Focus timer', icon: 'Timer', message: 'Started a 25-minute focus timer.' },
      { entity: 'appleshortcut.windows', label: 'Arrange windows', icon: 'Monitor', message: 'Arranged your windows side by side.' },
      { entity: 'appleshortcut.note', label: 'Capture an idea', icon: 'Notes', message: 'Opened a new note for your idea.' },
      { entity: 'appleshortcut.link', label: 'Save a link', icon: 'Link', message: 'Saved the current link to your reading list.' },
      { entity: 'appleshortcut.playlist', label: 'Focus playlist', icon: 'Music Note', message: 'Started your focus playlist.' },
      { entity: 'appleshortcut.wrap', label: 'Wrap up', icon: 'Check', message: 'Opened your end-of-day checklist.' },
    ],
  },
  {
    id: 'obs',
    label: 'OBS Studio',
    prompt: 'Switch scenes, mute your mic, or try recording. Works with OBS Studio on Mac and Windows.',
    gridOrder: '1,2,3,4d,5d,6d,,,',
    cards: [
      { entity: 'obs.target.10000000-0000-4000-8000-000000000001', label: 'Camera', icon: 'Video', scene: true },
      { entity: 'obs.target.10000000-0000-4000-8000-000000000002', label: 'Screen share', icon: 'Monitor', scene: true },
      { entity: 'obs.target.10000000-0000-4000-8000-000000000003', label: 'Be right back', icon: 'Pause', scene: true },
      { entity: 'obs.mute.10000000-0000-4000-8000-000000000004', label: 'Mute mic', icon: 'Microphone Off', toggle: { on: 'Muted', off: 'Unmuted' } },
      { entity: 'obs.output.record', label: 'Record', icon: 'Movie Roll', toggle: { on: 'Recording', off: 'Recording stopped' } },
      { entity: 'obs.output.stream', label: 'Stream', icon: 'Broadcast', toggle: { on: 'Streaming', off: 'Stream ended' } },
    ],
  },
]

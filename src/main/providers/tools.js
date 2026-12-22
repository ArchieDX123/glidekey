// Tool definitions shared by all providers. Claude uses its built-in computer toolset instead of `computer`.
const point = d => ({ type: 'array', items: { type: 'number' }, description: d });
export const MEMBERS = ['screenshot', 'zoom', 'left_click', 'right_click', 'middle_click', 'double_click', 'triple_click',
  'left_click_drag', 'mouse_move', 'left_mouse_down', 'left_mouse_up', 'cursor_position', 'scroll', 'type', 'key', 'hold_key', 'wait'];

export const COMPUTER = {
  name: 'computer',
  description: 'Control the mouse and keyboard. Pass one or more actions; they run in order. Batch actions whenever you do not need to look in between: it is much faster. You always get a fresh screenshot after the batch.',
  parameters: {
    type: 'object',
    properties: {
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: MEMBERS },
            coordinate: point('[x, y] target. For left_click_drag: where to release.'),
            start_coordinate: point('[x, y] where left_click_drag starts.'),
            region: point('[x0, y0, x1, y1] for zoom.'),
            text: { type: 'string', description: 'type: literal text. key/hold_key: key or combo like "ctrl+s", "Return". clicks: modifier keys to hold.' },
            repeat: { type: 'integer', description: 'key: how many times.' },
            scroll_direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
            scroll_amount: { type: 'integer', description: 'Wheel clicks.' },
            duration: { type: 'number', description: 'Seconds, for wait and hold_key.' },
          },
          required: ['action'],
        },
      },
    },
    required: ['actions'],
  },
};

export const EXTRA = [
  {
    name: 'request_confirmation',
    description: 'Ask the user to approve one consequential action. Call this right BEFORE sending or posting anything, permanently deleting, buying or paying, submitting a form, changing account or security settings, installing software, or anything on the user\'s own always-ask list. Prepare everything first, then ask. Call it alone, not together with other tools. If the user declines, do not do it.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['send', 'delete', 'purchase', 'submit', 'settings', 'install', 'other'] },
        summary: { type: 'string', description: 'What exactly will happen, in the user\'s language: recipient, item, amount.' },
      },
      required: ['kind', 'summary'],
    },
  },
  {
    name: 'draw',
    description: 'Draw on top of the screen to point at, explain or teach something. Uses the same coordinates as the screenshot. Drawings are visible to the user but not in your screenshots. They stay until cleared.',
    parameters: {
      type: 'object',
      properties: {
        clear: { type: 'boolean', description: 'Remove earlier drawings first.' },
        shapes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['circle', 'box', 'arrow', 'line', 'note'] },
              from: point('[x, y]: circle/box top-left corner, arrow/line start, note position.'),
              to: point('[x, y]: circle/box bottom-right corner, arrow tip, line end.'),
              text: { type: 'string', description: 'Label or note text.' },
              color: { type: 'string', description: 'CSS hex colour, optional.' },
            },
            required: ['type', 'from'],
          },
        },
      },
      required: ['shapes'],
    },
  },
  {
    name: 'open_app',
    description: 'Open or search an installed app by name through the Start menu.',
    parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
  },
  {
    name: 'open_url',
    description: 'Open a web page in the default browser.',
    parameters: { type: 'object', properties: { url: { type: 'string', description: 'Full http(s) URL.' } }, required: ['url'] },
  },
  {
    name: 'switch_display',
    description: 'Look at and control another monitor. Later coordinates refer to that monitor.',
    parameters: { type: 'object', properties: { display: { type: 'integer', description: 'Monitor number, starting at 1.' } }, required: ['display'] },
  },
  {
    name: 'set_panel_style',
    description: 'Change the colours of the Glidekey panel when the user asks for it.',
    parameters: { type: 'object', properties: { background: { type: 'string', description: 'CSS hex colour' }, text: { type: 'string', description: 'CSS hex colour' } } },
  },
];

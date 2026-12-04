/*
1. Fetch issues on a cronjob
2. Send messages with issues
3. Make polls for each
    a. programmatically map options to reactions
4. Set a timer
5. Send it back

might also see https://github.com/hackclub/dolly/blob/main/src/blocks/poll.ts
*/

import { app } from "../../bot.ts";

import type {
  PlainTextOption,
  ContextBlockElement,
  KnownBlock,
  SectionBlock,
} from '@slack/types'

export const BLOCK_ID = {
  question: 'question',
  channel: 'channel',
  options: 'options',
  settings: 'settings',
  addChoiceSettings: 'add_choice_settings',
  pollTitle: 'poll_title',
  option: 'option',
} as const
export const ACTION_ID = {
  value: 'value',
  pollChoiceButton: 'poll_choice_button',
  pollChoiceMenu: 'poll_choice_menu',
  pollOverflowMenu: 'poll_overflow_menu',
} as const
export const VALUE = {
  anonymous: 'anonymous',
  multiSelect: 'multi_select',

  noOne: 'no_one',
  creator: 'creator',
  anyone: 'anyone',

  edit: 'edit',
  delete: 'delete',
  addOption: 'add_option',
} as const
// import { ACTION_ID, BLOCK_ID, VALUE } from '../consts'
const BLOCKS = [' ', '▏', '▎', '▍', '▌', '▋', '▊', '▉', '█'] as const
export function generateProgressBar(percentage: number, size: number) {
  const blocks = percentage * size
  return (
    BLOCKS[8].repeat(Math.floor(blocks)) +
    (Math.floor(blocks) === blocks
      ? ''
      : BLOCKS[Math.round(blocks - Math.floor(blocks)) * 8]) +
    BLOCKS[0].repeat(size - Math.ceil(blocks))
  )
}
// import { generateProgressBar } from './progress'

export async function generatePollBlocks(
  poll: PollWithResponses,
): Promise<KnownBlock[]> {
  // const addChoiceBlocks: KnownBlock[] =
  //   poll.add_choice_setting === 'no_one'
  //     ? []
  //     : [
  //         {
  //           type: 'input',
  //           label: { type: 'plain_text', text: 'Add an option' },
  //           element: {
  //             type: 'plain_text_input',
  //             dispatch_action_config: {
  //               trigger_actions_on: ['on_enter_pressed'],
  //             },
  //             placeholder: { type: 'plain_text', text: 'Add an option...' },
  //           },
  //           hint: {
  //             type: 'plain_text',
  //             text:
  //               poll.add_choice_setting === 'anyone'
  //                 ? 'Anyone can add options.'
  //                 : 'Only the poll creator can add options.',
  //           },
  //         },
  //       ]

  const addChoiceOptions: PlainTextOption[] =
    poll.add_choice_setting === 'no_one'
      ? []
      : [
          {
            text: { type: 'plain_text', text: 'Add option' },
            value: VALUE.addOption,
          },
        ]

  const anonymousElements: ContextBlockElement[] = poll.anonymous
    ? [{ type: 'plain_text', text: 'Anonymous poll' }]
    : []

  const multiElements: ContextBlockElement[] = poll.multi_select
    ? [{ type: 'plain_text', text: 'Multi-select' }]
    : []

  const addChoiceElements: ContextBlockElement[] =
    poll.add_choice_setting === 'no_one'
      ? []
      : [
          {
            type: 'plain_text',
            text:
              poll.add_choice_setting === 'anyone'
                ? 'Anyone can add options'
                : 'Only the creator can add options',
          },
        ]

  const editedElements: ContextBlockElement[] =
    poll.created_at.getTime() !== poll.updated_at.getTime()
      ? [
          {
            type: 'mrkdwn',
            text: `Edited <!date^${Math.floor(poll.updated_at.getTime() / 1000)}^{date_short} at {time}|${poll.updated_at.toISOString()}>`,
          },
        ]
      : []

  return [
    {
      type: 'section',
      block_id: BLOCK_ID.pollTitle,
      text: { type: 'mrkdwn', text: `*${poll.question}*` },
      accessory: {
        type: 'overflow',
        action_id: JSON.stringify({ poll: poll.id }),
        options: [
          { text: { type: 'plain_text', text: 'Edit' }, value: VALUE.edit },
          { text: { type: 'plain_text', text: 'Delete' }, value: VALUE.delete },
          ...addChoiceOptions,
        ],
      },
    },
    { type: 'divider' },
    await generatePollChoiceBlock(poll),
    {
      type: 'actions',
      elements: [
        {
          type: 'static_select',
          action_id: ACTION_ID.pollChoiceMenu,
          placeholder: { type: 'plain_text', text: 'Choose your answer' },
          options: [
            {
              text: { type: 'plain_text', text: '--- Clear answers ---' },
              value: JSON.stringify({ poll: poll.id, choice: -1 }),
            },
            {
              text: { type: 'plain_text', text: '--- Add an option ---' },
              value: JSON.stringify({ poll: poll.id, choice: -2 }),
            },
            ...poll.choices.map<PlainTextOption>((choice) => ({
              text: { type: 'plain_text', text: choice.text },
              value: JSON.stringify({ poll: poll.id, choice: choice.id }),
            })),
          ],
        },
      ],
    },
    // ...addChoiceBlocks,
    {
      type: 'context',
      elements: [
        { type: 'mrkdwn', text: `Asked by <@${poll.creator_user_id}>` },
        ...anonymousElements,
        ...multiElements,
        ...addChoiceElements,
        ...editedElements,
      ],
    },
  ]
}

export async function generatePollChoiceBlock({
  choices,
  responses,
  anonymous,
  add_choice_setting,
}: PollWithResponses) {
  const counter = new Map<number, string[]>()
  let total = 0
  for (const choice of choices) {
    counter.set(choice.id, [])
  }
  for (const response of responses) {
    counter.get(response.choice_id)!.push(response.user_id)
    total++
  }
  if (!total) total = 1

  let text = ''

  for (const [index, choice] of choices.entries()) {
    if (add_choice_setting === 'anyone') {
      text += `<@${choice.creator_user_id}>: `
    }
    text += `${choice.text}\n`

    const users = counter.get(choice.id)!
    if (users.length && !anonymous) {
      text += users
        .values()
        .map((u) => `<@${u}>`)
        .toArray()
        .join(', ')
      text += '\n'
    }

    text += `\`\u2060${generateProgressBar(users.length / total, 20)}\u2060\` ${Math.round((users.length / total) * 100)}% (${users.length})${index === choices.length - 1 ? '' : '\n'}\n`
  }

  return {
    type: 'section',
    text: { type: 'mrkdwn', text: text.trim() },
  } satisfies SectionBlock
}

// End of jolly's code

const pollOptions = [
    {"0": "zero"},  
    {"1": "one"},
    {"2": "two"},
    {"3": "three"},
]

const issueOptions: nationIssue[] = [];

interface nationIssue {
    // issueId: string;
        id: string; // id has to be string. goes for everything below as well
        title: string;
        text: string;
        author: string;
        editor?: string;
        pictures: string[];
        // pic1: string;
        // pic2: string;
        newspaper?: string
        // OPTION_0: string;
        options: Array<{id: String, text: string}>
}

for (const opt of issueOptions) {
    issueOptions.map((opt: any) => ({ // yea idk
            // id: String(opt.ID ?? ""),
            id: String(opt["@id"] ?? [""]),
            // id: String(opt["#id"] ?? [""]),
            // text: String(opt.TEXT ?? "")
            text: String(opt["#text"] ?? [""])
        }))
    
}
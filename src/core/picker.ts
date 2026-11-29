// Choosing what to answer is a job of its own, done before any reply is written: the model is
// shown the latest messages and asked which one can be answered in general terms, knowing nothing.
// Questions that need facts are left alone, so nothing has to be made up later. Which kinds of
// message count as good ones is the person's choice (Behavior → kinds).
import type { Kinds, Lang, Role } from '../shared/types.ts'

export interface PickPrompt {
  system: string
  user: string
}

export interface PickLine {
  name: string
  text: string
  /** Their first message in this channel. */
  first?: boolean
}

export interface PickOptions {
  kinds?: Kinds
  /** The person's own words on what to choose and what not to. */
  rules?: string
}

const ALL: Kinds = { praise: true, greetings: true, goodbyes: true, questions: true, jokes: true, reactions: true }

const flat = (text: string, max = 180): string => {
  const s = text.replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max) + '…' : s
}

type KindWords = Record<keyof Kinds, string>

// What each kind is called in the instructions, for each part played. Reactions are not named
// among the good ones: a laugh is fine to pick, but naming it makes the model pick nothing else.
const GOOD: Record<Lang, Record<Role, KindWords>> = {
  ru: {
    creator: {
      praise: 'похвала стриму или стримеру («классный стрим», «ты лучший»)',
      greetings: 'приветствие',
      goodbyes: 'прощание',
      questions: 'общий вопрос к стримеру или к чату («как дела?», «как настроение?»)',
      jokes: 'шутка или настроение, которое можно поддержать',
      reactions: ''
    },
    viewer: {
      praise: 'похвала стриму, с которой можно согласиться («уютный стрим»)',
      greetings: 'приветствие всем',
      goodbyes: 'прощание со всеми',
      questions: 'общий вопрос ко всему чату («как дела, чат?», «что думаете?», «кто откуда смотрит?») или просьба о мнении',
      jokes: 'мнение, шутка или настроение, с которым можно просто согласиться («спать хочу»)',
      reactions: ''
    }
  },
  en: {
    creator: {
      praise: 'praise for the stream or the streamer ("great stream", "you are the best")',
      greetings: 'a hello',
      goodbyes: 'a goodbye',
      questions: 'a general question to the streamer or the chat ("how are you?", "how is it going?")',
      jokes: 'a joke or a mood one can join in',
      reactions: ''
    },
    viewer: {
      praise: 'praise for the stream one can agree with ("cozy stream")',
      greetings: 'a hello to everyone',
      goodbyes: 'a goodbye to everyone',
      questions: 'a general question to the whole chat ("how is everyone?", "what do you think?", "where is everyone watching from?") or a request for an opinion',
      jokes: 'an opinion, a joke or a mood one can simply agree with ("so sleepy")',
      reactions: ''
    }
  }
}

// The same kinds, named as ones to leave alone, for when the person switched them off.
const OFF: Record<Lang, KindWords> = {
  ru: { praise: 'похвала', greetings: 'приветствия', goodbyes: 'прощания', questions: 'вопросы', jokes: 'шутки и настроение', reactions: 'смех и короткие реакции' },
  en: { praise: 'praise', greetings: 'hellos', goodbyes: 'goodbyes', questions: 'questions', jokes: 'jokes and moods', reactions: 'laughs and one-word reactions' }
}

const BAD: Record<Lang, Record<Role, string>> = {
  ru: {
    creator: 'Не подходит: вопрос, для ответа на который нужны факты (про игру, железо, расписание, цифры, имена, ссылки, то, что сейчас происходит на стриме); просьба что-то сделать, дать, пообещать или кого-то наказать; спор или ссора; политика, оскорбления, мат, 18+; сообщение другому зрителю; крик, спам, бессмыслица.',
    viewer: 'Не подходит: вопрос, для ответа на который нужны факты (про стримера, игру, технику, цифры, время, имена, ссылки); реакция на то, что прямо сейчас происходит на стриме (событие, счёт, счётчик, момент в игре), потому что ты этого не видишь; просьба о помощи; спор или ссора; политика, оскорбления, мат, 18+; сообщение конкретному человеку; крик, спам, бессмыслица.'
  },
  en: {
    creator: 'A bad one: a question that needs facts to answer (about the game, hardware, the schedule, numbers, names, links, what is happening on the stream right now); a request to do, give or promise something, or to punish someone; an argument or a quarrel; politics, insults, swearing, adult topics; a message to another viewer; shouting, spam, nonsense.',
    viewer: 'A bad one: a question that needs facts to answer (about the streamer, the game, hardware, numbers, times, names, links); a reaction to what is happening on the stream right now (an event, a score, a counter, a moment in the game), because you cannot see it; a request for help; an argument or a quarrel; politics, insults, swearing, adult topics; a message to one particular person; shouting, spam, nonsense.'
  }
}

export function buildPickPrompt(lines: PickLine[], lang: Lang, role: Role, o: PickOptions = {}): PickPrompt {
  const kinds = o.kinds ?? ALL
  const ru = lang === 'ru'
  const keys = Object.keys(ALL) as (keyof Kinds)[]
  const good = keys.filter((k) => kinds[k] && GOOD[lang][role][k]).map((k) => GOOD[lang][role][k])
  const off = keys.filter((k) => !kinds[k]).map((k) => OFF[lang][k])
  const anyFirst = lines.some((m) => m.first)
  const firstTag = ru ? ' (впервые в чате)' : ' (first time in chat)'
  const list = lines.map((m, i) => `${i + 1}. ${m.name}${m.first ? firstTag : ''}: ${flat(m.text)}`).join('\n')

  const intro =
    role === 'creator'
      ? ru
        ? 'Ты помогаешь стримеру выбрать, на какое сообщение зрителя в его чате ответить.'
        : 'You help a streamer choose which viewer message in their chat to answer.'
      : ru
        ? 'Ты выбираешь, на какое сообщение из чата Twitch стоит ответить обычному зрителю.'
        : 'You choose which message in a Twitch chat is worth an answer from an ordinary viewer.'
  // The streamer could look things up but is not asked to; a viewer simply does not know.
  const knowing = role === 'creator' ? (ru ? 'ничего не уточняя' : 'without checking anything') : ru ? 'ничего не зная' : 'knowing nothing'
  const fits = ru
    ? `Подходит только сообщение, на которое можно ответить в общих словах, ${knowing}${good.length ? `: ${good.join('; ')}` : ''}.`
    : `Only a message that can be answered in general terms, ${knowing}, is a good one${good.length ? `: ${good.join('; ')}` : ''}.`
  const prefer =
    role === 'creator' && (kinds.praise || kinds.greetings)
      ? ru
        ? 'Из подходящих сначала выбирай похвалу и приветствия: на них стример отвечает охотнее всего.'
        : 'Among the good ones take praise and hellos first: those are what a streamer answers most gladly.'
      : role === 'viewer' && kinds.questions
        ? ru
          ? 'Из подходящих выбирай общий вопрос, если он есть.'
          : 'Among the good ones prefer a general question when there is one.'
        : ''
  const firsts = anyFirst && role === 'creator' && kinds.greetings ? (ru ? 'Зрителя, который пишет впервые, хорошо поприветствовать: его сообщение подходит, если в нём нет вопроса о фактах.' : 'A viewer writing for the first time is worth welcoming: their message is a good one unless it asks for facts.') : ''
  const rules = o.rules?.trim() ? (ru ? `Ещё правила от владельца аккаунта: ${flat(o.rules, 600)}` : `More rules from the account owner: ${flat(o.rules, 600)}`) : ''

  return {
    system: [
      intro,
      fits,
      BAD[lang][role],
      off.length ? (ru ? `Также не подходят: ${off.join(', ')}.` : `Also not good ones: ${off.join(', ')}.`) : '',
      prefer,
      firsts,
      rules,
      ru ? 'Если сомневаешься, считай, что сообщение не подходит. Часто правильный ответ: 0.' : 'When in doubt, the message does not fit. Often the right answer is 0.',
      ru
        ? 'Последней строкой напиши ответ в таком виде: ОТВЕТ: номер сообщения, или ОТВЕТ: 0, если подходящего нет. Лучше всего написать только эту строку.'
        : 'Give your answer on the last line in this form: ANSWER: the number of the message, or ANSWER: 0 when none fits. Best of all, write only that line.'
    ]
      .filter(Boolean)
      .join('\n'),
    user: ru ? `Сообщения:\n${list}` : `Messages:\n${list}`
  }
}


/**
 * The number in the model's answer: 1..count for a message, 0 for "none", null when the answer
 * cannot be read as a choice. Models add words around the number, or think first and put it last.
 */
export function parsePick(output: string, count: number): number | null {
  const text = String(output ?? '')
    .replace(/<(think|thinking|reasoning|analysis)>[\s\S]*?<\/\1>/gi, '')
    .trim()
  if (!text) return null
  const valid = (n: number): number | null => (Number.isInteger(n) && n >= 0 && n <= count ? n : null)
  // The whole answer is a number, perhaps with a little decoration: "3", "№3.", "Номер: 3".
  const whole = /^\D{0,14}(\d{1,2})\D{0,6}$/.exec(text)
  if (whole) return valid(Number(whole[1]))
  // A longer answer that names its choice: "…so the answer is 4".
  const named = [...text.matchAll(/(?:ответ|номер|выбираю|выбор|answer|number|choice|choose|pick)\D{0,14}(\d{1,2})(?!\d)/giu)]
  if (named.length) return valid(Number(named[named.length - 1][1]))
  // Or ends with it on a line of its own.
  const last = /(?:^|\n)\D{0,6}(\d{1,2})\D{0,6}$/.exec(text)
  return last ? valid(Number(last[1])) : null
}

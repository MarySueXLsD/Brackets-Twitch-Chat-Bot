import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { DEFAULT_SETTINGS, newQuickReply } from '@shared/defaults'
import type { Behavior, Kinds, QuickReply } from '@shared/types'
import { Button, cn, Field, Page, PageHeader, Section, Segmented, Slider, Switch, TagInput, TextArea } from '../components/ui'
import { useApp, useL } from '../store'

type L = (ru: string, en: string) => string

/** What this page sets. Reset puts these back and nothing else; the ready answers are the person's own writing and stay. */
const KEYS = ['kinds', 'pickRules', 'audience', 'firstTimers', 'flood', 'floodPerMin', 'floodMentions', 'chantRepeats', 'skipSpam', 'maxMsgChars', 'skipDirected', 'ignoreUsers', 'ignoreCommands', 'ignoreLinks', 'minChars', 'userCooldownSec'] as const satisfies readonly (keyof Behavior)[]

const defaults = (): Partial<Behavior> => Object.fromEntries(KEYS.map((k) => [k, structuredClone(DEFAULT_SETTINGS.behavior[k])])) as Partial<Behavior>

/** A row of on/off buttons, several of which may be on. */
function Toggles<K extends string>({ label, items, value, onChange }: { label: string; items: { key: K; label: string }[]; value: Record<K, boolean>; onChange: (v: Record<K, boolean>) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {items.map((it) => {
        const on = value[it.key]
        return (
          <button
            key={it.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange({ ...value, [it.key]: !on })}
            className={cn('rounded-lg border px-3 py-1.5 text-[0.9rem] transition-colors', on ? 'border-petal bg-petal-soft text-text' : 'border-line bg-surface text-text-3 line-through decoration-text-3/60 hover:border-line-strong')}
          >
            {it.label}
          </button>
        )
      })}
    </div>
  )
}

function QuickCard({ q, l, onChange, onRemove }: { q: QuickReply; l: L; onChange: (q: QuickReply) => void; onRemove: () => void }) {
  return (
    <div className={cn('rounded-xl border p-3.5', q.on ? 'border-line-strong bg-surface' : 'border-line bg-surface opacity-60')}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={l('Если в сообщении есть', 'When a message has')} hint={l('Слово или его начало: «привет» найдёт и «приветик».', 'A word or its start: "hello" finds "hellooo" too.')}>
          <TagInput ariaLabel={l('Слова', 'Words')} values={q.words} onChange={(words) => onChange({ ...q, words })} placeholder={l('слово и Enter', 'a word, then Enter')} />
        </Field>
        <Field label={l('Ответить одним из', 'Answer with one of')} hint={l('{name} заменится на ник зрителя.', '{name} becomes the viewer’s name.')}>
          <TagInput commas={false} ariaLabel={l('Ответы', 'Answers')} values={q.replies} onChange={(replies) => onChange({ ...q, replies })} placeholder={l('ответ и Enter', 'an answer, then Enter')} />
        </Field>
      </div>
      <div className="mt-1 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <Switch checked={q.on} onChange={(on) => onChange({ ...q, on })} label={l('Включён', 'On')} />
          <Switch
            checked={q.always}
            onChange={(always) => onChange({ ...q, always })}
            label={l('Отвечать на каждое такое сообщение', 'Answer every such message')}
            description={l('Не ждать паузы после ответа. Одному человеку всё равно не чаще, чем задано ниже.', 'Do not wait for the pause after a reply. The same person still no more often than set below.')}
          />
        </div>
        <Button variant="ghost" size="sm" onClick={onRemove} aria-label={l('Удалить готовый ответ', 'Remove this ready answer')}>
          <Trash2 size={14} aria-hidden />
          {l('Удалить', 'Remove')}
        </Button>
      </div>
    </div>
  )
}

export function Messages() {
  const l = useL()
  const b = useApp((s) => s.settings!.behavior)
  const patch = useApp((s) => s.patch)
  const set = (behavior: Partial<Behavior>): void => patch({ behavior })
  const span = (v: number): string => (v < 90 ? l(`${v} с`, `${v} s`) : l(`${Math.round(v / 6) / 10} мин`.replace('.', ','), `${Math.round(v / 6) / 10} min`))
  const anyKind = Object.values(b.kinds).some(Boolean)
  const audienceNone = !Object.values(b.audience).some(Boolean)

  const kinds: { key: keyof Kinds; label: string }[] = [
    { key: 'praise', label: l('Похвала', 'Praise') },
    { key: 'greetings', label: l('Приветствия', 'Hellos') },
    { key: 'goodbyes', label: l('Прощания', 'Goodbyes') },
    { key: 'questions', label: l('Общие вопросы', 'General questions') },
    { key: 'jokes', label: l('Шутки и настроение', 'Jokes and moods') },
    { key: 'reactions', label: l('Смех и реакции', 'Laughs and reactions') }
  ]
  const quick = (list: QuickReply[]): void => set({ quick: list })

  return (
    <Page>
      <PageHeader title={l('Сообщения', 'Messages')} description={l('На какие сообщения отвечать, кому, и что делать, когда чат кипит. Всё применяется сразу.', 'Which messages to answer, whose, and what to do when the chat floods. Everything applies at once.')}>
        <Button variant="ghost" size="sm" onClick={() => set(defaults())}>
          <RotateCcw size={14} aria-hidden />
          {l('Вернуть как было', 'Reset')}
        </Button>
      </PageHeader>

      <Section title={l('Кому отвечать', 'Whom to answer')} description={l('По значкам в чате. Человек с любым из отмеченных значков подходит. Автор канала подходит всегда.', 'By their badges in chat. A person with any of the marked badges counts. The channel owner always does.')}>
        <Toggles
          label={l('Кому отвечать', 'Whom to answer')}
          value={b.audience}
          onChange={(audience) => set({ audience })}
          items={[
            { key: 'viewers', label: l('Зрители без значков', 'Viewers without badges') },
            { key: 'subs', label: l('Сабы', 'Subscribers') },
            { key: 'vips', label: 'VIP' },
            { key: 'mods', label: l('Модераторы', 'Moderators') }
          ]}
        />
        {audienceNone && <p className="mt-2 text-[0.84rem] text-danger">{l('Никто не отмечен: Brackets не ответит никому.', 'Nobody is marked: Brackets will answer no one.')}</p>}
        <div className="mt-4">
          <Field
            label={l('Кто пишет в чат впервые', 'Someone writing in the chat for the first time')}
            hint={
              b.firstTimers === 'normal'
                ? l('Как любое другое сообщение.', 'Like any other message.')
                : b.firstTimers === 'sooner'
                  ? l('Такое сообщение выбирается охотнее, а нейросеть знает, что зритель новый, и приветствует его.', 'Such a message is picked more readily, and the model knows the viewer is new and welcomes them.')
                  : l('Каждого нового зрителя приветствует сразу, не дожидаясь паузы, как будто к тебе обратились.', 'Every new viewer is welcomed at once, without waiting for the pause, as if they had called you by name.')
            }
          >
            <Segmented
              label={l('Кто пишет впервые', 'First-time chatters')}
              value={b.firstTimers}
              options={[
                { value: 'normal', label: l('Как всем', 'Like the rest') },
                { value: 'sooner', label: l('Охотнее', 'Sooner') },
                { value: 'always', label: l('Всегда приветствовать', 'Always welcome') }
              ]}
              onChange={(firstTimers) => set({ firstTimers })}
            />
          </Field>
        </div>
        <Field label={l('Кому не отвечать', 'People not to answer')} hint={l('Известные чат-боты (Nightbot, StreamElements и другие) пропускаются всегда.', 'Well-known chat bots (Nightbot, StreamElements and others) are always skipped.')}>
          <TagInput ariaLabel={l('Кому не отвечать', 'People not to answer')} values={b.ignoreUsers} onChange={(ignoreUsers) => set({ ignoreUsers })} placeholder={l('ник и Enter', 'a name, then Enter')} />
        </Field>
        <Slider label={l('Одному и тому же человеку не чаще, чем раз в', 'The same person no more often than every')} value={b.userCooldownSec} min={0} max={900} step={10} onChange={(userCooldownSec) => set({ userCooldownSec })} format={(v) => (v === 0 ? l('без ограничения', 'no limit') : span(v))} />
      </Section>

      <Section
        title={l('Что выбирать', 'What to choose')}
        description={
          b.smartPick
            ? l('Нейросеть выбирает только из отмеченного. Вопросы, где нужны факты, она пропускает в любом случае.', 'The model chooses only from what is marked. Questions that need facts are passed over either way.')
            : l('Сейчас сообщение выбирается случайно (это на странице «Поведение»), и отсюда действует только «Смех и реакции».', 'Right now a message is picked at random (that is on the Behavior page), so only "Laughs and reactions" applies from here.')
        }
      >
        <Toggles label={l('Что выбирать', 'What to choose')} value={b.kinds} onChange={(k) => set({ kinds: k })} items={kinds} />
        {!anyKind && <p className="mt-2 text-[0.84rem] text-danger">{l('Ничего не отмечено: нейросеть будет отвечать «ничего не подходит».', 'Nothing is marked: the model will answer "none fits".')}</p>}
        <div className="mt-4">
          <Field label={l('Свои правила выбора', 'Your own rules for choosing')} hint={l('Своими словами, что выбирать и что нет. Например: «не отвечай на вопросы про донаты», «охотно отвечай на сообщения про котов».', 'In your own words, what to choose and what not. For example: "never answer questions about donations", "gladly answer messages about cats".')}>
            <TextArea ariaLabel={l('Свои правила выбора', 'Your own rules for choosing')} rows={3} value={b.pickRules} onCommit={(pickRules) => set({ pickRules })} placeholder={l('не отвечай на…', 'never answer…')} />
          </Field>
        </div>
      </Section>

      <Section
        title={l('Готовые ответы', 'Ready answers')}
        description={l('Ответы, написанные тобой. На подходящее сообщение Brackets отправит один из них как есть, не спрашивая нейросеть: это мгновенно и без ошибок.', 'Answers you write yourself. A matching message gets one of them as written, without asking the model: instant, and nothing can go wrong.')}
        aside={
          <Button variant="outline" size="sm" onClick={() => quick([...b.quick, newQuickReply(crypto.randomUUID())])}>
            <Plus size={14} aria-hidden />
            {l('Добавить', 'Add')}
          </Button>
        }
      >
        {b.quick.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong p-4 text-[0.9rem] text-text-2">
            {l('Пока ни одного. Например: на «привет», «хай» отвечать «привет, {name})» или «хай)».', 'None yet. For example: answer "hi", "hello" with "hi {name})" or "hey)".')}{' '}
            <button
              type="button"
              className="text-petal underline-offset-2 hover:underline"
              onClick={() => quick([{ ...newQuickReply(crypto.randomUUID()), words: l('привет|хай|здарова|ку', 'hi|hello|hey|yo').split('|'), replies: l('привет, {name})|хай)', 'hi {name})|hey)').split('|') }])}
            >
              {l('Добавить этот', 'Add this one')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {b.quick.map((q) => (
              <QuickCard key={q.id} q={q} l={l} onChange={(next) => quick(b.quick.map((x) => (x.id === q.id ? next : x)))} onRemove={() => quick(b.quick.filter((x) => x.id !== q.id))} />
            ))}
          </div>
        )}
      </Section>

      <Section title={l('Когда чат кипит', 'When the chat floods')} description={l('Рейд, розыгрыш, эпичный момент: сотни сообщений в минуту, и одна реплика в них тонет или выглядит невпопад.', 'A raid, a giveaway, a big moment: hundreds of messages a minute, where a single line drowns or looks out of place.')}>
        <Field
          label={l('Что делать', 'What to do')}
          hint={
            b.flood === 'keep'
              ? l('Отвечать как обычно.', 'Answer as usual.')
              : b.flood === 'slower'
                ? l('Паузы между ответами вдвое длиннее, пока чат не успокоится.', 'Pauses between replies are twice as long until the chat calms down.')
                : l('Не отвечать, пока чат не успокоится. Он считается спокойным через 20 секунд ниже порога.', 'Do not answer until the chat calms down. It counts as calm after 20 seconds below the line.')
          }
        >
          <Segmented
            label={l('Что делать', 'What to do')}
            value={b.flood}
            options={[
              { value: 'keep', label: l('Ничего', 'Nothing') },
              { value: 'slower', label: l('Отвечать реже', 'Answer less often') },
              { value: 'quiet', label: l('Переждать', 'Wait it out') }
            ]}
            onChange={(flood) => set({ flood })}
          />
        </Field>
        {b.flood !== 'keep' && (
          <Slider label={l('Чат кипит, когда сообщений в минуту больше', 'The chat floods above this many messages a minute')} hint={l('Считается и за минуту, и за последние 15 секунд: так рейд замечается сразу.', 'Counted over a minute and over the last 15 seconds, so a raid is noticed at once.')} value={b.floodPerMin} min={20} max={600} step={10} onChange={(floodPerMin) => set({ floodPerMin })} />
        )}
        {b.flood === 'quiet' && <Switch checked={b.floodMentions} onChange={(floodMentions) => set({ floodMentions })} label={l('Всё равно отвечать, когда обращаются ко мне', 'Still answer when someone talks to me')} />}
        <Slider label={l('Не отвечать, когда чат повторяет одно и то же', 'Skip a line the chat keeps repeating')} hint={l('Чат повторяет одно и то же («+», «67», копипаста): отвечать на это незачем.', 'The chat is repeating one line ("+", "67", a copypasta): there is nothing to answer.')} value={b.chantRepeats} min={0} max={8} onChange={(chantRepeats) => set({ chantRepeats })} format={(v) => (v === 0 ? l('не пропускать', 'never skip') : l(`от ${v + 1} копий`, `from ${v + 1} copies`))} />
        <Switch checked={b.skipSpam} onChange={(skipSpam) => set({ skipSpam })} label={l('Пропускать капс и флуд', 'Skip shouting and flooding')} description={l('Сообщения почти целиком заглавными, «аааааааа», одно слово много раз. Эмоуты вроде KEKW капсом не считаются.', 'Messages almost all in capitals, "aaaaaaaa", one word many times. Emotes such as KEKW do not count as capitals.')} />
      </Section>

      <Section title={l('Что пропускать', 'What to leave alone')}>
        <Switch checked={b.skipDirected} onChange={(skipDirected) => set({ skipDirected })} label={l('Чужие разговоры', 'Other people’s conversations')} description={l('Сообщения, которые начинаются с @другого_ника, и ответы другим людям.', 'Messages that open with @someone_else, and replies to other people.')} />
        <Switch checked={b.ignoreCommands} onChange={(ignoreCommands) => set({ ignoreCommands })} label={l('Команды', 'Commands')} description={l('Всё, что начинается с «!» или «/».', 'Anything that starts with "!" or "/".')} />
        <Switch checked={b.ignoreLinks} onChange={(ignoreLinks) => set({ ignoreLinks })} label={l('Сообщения со ссылками', 'Messages with links')} />
        <Slider label={l('Самое короткое сообщение, на которое стоит отвечать', 'The shortest message worth answering')} value={b.minChars} min={1} max={20} onChange={(minChars) => set({ minChars })} format={(v) => l(`${v} букв`, `${v} letters`)} />
        <Slider label={l('Самое длинное сообщение, на которое стоит отвечать', 'The longest message worth answering')} hint={l('Простыни текста редко ждут короткой реплики в ответ.', 'A wall of text rarely wants a one-line answer.')} value={b.maxMsgChars} min={0} max={500} step={10} onChange={(maxMsgChars) => set({ maxMsgChars })} format={(v) => (v === 0 ? l('без ограничения', 'no limit') : l(`${v} символов`, `${v} characters`))} />
      </Section>
    </Page>
  )
}

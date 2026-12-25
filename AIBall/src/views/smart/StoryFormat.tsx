/** Where the episode tells its story (before the race, in the break room, both, or nowhere) and its opening title. */
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';
import { DEFAULT_TITLE, TITLE_MAX, type EpisodeFormat } from '../../smart/types';
import { BREAK_ROOM, BREAK_SECONDS } from '../../smart/engine/breakTiming';

export function Option({ on, disabled, title, help, onChange }: { on: boolean; disabled?: boolean; title: string; help: string; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`flex min-w-[13rem] flex-1 items-start gap-3 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
        on ? 'border-violet-400/50 bg-violet-500/15' : 'border-white/10 bg-black/20 hover:bg-white/5'
      }`}
    >
      <span className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 ${on ? 'justify-end bg-violet-500' : 'justify-start bg-white/20'}`}>
        <span className="h-4 w-4 rounded-full bg-white" />
      </span>
      <span>
        <span className="block text-sm font-semibold text-white">{title}</span>
        <span className="block text-xs text-zinc-400">{help}</span>
      </span>
    </button>
  );
}

export function StoryFormat({ value, locked = false, onChange }: { value: EpisodeFormat; locked?: boolean; onChange: (patch: Partial<EpisodeFormat>) => void }) {
  const [text, setText] = useState(value.titleText);
  useEffect(() => setText(value.titleText), [value.titleText]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Option
          on={value.startStory}
          disabled={locked}
          title="Story at the start"
          help="The conversation before the countdown. Off: the race starts at once."
          onChange={(startStory) => onChange({ startStory })}
        />
        <Option
          on={value.midStory}
          disabled={locked}
          title="Story in the middle"
          help={`A black hole takes everybody to the break room for ${BREAK_ROOM} s, then the race goes on (+${BREAK_SECONDS} s).`}
          onChange={(midStory) => onChange({ midStory })}
        />
        <Option
          on={value.quickPace !== false}
          disabled={locked}
          title="Quick pace"
          help="Quiet stretches play faster, the rules show at the start and the final calculation is shorter."
          onChange={(quickPace) => onChange({ quickPace })}
        />
        <Option on={value.title} title="Opening title" help="Text over the first 2 seconds of the video." onChange={(title) => onChange({ title })} />
      </div>
      {value.title && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input min-w-[16rem] flex-1"
            aria-label="Opening title text"
            value={text}
            maxLength={TITLE_MAX}
            placeholder={DEFAULT_TITLE}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && text !== value.titleText && onChange({ titleText: text })}
          />
          <Button disabled={text === value.titleText} variant={text === value.titleText ? 'secondary' : 'primary'} onClick={() => onChange({ titleText: text })}>
            Save title
          </Button>
          {value.titleText !== DEFAULT_TITLE && (
            <Button variant="ghost" onClick={() => onChange({ titleText: DEFAULT_TITLE })}>
              Default
            </Button>
          )}
        </div>
      )}
      {!value.startStory && !value.midStory && <p className="text-xs text-amber-300">The story is not told in this video: only the race, its comments and the ending.</p>}
      {locked && <p className="text-xs text-zinc-500">The race is simulated with this story placement. Regenerate the race to change it; the title can still change.</p>}
    </div>
  );
}

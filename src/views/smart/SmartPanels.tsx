/** Smart Power Grid: history overview, episode list, character profiles and settings. */
import { useState } from 'react';
import { Button } from '../../components/ui';
import { Card, fmtBytes, fmtDuration } from '../common';
import { smartApi, smartVideoUrl, type SmartOverview } from '../../export/smartApi';
import { CHAR_KEYS, STORY_CATEGORY_LABEL, type CharacterProfile, type CharKey, type Pet, type Relative, type SmartSettings } from '../../smart/types';
import { useJobStore } from '../../store/useJobStore';
import { CharAvatar } from './SmartLayout';

export const CHAR_COLOR: Record<CharKey, string> = { rex: '#ff4d5e', carlos: '#3d8bff', robin: '#3ddc84', joye: '#ffd23f' };

export function Name({ k, profiles }: { k: CharKey; profiles: SmartOverview['profiles'] }) {
  return (
    <span className="font-semibold" style={{ color: CHAR_COLOR[k] }}>
      {profiles[k]?.name ?? k}
    </span>
  );
}

const notifyErr = (e: unknown) => useJobStore.getState().notify('error', (e as Error).message);

// ---- history overview -------------------------------------------------------------------------------------------

export function HistoryOverview({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const P = ov.profiles;
  const s = ov.stats;
  const prev = ov.previous;
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <Card title="Race history">
      <div className="grid gap-4 text-sm md:grid-cols-2">
        <div className="space-y-1.5">
          <div className="text-zinc-400">
            Episodes made: <b className="text-zinc-100">{ov.episodeCount}</b> · next: <b className="text-zinc-100">#{ov.nextEpisode}</b>
          </div>
          {prev ? (
            <>
              <div>
                Previous winner (episode {prev.number}):{' '}
                {prev.winners.map((w, i) => (
                  <span key={w}>
                    {i > 0 && ' & '}
                    <Name k={w} profiles={P} />
                  </span>
                ))}
              </div>
              <div className="text-zinc-400">
                Power ranking:{' '}
                {prev.powerRanking.map((r) => (
                  <span key={r.who} className="mr-2">
                    #{r.rank} <Name k={r.who} profiles={P} /> {r.power.toLocaleString('en-US')}
                  </span>
                ))}
              </div>
              <div className="text-zinc-400">
                Finished first on the track: {prev.firstFinisher ? <Name k={prev.firstFinisher} profiles={P} /> : '—'}{' '}
                <span className="text-zinc-500">(physical order: {prev.finishOrder.map((k) => P[k].name).join(' → ')})</span>
              </div>
            </>
          ) : (
            <div className="text-zinc-400">No episodes yet: the first one is a season opener.</div>
          )}
          {s.highest && (
            <div className="text-zinc-400">
              Highest power ever: <Name k={s.highest.who} profiles={P} /> {s.highest.power.toLocaleString('en-US')} (episode {s.highest.episode})
            </div>
          )}
          {s.milestones.length > 0 && <div className="text-zinc-400">Milestones: {s.milestones.slice(-4).join(' · ')}</div>}
        </div>
        <div>
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr>
                <th className="py-1">Character</th>
                <th>Wins</th>
                <th>Streak</th>
                <th>Podiums</th>
                <th>Avg power</th>
                <th>Best</th>
              </tr>
            </thead>
            <tbody>
              {CHAR_KEYS.map((k) => {
                const c = s.chars[k];
                return (
                  <tr key={k} className="border-t border-white/5">
                    <td className="py-1">
                      <Name k={k} profiles={P} />
                    </td>
                    <td>{c.wins}</td>
                    <td>{c.winStreak ? `${c.winStreak} W` : c.lossStreak ? `${c.lossStreak} L` : '—'}</td>
                    <td>{c.podiums}</td>
                    <td>{c.averagePower.toLocaleString('en-US')}</td>
                    <td>{c.highestPower.toLocaleString('en-US')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {s.last5.length > 0 && (
            <div className="mt-2 text-xs text-zinc-400">
              Last {s.last5.length}:{' '}
              {s.last5.map((e) => (
                <span key={e.number} className="mr-2">
                  #{e.number} {e.winners.map((w) => P[w].name).join(' & ')}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-sm">
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-amber-300">Pending cliffhanger</div>
        {ov.pendingCliffhanger ? (
          edit === null ? (
            <div className="flex items-start gap-2">
              <div className="flex-1">
                “{ov.pendingCliffhanger.text}” <span className="text-xs text-zinc-500">({ov.pendingCliffhanger.status})</span>
              </div>
              {ov.pendingCliffhanger.status === 'pending' && (
                <Button variant="ghost" onClick={() => setEdit(ov.pendingCliffhanger!.text)}>
                  Edit
                </Button>
              )}
            </div>
          ) : (
            <div className="flex gap-2">
              <input className="input flex-1" value={edit} maxLength={110} onChange={(e) => setEdit(e.target.value)} />
              <Button
                variant="primary"
                onClick={() =>
                  void smartApi
                    .editCliffhanger(ov.pendingCliffhanger!.id, edit)
                    .then(() => {
                      setEdit(null);
                      onChange();
                    })
                    .catch(notifyErr)
                }
              >
                Save
              </Button>
              <Button variant="ghost" onClick={() => setEdit(null)}>
                Cancel
              </Button>
            </div>
          )
        ) : (
          <div className="text-zinc-500">None: the next story is chosen from the history.</div>
        )}
      </div>
    </Card>
  );
}

// ---- episode list -------------------------------------------------------------------------------------------------

export function EpisodeList({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const P = ov.profiles;
  const uploads = useJobStore((s) => s.uploads);
  if (!ov.episodes.length) return null;
  return (
    <Card title={`Episodes (${ov.episodes.length})`} actions={<span className="text-xs text-zinc-500">History is kept even when a video file is removed.</span>}>
      <div className="max-h-96 overflow-y-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-1">#</th>
              <th>Title</th>
              <th>Story</th>
              <th>Winner</th>
              <th>Video</th>
              <th>Drive</th>
            </tr>
          </thead>
          <tbody>
            {ov.episodes.map((e) => {
              const up = e.drive.jobId ? uploads[e.drive.jobId] : undefined;
              return (
                <tr key={e.id} className="border-t border-white/5 align-top">
                  <td className="py-1.5 pr-2 font-mono text-xs text-zinc-400">{e.number}</td>
                  <td className="pr-2">
                    <div className="line-clamp-1">{e.title}</div>
                    <div className="text-xs text-zinc-500">Next: {e.cliffhanger}</div>
                  </td>
                  <td className="pr-2 text-xs text-zinc-400">{STORY_CATEGORY_LABEL[e.category]}</td>
                  <td className="pr-2">
                    {e.winners.map((w) => (
                      <Name key={w} k={w} profiles={P} />
                    ))}
                  </td>
                  <td className="pr-2 text-xs">
                    {e.videoDeleted ? (
                      <span className="text-zinc-500">removed (retention)</span>
                    ) : (
                      <a className="text-violet-300 underline" href={smartVideoUrl(e.id, true)}>
                        {fmtDuration(e.videoSeconds)} · {fmtBytes(e.videoBytes)}
                      </a>
                    )}
                  </td>
                  <td className="text-xs">
                    {e.drive.status === 'done' ? (
                      <a className="text-emerald-300 underline" href={e.drive.link} target="_blank" rel="noreferrer">
                        on Drive
                      </a>
                    ) : e.drive.status === 'uploading' ? (
                      <span className="text-violet-300">uploading {up ? `${Math.round((up.bytesSent / Math.max(1, up.totalBytes)) * 100)}%` : ''}</span>
                    ) : !e.videoDeleted ? (
                      <button
                        className="text-zinc-300 underline disabled:opacity-40"
                        disabled={!ov.driveConnected}
                        title={ov.driveConnected ? 'Upload to Google Drive' : 'Connect Google Drive in Settings first'}
                        onClick={() => void smartApi.upload(e.id).then(onChange).catch(notifyErr)}
                      >
                        {e.drive.status === 'error' ? 'retry upload' : 'upload'}
                      </button>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ---- profiles -----------------------------------------------------------------------------------------------------

const listText = (a: string[]) => a.join(', ');
const textList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export function ProfileEditor({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const [who, setWho] = useState<CharKey>('rex');
  const [draft, setDraft] = useState<CharacterProfile | null>(null);
  const p = draft && draft.id === who ? draft : ov.profiles[who];
  const set = (patch: Partial<CharacterProfile>) => setDraft({ ...p, ...patch });
  const dirty = !!draft && draft.id === who;
  const rel = (field: 'family' | 'friends', list: Relative[]) => (
    <div className="space-y-1">
      {list.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input
            className="input w-28"
            placeholder="role (sister…)"
            value={r.role}
            onChange={(e) => set({ [field]: list.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })}
          />
          <input
            className="input flex-1"
            placeholder="name"
            value={r.name}
            onChange={(e) => set({ [field]: list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
          />
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input type="checkbox" checked={r.enabled} onChange={(e) => set({ [field]: list.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} /> in stories
          </label>
          <button className="text-zinc-500 hover:text-rose-300" onClick={() => set({ [field]: list.filter((_, j) => j !== i) })} aria-label="Remove">
            ✕
          </button>
        </div>
      ))}
      <button className="text-xs text-violet-300 underline" onClick={() => set({ [field]: [...list, { role: field === 'friends' ? 'friend' : '', name: '', enabled: true }] })}>
        + add
      </button>
    </div>
  );
  const pets = (list: Pet[]) => (
    <div className="space-y-1">
      {list.map((x, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input className="input w-24" placeholder="kind" value={x.kind} onChange={(e) => set({ pets: list.map((y, j) => (j === i ? { ...y, kind: e.target.value } : y)) })} />
          <input className="input flex-1" placeholder="name" value={x.name} onChange={(e) => set({ pets: list.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} />
          <label className="flex items-center gap-1 text-xs text-zinc-400">
            <input type="checkbox" checked={x.enabled} onChange={(e) => set({ pets: list.map((y, j) => (j === i ? { ...y, enabled: e.target.checked } : y)) })} /> in stories
          </label>
          <button className="text-zinc-500 hover:text-rose-300" onClick={() => set({ pets: list.filter((_, j) => j !== i) })} aria-label="Remove">
            ✕
          </button>
        </div>
      ))}
      <button className="text-xs text-violet-300 underline" onClick={() => set({ pets: [...list, { kind: 'cat', name: '', enabled: true }] })}>
        + add pet
      </button>
    </div>
  );
  const field = (label: string, el: React.ReactNode, wide = false) =>
    wide ? (
      <div className="rounded-lg border border-white/5 bg-black/10 p-3 text-xs text-zinc-400 md:col-span-2">
        <span className="mb-1.5 block font-semibold uppercase tracking-wide text-zinc-500">{label}</span>
        {el}
      </div>
    ) : (
      <label className="block text-xs text-zinc-400">
        <span className="mb-0.5 block">{label}</span>
        {el}
      </label>
    );
  return (
    <Card
      title="Characters"
      actions={
        <div className="flex gap-1">
          {CHAR_KEYS.map((k) => (
            <button
              key={k}
              onClick={() => {
                setWho(k);
                setDraft(null);
              }}
              className={`flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-3 text-xs font-semibold ring-1 ${who === k ? 'bg-white/10 ring-white/20' : 'ring-transparent hover:bg-white/5'}`}
              style={{ color: CHAR_COLOR[k] }}
            >
              <CharAvatar k={k} size={28} />
              {ov.profiles[k].name}
            </button>
          ))}
        </div>
      }
    >
      <div className="mb-2 text-xs text-zinc-500">
        {p.appearance} · {p.background}. Family, pets and birthdays are fictional and editable; a person or pet marked off is never mentioned.
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {field('Name', <input className="input w-full" value={p.name} maxLength={24} onChange={(e) => set({ name: e.target.value })} />)}
        {field('Birthday (MM-DD)', <input className="input w-full" value={p.birthday} placeholder="07-04" onChange={(e) => set({ birthday: e.target.value })} />)}
        {field('Personality traits', <input className="input w-full" value={listText(p.traits)} onChange={(e) => set({ traits: textList(e.target.value) })} />)}
        {field('Speaking style', <input className="input w-full" value={p.speakingStyle} onChange={(e) => set({ speakingStyle: e.target.value })} />)}
        {field('Strengths', <input className="input w-full" value={listText(p.strengths)} onChange={(e) => set({ strengths: textList(e.target.value) })} />)}
        {field('Weaknesses', <input className="input w-full" value={listText(p.weaknesses)} onChange={(e) => set({ weaknesses: textList(e.target.value) })} />)}
        {field('Interests', <input className="input w-full" value={listText(p.interests)} onChange={(e) => set({ interests: textList(e.target.value) })} />)}
        {field('Hobbies', <input className="input w-full" value={listText(p.hobbies)} onChange={(e) => set({ hobbies: textList(e.target.value) })} />)}
        {field('Favourite food', <input className="input w-full" value={p.favouriteFood} onChange={(e) => set({ favouriteFood: e.target.value })} />)}
        {field('Goals', <input className="input w-full" value={listText(p.goals)} onChange={(e) => set({ goals: textList(e.target.value) })} />)}
        {field('Accessories', <input className="input w-full" value={listText(p.accessories)} onChange={(e) => set({ accessories: textList(e.target.value) })} />)}
        {field('Fears', <input className="input w-full" value={listText(p.fears ?? [])} onChange={(e) => set({ fears: textList(e.target.value) })} />)}
        {field('Habits', <input className="input w-full" value={listText(p.habits ?? [])} onChange={(e) => set({ habits: textList(e.target.value) })} />)}
        {field('Emotional behaviour', <input className="input w-full" value={p.emotionalBehaviour ?? ''} onChange={(e) => set({ emotionalBehaviour: e.target.value })} />)}
        {field('Family', rel('family', p.family), true)}
        {field('Friends', rel('friends', p.friends), true)}
        {field('Pets', pets(p.pets), true)}
        {field(
          'Rivals',
          <div className="flex gap-3">
            {CHAR_KEYS.filter((k) => k !== who).map((k) => (
              <label key={k} className="flex items-center gap-1">
                <input type="checkbox" checked={p.rivals.includes(k)} onChange={(e) => set({ rivals: e.target.checked ? [...p.rivals, k] : p.rivals.filter((r) => r !== k) })} />
                <span style={{ color: CHAR_COLOR[k] }}>{ov.profiles[k].name}</span>
              </label>
            ))}
          </div>,
          true,
        )}
        {field(
          'Catchphrase lines',
          <label className="flex items-center gap-1.5 text-zinc-300">
            <input
              type="checkbox"
              checked={p.dialogueCategories.includes('signature')}
              onChange={(e) =>
                set({ dialogueCategories: e.target.checked ? [...new Set([...p.dialogueCategories, 'signature'])] : p.dialogueCategories.filter((c) => c !== 'signature') })
              }
            />
            Use signature lines (short nods to famous catchphrases)
          </label>,
          true,
        )}
      </div>
      <CharacterMemorySummary ov={ov} who={who} />
      <div className="mt-3 flex gap-2">
        <Button
          variant="primary"
          disabled={!dirty}
          onClick={() =>
            void smartApi
              .updateProfile(who, p)
              .then(() => {
                setDraft(null);
                onChange();
              })
              .catch(notifyErr)
          }
        >
          Save {p.name}
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setDraft(null)}>
            Discard changes
          </Button>
        )}
        <div className="flex-1" />
        <Button
          variant="ghost"
          onClick={() => {
            if (window.confirm(`Reset ${p.name} to the default profile? Story history is kept.`))
              void smartApi
                .resetProfile(who)
                .then(() => {
                  setDraft(null);
                  onChange();
                })
                .catch(notifyErr);
          }}
        >
          Reset to default
        </Button>
      </div>
    </Card>
  );
}

/** the character's memories, open promises, arcs and running jokes (read-only; managed in the Character Universe) */
function CharacterMemorySummary({ ov, who }: { ov: SmartOverview; who: CharKey }) {
  const m = ov.memory;
  const mems = m.memories
    .filter((x) => x.character === who && x.status !== 'disabled' && x.status !== 'archived')
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 6);
  const proms = m.promises.filter((x) => x.character === who && (x.status === 'pending' || x.status === 'in-progress'));
  const arcs = m.arcs.filter((x) => (x.character === who || x.supporting.includes(who)) && x.status === 'active');
  const jokes = m.jokes.filter((x) => x.owner === who && x.active);
  if (!mems.length && !proms.length && !arcs.length && !jokes.length) return null;
  return (
    <div className="mt-3 space-y-0.5 rounded-md border border-white/5 bg-white/[0.02] p-2 text-xs text-zinc-400">
      {mems.length > 0 && <div>Remembers: {mems.map((x) => x.title).join(' · ')}</div>}
      {proms.length > 0 && <div>Promises: {proms.map((x) => `${x.what} for ${x.recipient}`).join(' · ')}</div>}
      {arcs.length > 0 && <div>Story arcs: {arcs.map((x) => x.title).join(' · ')}</div>}
      {jokes.length > 0 && <div>Running jokes: {jokes.map((x) => x.title).join(' · ')}</div>}
    </div>
  );
}

// ---- settings -----------------------------------------------------------------------------------------------------

const WEIGHT_LABEL: Record<keyof SmartSettings['weights'], string> = {
  cliffhanger: 'Cliffhanger continuation',
  milestone: 'Milestones',
  special: 'Birthdays / scheduled',
  rivalry: 'Rivalries / streaks',
  recent: 'Recent results',
  personal: 'Personal events',
  comedy: 'Comedy',
  promise: 'Promises',
  arc: 'Story arcs',
  memory: 'Memory callbacks',
  relationship: 'Relationships',
  joke: 'Running jokes',
};

export function SmartSettingsPanel({ ov, onChange }: { ov: SmartOverview; onChange: () => void }) {
  const [s, setS] = useState<SmartSettings | null>(null);
  const cur = s ?? ov.settings;
  const num = (label: string, key: 'retention' | 'dialogueCooldown' | 'eventCooldown' | 'cliffCooldown', help: string) => (
    <label className="block text-xs text-zinc-400" title={help}>
      <span className="mb-0.5 block">{label}</span>
      <input type="number" className="input w-24" value={cur[key]} min={key === 'retention' ? 1 : 0} onChange={(e) => setS({ ...cur, [key]: Number(e.target.value) })} />
    </label>
  );
  return (
    <Card title="Smart settings">
      <div className="flex flex-wrap gap-4">
        {num('Videos kept locally', 'retention', 'After a new video is validated, the oldest Smart video file beyond this many is deleted (history is kept).')}
        {num('Line repeat window (episodes)', 'dialogueCooldown', 'The same exact line does not return within this many episodes.')}
        {num('Personal event cooldown', 'eventCooldown', 'The same personal event does not return within this many episodes.')}
        {num('Cliffhanger cooldown', 'cliffCooldown', 'The same cliffhanger question does not return within this many episodes.')}
        <label className="block text-xs text-zinc-400">
          <span className="mb-0.5 block">Aspect</span>
          <select className="input" value={cur.aspect} onChange={(e) => setS({ ...cur, aspect: e.target.value as SmartSettings['aspect'] })}>
            <option value="9:16">9:16 (Shorts)</option>
            <option value="16:9">16:9</option>
            <option value="1:1">1:1</option>
          </select>
        </label>
      </div>
      <div className="mt-3 text-xs font-semibold text-zinc-400">Story priority weights</div>
      <div className="mt-1 grid grid-cols-2 gap-2 md:grid-cols-4">
        {(Object.keys(WEIGHT_LABEL) as Array<keyof SmartSettings['weights']>).map((k) => (
          <label key={k} className="block text-xs text-zinc-400">
            <span className="mb-0.5 block">{WEIGHT_LABEL[k]}</span>
            <input
              type="number"
              className="input w-24"
              min={0}
              value={cur.weights[k]}
              onChange={(e) => setS({ ...cur, weights: { ...cur.weights, [k]: Number(e.target.value) } })}
            />
          </label>
        ))}
      </div>
      <div className="mt-3">
        <Button
          variant="primary"
          disabled={!s}
          onClick={() =>
            void smartApi
              .updateSettings(cur)
              .then(() => {
                setS(null);
                onChange();
              })
              .catch(notifyErr)
          }
        >
          Save settings
        </Button>
      </div>
    </Card>
  );
}

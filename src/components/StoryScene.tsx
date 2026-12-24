import React, { useEffect, useState } from 'react';
import { useBack } from '../utils/backStack';
import { PEOPLE, Speaker, StoryLine } from '../data/story';
import { playUiSound } from '../engine/AudioEngine';
import { HorseProfile } from '../types/game';
import { portraitOf } from './horsePortraits';
import { Person, preloadPeople } from './StoryPeople';

interface StorySceneProps {
  title: string;
  lines: StoryLine[];
  horse?: HorseProfile;
  rival?: HorseProfile;
  masterVolume: number;
  onDone: () => void;
  /** Where the phone's back button leads from the first line; without it the scene just ends. */
  onBack?: () => void;
}

/** A conversation, one line at a time. A touch anywhere moves it on. */
export const StoryScene: React.FC<StorySceneProps> = ({ title, lines, horse, rival, masterVolume, onDone, onBack }) => {
  const [at, setAt] = useState(0);
  const [who, text] = lines[at];
  useEffect(preloadPeople, []);
  const talker: Record<Speaker, { name: string; role: string }> = {
    ...PEOPLE,
    at: { name: horse?.name ?? '', role: 'Senin atın' },
    rakip: { name: rival?.name ?? '', role: 'Rakip' },
  };
  const next = () => {
    playUiSound('tab', masterVolume, false);
    if (at + 1 < lines.length) setAt(at + 1);
    else onDone();
  };
  useBack(true, () => {
    playUiSound('back', masterVolume, false);
    if (at > 0) setAt(at - 1);
    else (onBack ?? onDone)();
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); next(); }
      else if (e.code === 'Escape') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const said = text.replaceAll('{at}', horse?.name ?? 'Atımız').replaceAll('{rakip}', rival?.name ?? 'Rakibimiz');
  const right = who === 'nevzat' || who === 'rakip';

  return (
    <div className="ss" role="dialog" aria-label={title} onClick={next}>
      <header>
        <b>{title}</b>
        <button type="button" onClick={(e) => { e.stopPropagation(); playUiSound('back', masterVolume, false); onDone(); }}>Geç</button>
      </header>
      <div key={who} className={`ss-who ${right ? 'right' : ''} ${who === 'at' || who === 'rakip' ? 'horse' : ''}`}>
        {who === 'at' || who === 'rakip'
          ? <img src={portraitOf((who === 'at' ? horse : rival)?.id ?? '')} alt="" />
          : <Person who={who} />}
      </div>
      <section aria-live="polite">
        <h2>{talker[who].name}<small>{talker[who].role}</small></h2>
        <p key={at}>{said}</p>
        <footer>
          <span aria-hidden="true">{lines.map((_, i) => <i key={i} className={i <= at ? 'on' : ''} />)}</span>
          <button type="button" className="clay-btn-amber clay-press" onClick={(e) => { e.stopPropagation(); next(); }}>{at + 1 < lines.length ? 'Devam' : 'Tamam'}</button>
        </footer>
      </section>
    </div>
  );
};

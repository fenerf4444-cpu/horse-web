/** Dev-only: every story speaker in turn, `?who=cemal|elif|nevzat|riza|defne`. */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import '../../src/components/careerScreen.css';
import { StoryScene } from '../../src/components/StoryScene';
import { Speaker } from '../../src/data/story';

const who = (new URLSearchParams(location.search).get('who') ?? 'cemal') as Speaker;
createRoot(document.getElementById('root')!).render(
  <div className="cs-dusk" style={{ position: 'fixed', inset: 0 }}>
    <StoryScene title="Dedenin ahırı" lines={[[who, 'Bu ahırda çok at gördüm. Sabırlı ol, tempoyu tut, gerisi kendiliğinden gelir.'], [who, 'Hadi bakalım.']]} masterVolume={0} onDone={() => {}} />
  </div>
);

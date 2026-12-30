import React from 'react';
import type { LaunchQuality, RidingSkills } from '../types/game';

const LAUNCH: Record<LaunchQuality, string> = {
  perfect: 'Son atak tam zamanındaydı.', good: 'Son atak zamanlaman iyiydi.', early: 'Son atağa erken kalktın.', late: 'Son atağa geç kalktın.',
};
const ROWS = [['place', 'Yer tutma'], ['tempo', 'Tempo'], ['move', 'Hamle zamanı'], ['breath', 'Nefes ritmi']] as const;

/** What the rider did well and badly, apart from how good the horse was. */
export const RidingSkillsCard: React.FC<{ skills: RidingSkills }> = ({ skills }) => (
  <section className="prz-card">
    <h2>Binicilik puanın: {skills.overall}</h2>
    {ROWS.map(([key, label]) => (
      <div key={key} style={{ marginTop: 10 }}>
        <p style={{ display: 'flex', justifyContent: 'space-between', margin: '0 0 4px' }}><span>{label}</span><b>{skills[key]}</b></p>
        <div className="prz-bar"><i style={{ width: `${skills[key]}%` }} /></div>
      </div>
    ))}
    <p>{skills.launch ? LAUNCH[skills.launch] : 'Son düzlükte atağa kalkmadın.'} {skills.breathWon >= 0.1 ? `Halkayla ata ${skills.breathWon.toLocaleString('tr-TR')} nefes kazandırdın.` : 'Halkaya zamanında dokunursan ata nefes kazandırırsın.'}</p>
  </section>
);

import React from 'react';
import { Speaker } from '../data/story';
import cemal from '../assets/people/cemal.webp';
import elif from '../assets/people/elif.webp';
import defne from '../assets/people/defne.webp';
import nevzat from '../assets/people/nevzat.webp';
import riza from '../assets/people/riza.webp';

/** Rendered by tools/models/people.py. */
const PORTRAITS = { cemal, elif, nevzat, riza, defne };

export const Person: React.FC<{ who: Exclude<Speaker, 'at' | 'rakip'> }> = ({ who }) => (
  <img src={PORTRAITS[who]} width={900} height={864} alt="" draggable={false} />
);

/** Loads the faces ahead of the first line so nobody pops in late. */
export function preloadPeople() {
  for (const src of Object.values(PORTRAITS)) new Image().src = src;
}

/**
 * Every horse and person in the game carries this mark after the name, from the roster and from the live programme alike.
 * To change or drop it, or to put other names in their place, change it here.
 */
const MARK = 'x';

export function marked(name: string): string {
  const bare = name.trim();
  return !bare || bare.endsWith(MARK) ? bare : bare + MARK;
}

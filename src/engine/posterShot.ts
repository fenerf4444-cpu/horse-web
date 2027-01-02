/**
 * The picture for the rider's poster, taken in the last race as their own horse galloped out past the stands.
 * It lives only as long as the game is open: the posters are made from it, the saved game has no room for it.
 */
let shot: string | null = null;

export const posterShot = {
  get: () => shot,
  set: (url: string | null) => {
    shot = url;
  },
};
/** Drawn upright for a story; a post shows the middle of it. */
export const POSTER_SIZE = [1080, 1920] as const;

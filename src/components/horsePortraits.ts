const PORTRAITS = import.meta.glob<string>('../assets/horses/*.webp', { eager: true, query: '?url', import: 'default' });
export const portraitOf = (id: string) => PORTRAITS[`../assets/horses/${id}.webp`];

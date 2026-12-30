import { openLink } from './_paylasim/link';

export const onRequestGet = ({ request }: { request: Request }) => openLink('laf', request);

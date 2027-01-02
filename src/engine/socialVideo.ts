/** Packing that moves nothing for this long has died on the phone. */
const STALLED_MS = 9000;
/** Nobody waits longer than this for a film that is already there. */
const PATIENCE_MS = 45_000;

/**
 * A browser writes its recordings in pieces, with the index scattered through the file, no length at the front and often with
 * Opus sound. Players do not mind, but Instagram, TikTok, WhatsApp and X turn such a file away. This packs it again the way
 * they want it: one plain MP4, H.264 picture and AAC sound, the index first.
 *
 * Picture and sound that are in the right form already are copied as they are, which takes a moment. Naming a bitrate for them
 * would make the library encode the whole film anew, minutes of work for a phone.
 */
export async function toSocialVideo(film: Blob, onProgress: (done: number) => void = () => {}): Promise<Blob> {
  const m = await import('mediabunny');
  const input = new m.Input({ source: new m.BlobSource(film), formats: [m.MP4, m.WEBM] });
  let watch = 0;
  try {
    const [picture, sound] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()];
    if (sound && sound.codec !== 'aac' && !(await m.canEncodeAudio('aac').catch(() => false))) {
      (await import('@mediabunny/aac-encoder')).registerAacEncoder();
    }
    const target = new m.BufferTarget();
    const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const job = await m.Conversion.init({
      input,
      output,
      video: picture?.codec === 'avc' ? { codec: 'avc' } : { codec: 'avc', bitrate: 8_000_000 },
      audio: sound?.codec === 'aac' ? { codec: 'aac' } : { codec: 'aac', bitrate: 192_000, sampleRate: 48_000, numberOfChannels: 2 },
    });
    // A film that lost its picture or its sound on the way is no film
    if (!job.isValid || job.discardedTracks.length > 0) throw new Error(`Cannot pack the film: ${job.discardedTracks.map((t) => t.reason).join(', ')}`);
    const begun = performance.now();
    let moved = begun;
    job.onProgress = (p) => {
      moved = performance.now();
      onProgress(p);
    };
    const died = new Promise<never>((_, reject) => {
      watch = window.setInterval(() => {
        const now = performance.now();
        if (now - moved < STALLED_MS && now - begun < PATIENCE_MS) return;
        window.clearInterval(watch);
        void job.cancel().catch(() => {});
        reject(new Error('Packing the film took too long'));
      }, 500);
    });
    await Promise.race([job.execute(), died]);
    if (!target.buffer) throw new Error('The packed film is empty');
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    window.clearInterval(watch);
    input.dispose();
  }
}

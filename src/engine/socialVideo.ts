import type { Input } from 'mediabunny';

/**
 * A browser writes its recordings in pieces, with the index scattered through the file, no length at the front and often with
 * Opus sound. Players do not mind, but Instagram, TikTok, WhatsApp and X turn such a file away. This packs it again the way
 * they want it: one plain MP4, H.264 picture and AAC sound, the index first. The picture is only encoded anew where it has to be.
 */
export async function toSocialVideo(film: Blob): Promise<Blob> {
  const m = await import('mediabunny');
  const input = new m.Input({ source: new m.BlobSource(film), formats: [m.MP4, m.WEBM] });
  try {
    const sound = await input.getPrimaryAudioTrack();
    if (sound && sound.codec !== 'aac' && !(await m.canEncodeAudio('aac').catch(() => false))) {
      (await import('@mediabunny/aac-encoder')).registerAacEncoder();
    }
    const target = new m.BufferTarget();
    const output = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const job = await m.Conversion.init({
      input,
      output,
      video: { codec: 'avc', bitrate: 10_000_000 },
      audio: { codec: 'aac', bitrate: 192_000, sampleRate: 48_000, numberOfChannels: 2 },
    });
    // A film that lost its picture or its sound on the way is no film
    if (!job.isValid || job.discardedTracks.length > 0) throw new Error(`Cannot pack the film: ${job.discardedTracks.map((t) => t.reason).join(', ')}`);
    await job.execute();
    if (!target.buffer) throw new Error('The packed film is empty');
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    (input as Input).dispose();
  }
}

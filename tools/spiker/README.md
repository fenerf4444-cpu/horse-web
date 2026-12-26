# The race caller's voice

The caller in `src/engine/announcer` puts his sentences together from recorded clips at the moment they are due.
The clips are made here and packed into `public/spiker`:

| Pack | Holds |
| --- | --- |
| `tr`, `en`, `ku` | phrases and saddle numbers of one language |
| `tr-names`, `en-names` | the horses of the game's own roster; Kurdish shares the Turkish ones, it is the same speaker |

Horses of the live races change every day. `.github/workflows/spiker.yml` runs twice a day, speaks the names of today's
and tomorrow's programme and keeps them on the branch `spiker-names`. The game fetches them from there; a horse without
a clip is called by its number.

## Making the clips again

After a change to `phrases.ts` or to the roster:

```sh
pip install voxcpm faster-whisper soundfile librosa
for l in tr en ku; do
  npx tsx tools/spiker/jobs.ts $l > /tmp/$l.json
  KURMANJI=/path/to/Anadil_Kurmanji_TTS python tools/spiker/generate.py speak $l /tmp/$l.json /tmp/clips/$l
  python tools/spiker/generate.py pack /tmp/clips/$l public/spiker/$l words
done
for l in tr en; do python tools/spiker/generate.py pack /tmp/clips/$l public/spiker/$l-names names; done
```

A clip that is already there is kept, so delete the wav of a phrase whose words have changed.
`heard.tsv` in each folder lists what a speech recogniser understood. No recogniser checks the Kurdish clips here.

## Voices and licences

- [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2), Apache-2.0: speaks Turkish and English.
- [Anadil Kurmanji TTS](https://huggingface.co/Anadilorg/Anadil_Kurmanji_TTS), MIT: teaches it Kurmanji.
- `ref/tr.mp3` and `ref/en.mp3` are the two speakers. VoxCPM2 made them up from a description; they copy no real person.

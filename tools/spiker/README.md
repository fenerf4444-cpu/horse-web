# The race caller's voice

The caller in `src/engine/announcer` speaks whole recorded sentences; nothing is spliced together inside one, except that a
horse is presented as "stall number" and then its name. `phrases.ts` holds every sentence with its tone: `calm`, `warm` or `hot`.

`public/spiker/<lang>/` holds the packs of one language, each a `.pak`: the length of an index, the index as JSON, then the mp3s.

| Pack | Holds |
| --- | --- |
| `phrases` | everything that names no horse |
| one per saddle number | the calls with that number |
| one per horse of the game's roster | its full name and the calls with it |

`said.json` keeps the words and the tone of every recording, so only what is new or has changed is recorded.
`heard-*.tsv` lists what a speech recogniser understood. No recogniser checks the Kurdish clips.

Horses of the live races change every day. `.github/workflows/spiker.yml` speaks the names of today's and tomorrow's
programme and keeps them on the branch `spiker-names`. The game fetches them from there; a horse without a recording is
called by its number. The workflow runs on a schedule only from the main branch.

## Recording after a change to `phrases.ts` or the roster

Write the languages (`tr`, `en`, `ku`) into `record.txt` and push it to a `claude/` branch. `.github/workflows/voices.yml` records
in twenty machines side by side and commits the packs to the same branch. By hand:

```sh
pip install voxcpm faster-whisper soundfile
bun tools/spiker/jobs.ts public/spiker 1 /tmp/jobs
python tools/spiker/generate.py speak tr /tmp/jobs/0.tr.json /tmp/clips/tr
python tools/spiker/generate.py pack /tmp/clips public/spiker
```

Kurdish needs `KURMANJI=/path/to/Anadil_Kurmanji_TTS`.

## Voices and licences

- [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2), Apache-2.0: speaks Turkish and English.
- [Anadil Kurmanji TTS](https://huggingface.co/Anadilorg/Anadil_Kurmanji_TTS), MIT: teaches it Kurmanji.
- `ref/tr.mp3` and `ref/en.mp3` are the two speakers. VoxCPM2 made them up from a description; they copy no real person.

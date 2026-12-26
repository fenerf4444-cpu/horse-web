"""Speaks the race caller's clips with VoxCPM2 (Apache-2.0) and packs them for the game.

  python generate.py speak  LANG jobs.json OUTDIR     one wav per clip; what is already there is kept
  python generate.py pack   OUTDIR TARGET words|names TARGET.bin (mp3 clips end to end) and TARGET.json (where each one is)
  python generate.py files  OUTDIR jobs.json TARGETDIR one mp3 per spoken clip, named as the job says

BUDGET, in seconds, stops speaking after that long; the rest is left for another day.
Needs: voxcpm, faster-whisper, soundfile, ffmpeg. Every clip is written down again by a speech recogniser and
spoken anew, with another seed, while the words do not come back. See README.md for the voices and their licences.
"""
import functools, json, os, re, subprocess, sys, tempfile, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path

HERE = Path(__file__).parent
VOX = os.environ.get('VOXCPM', 'openbmb/VoxCPM2')
KURMANJI = os.environ.get('KURMANJI', '')  # folder of Anadilorg/Anadil_Kurmanji_TTS, for LANG ku
WHISPER = os.environ.get('WHISPER', 'large-v3-turbo')
BUDGET = float(os.environ.get('BUDGET', 'inf'))
TRIES = int(os.environ.get('TRIES', '6'))
# How well the words must come back. Names are not in a recogniser's dictionary.
ENOUGH = {'phrase': 0.9, 'number': 0.94, 'name': 0.6}
STYLE = {
    'calm': 'calm television sports commentator, natural, warm',
    'hot': 'television sports commentator, tense and excited, quick, not shouting',
}
# How far above the pitch of the reference voice a clip may lie: a broadcaster, not a market crier
PITCH = {'calm': 1.4, 'hot': 1.8}
NUMBERS = {
    'tr': 'bir iki üç dört beş altı yedi sekiz dokuz on'.split(),
    'en': 'one two three four five six seven eight nine ten'.split(),
}


def letters(text, lang):
    """Only what was said, with digits read out."""
    text = re.sub(r'(?<=\d)[.,](?=\d{3})', '', text.lower().replace('i̇', 'i'))
    if lang in NUMBERS:
        ones, whole = NUMBERS[lang], {}
        if lang == 'tr':
            whole = {'20': 'yirmi', '100': 'yüz', '1000': 'bin', '200': 'iki yüz', '400': 'dört yüz', '600': 'altı yüz', **{str(10 + i): 'on ' + ones[i - 1] for i in range(1, 10)}, **{str(20 + i): 'yirmi ' + ones[i - 1] for i in range(1, 5)}}
        else:
            teens = 'eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split()
            whole = {**{str(11 + i): w for i, w in enumerate(teens)}, **{str(20 + i): 'twenty ' + ones[i - 1] for i in range(1, 5)}, '100': 'hundred', '200': 'two hundred', '400': 'four hundred', '600': 'six hundred', '1000': 'one thousand'}
        whole |= {str(i + 1): w for i, w in enumerate(ones)}
        text = re.sub(r'\d+', lambda m: whole.get(m[0], m[0]), text)
    text = unicodedata.normalize('NFD', text)
    return ''.join(c for c in text if c.isalnum())


def pitch(wav, sr):
    import librosa, numpy as np
    y = librosa.resample(wav, orig_sr=sr, target_sr=16000) if sr != 16000 else wav
    f0, loud = librosa.yin(y, fmin=60, fmax=500, sr=16000), librosa.feature.rms(y=y)[0]
    n = min(len(f0), len(loud))
    return float(np.median(f0[:n][loud[:n] > loud.max() * 0.25]))


def trimmed(wav, sr):
    import numpy as np
    step = sr // 100
    loud = np.array([np.sqrt(np.mean(wav[i:i + step] ** 2)) for i in range(0, max(step, len(wav) - step), step)])
    on = np.where(loud > max(loud.max() * 0.03, 1e-4))[0]
    if len(on) == 0:
        return wav[:0]
    out = wav[max(0, (on[0] - 2) * step):(on[-1] + 5) * step].copy()
    fade = min(len(out) // 4, sr // 80)
    out[:fade // 2] *= np.linspace(0, 1, fade // 2)
    out[-fade:] *= np.linspace(1, 0, fade)
    return out


def speak(lang, jobs, out):
    import numpy as np, soundfile as sf, torch, warnings
    warnings.filterwarnings('ignore')
    if not hasattr(torch.jit, 'script'):  # gone from recent torch, still a decorator in voxcpm
        torch.jit.script = lambda f=None, **_: f
    from voxcpm import VoxCPM
    from faster_whisper import WhisperModel
    import librosa

    todo = [j for j in jobs if not (out / file_of(j['key'])).exists()]
    print(f'{len(todo)} of {len(jobs)} clips to speak', flush=True)
    if not todo:
        return
    extra = {}
    if lang == 'ku':
        from voxcpm.model.voxcpm import LoRAConfig
        cfg = json.load(open(f'{KURMANJI}/lora_config.json'))['lora_config']
        extra = dict(lora_config=LoRAConfig(**{k: v for k, v in cfg.items() if k in LoRAConfig.model_fields}), lora_weights_path=f'{KURMANJI}/lora_weights.safetensors')
    model = VoxCPM.from_pretrained(VOX, load_denoiser=False, optimize=False, device=os.environ.get('DEVICE', 'cpu'), **extra)
    # The speaker is the same every time; listening to him once is enough
    model.tts_model._encode_wav = functools.lru_cache(model.tts_model._encode_wav)
    sr = model.tts_model.sample_rate
    # No recogniser here knows Kurmanji; those clips are only checked for length
    hears = None if lang == 'ku' else WhisperModel(WHISPER, device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4)
    voice = str(HERE / 'ref' / f"{'en' if lang == 'en' else 'tr'}.mp3")
    speaker = pitch(librosa.load(voice, sr=16000)[0], 16000)
    log = open(out / 'heard.tsv', 'a')
    began = time.time()
    for job in todo:
        if time.time() - began > BUDGET:
            print('out of time', flush=True)
            break
        want = letters(job['text'], lang)
        best = None
        for seed in range(1, TRIES + 1):
            torch.manual_seed(seed)
            np.random.seed(seed)
            text = job['text'] if job['text'][-1] in '.!?,' else job['text'] + ('!' if job['tone'] == 'hot' else '.')
            with torch.inference_mode():
                wav = np.asarray(model.generate(text=f"({STYLE[job['tone']]}){text}", reference_wav_path=voice, cfg_value=2.0, inference_timesteps=10)).squeeze()
            wav = trimmed(wav, sr)
            seconds = len(wav) / sr
            usual = 0.25 + len(want) * 0.065
            fits = 0.45 * usual < seconds < 2.1 * usual + 0.2
            heard, score = '', 1.0
            if hears and seconds > 0.1:
                y = np.pad(librosa.resample(wav, orig_sr=sr, target_sr=16000), (4800, 8000))
                heard = ' '.join(s.text for s in hears.transcribe(y, language=lang, beam_size=5)[0])
                score = SequenceMatcher(None, want, letters(heard, lang)).ratio()
            if not fits:
                score -= 0.5
            if seconds > 0.1:
                score -= max(0, pitch(wav, sr) / speaker - PITCH[job['tone']])
            if best is None or score > best[0]:
                best = (score, wav, heard, seconds, seed)
            if score >= ENOUGH[job['kind']]:
                break
        score, wav, heard, seconds, seed = best
        # A name nobody would recognise is worse than none: that horse goes by its number
        if job['kind'] != 'name' or score >= 0.35:
            sf.write(out / file_of(job['key']), wav, sr)
        line = f"{job['key']}\t{score:.2f}\t{seconds:.2f}s\tseed {seed}\t{job['text']}\t{heard.strip()}"
        print(line, file=log, flush=True)
        print(f'{time.time() - began:.0f}s {line}', flush=True)


def file_of(key):
    return key.replace('@', '_') + '.wav'


def coded(path):
    with tempfile.TemporaryDirectory() as tmp:
        mp3 = f'{tmp}/a.mp3'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-af',
                        'highpass=f=75,acompressor=threshold=-20dB:ratio=3:attack=4:release=70:makeup=2,dynaudnorm=f=250:g=5:p=0.9:m=12,alimiter=limit=0.93',
                        '-ar', '32000', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', '5', '-write_xing', '1', mp3], check=True)
        return Path(mp3).read_bytes()


def pack(folder, target, what):
    clips = [p for p in sorted(folder.glob('*.wav')) if (p.name[0] == '_') == (what == 'names')]
    import soundfile as sf
    with ThreadPoolExecutor() as pool:
        data = list(pool.map(coded, clips))
    index, at = {}, 0
    for path, bytes_ in zip(clips, data):
        key = path.stem.replace('_', '@') if path.stem[0] == '_' else path.stem
        index[key] = [at, len(bytes_), round(sf.info(path).duration, 2)]
        at += len(bytes_)
    Path(f'{target}.bin').write_bytes(b''.join(data))
    Path(f'{target}.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')))
    print(f'{len(index)} clips, {at / 1e6:.2f} MB')


if __name__ == '__main__':
    if sys.argv[1] == 'speak':
        target = Path(sys.argv[4])
        target.mkdir(parents=True, exist_ok=True)
        speak(sys.argv[2], json.load(open(sys.argv[3])), target)
    elif sys.argv[1] == 'files':
        target = Path(sys.argv[4])
        target.mkdir(parents=True, exist_ok=True)
        for job in json.load(open(sys.argv[3])):
            wav = Path(sys.argv[2]) / file_of(job['key'])
            if wav.exists():
                (target / job['file']).write_bytes(coded(wav))
    else:
        pack(Path(sys.argv[2]), sys.argv[3], sys.argv[4])

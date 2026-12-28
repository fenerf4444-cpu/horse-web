"""Speaks the race caller's sentences with VoxCPM2 (Apache-2.0) and packs them for the game.

  python generate.py speak LANG jobs.json OUTDIR   one wav per clip in OUTDIR/<pack>/; what is already there is kept
  python generate.py pack  FOLDER TARGET           adds FOLDER/<lang>/<pack>/*.wav to TARGET/<lang>/<pack>.pak

BUDGET, in seconds, stops speaking after that long; the rest is left for another day.
Needs: voxcpm, faster-whisper, soundfile, ffmpeg. Every clip is written down again by a speech recogniser and
spoken anew, with another seed, while the words do not come back. See README.md for the voices and their licences.
"""
import functools, json, os, re, struct, subprocess, sys, tempfile, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path

HERE = Path(__file__).parent
VOX = os.environ.get('VOXCPM', 'openbmb/VoxCPM2')
KURMANJI = os.environ.get('KURMANJI', '')  # folder of Anadilorg/Anadil_Kurmanji_TTS, for LANG ku
WHISPER = os.environ.get('WHISPER', 'large-v3-turbo')
BUDGET = float(os.environ.get('BUDGET', 'inf'))
TRIES = int(os.environ.get('TRIES', '6'))
# Half a broadcaster, half a friend on the next seat
STYLE = {
    'calm': 'relaxed television sports commentator chatting to the viewers, warm, smiling, natural conversational rhythm',
    'warm': 'live horse racing commentator, lively, engaged, tension building, natural conversational rhythm',
    'hot': 'horse racing commentator at the finish, thrilled, breathless, voice rising with passion',
}
# How far above the pitch of the reference voice a clip may lie: carried away, but not shrieking
PITCH = {'calm': 1.35, 'warm': 1.7, 'hot': 2.2}
NUMBERS = {
    'tr': ('bir iki üç dört beş altı yedi sekiz dokuz on,on bir,on iki,on üç,on dört,on beş,on altı,on yedi,on sekiz,on dokuz,yirmi', 'yüz', 'bin'),
    'en': ('one two three four five six seven eight nine ten,eleven,twelve,thirteen,fourteen,fifteen,sixteen,seventeen,eighteen,nineteen,twenty', 'hundred', 'thousand'),
}


def in_words(lang, n):
    small, hundred, thousand = NUMBERS[lang]
    first, *rest = small.split(',')
    small = first.split() + rest
    many = lambda k, unit: unit if lang == 'tr' and k == 1 else f'{small[k - 1]} {unit}'
    parts = [many(n // 1000, thousand)] if 1000 <= n < 10000 else []
    parts += [many(n % 1000 // 100, hundred)] if n % 1000 >= 100 else []
    parts += [small[n % 100 - 1]] if 0 < n % 100 <= 20 else []
    return ' '.join(parts)


def letters(text, lang):
    """Only what was said, with digits read out."""
    text = re.sub(r'(?<=\d)[.,](?=\d{3})', '', text.lower().replace('i̇', 'i'))
    if lang in NUMBERS:
        text = re.sub(r'\d+', lambda m: in_words(lang, int(m[0])), text)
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
    import voxcpm.model.voxcpm2 as vox2
    # Half the machines GitHub hands out only imitate bfloat16, many times slower than plain floats
    if not re.search('avx512_bf16|amx_bf16', Path('/proc/cpuinfo').read_text()) or os.environ.get('FLOAT32'):
        vox2.pick_runtime_dtype = lambda device, wanted: 'float32'
    import librosa

    todo = [j for j in jobs if not file_of(out, j).exists()]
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
    # No recogniser here knows Kurmanji; those clips are only checked for length and pitch
    hears = None if lang == 'ku' else WhisperModel(WHISPER, device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4)
    voice = str(HERE / 'ref' / f"{'en' if lang == 'en' else 'tr'}.mp3")
    speaker = pitch(librosa.load(voice, sr=16000)[0], 16000)
    log = open(out / 'heard.tsv', 'a')
    began = time.time()
    last = None
    for job in todo:
        # A horse is spoken to the end: one that has a pack is not asked for again
        if time.time() - began > BUDGET and not (job['pack'] == last and last.startswith('h-')):
            print('out of time', flush=True)
            break
        last = job['pack']
        want = letters(job['text'], lang)
        best = None
        for seed in range(1, TRIES + 1):
            torch.manual_seed(seed)
            np.random.seed(seed)
            with torch.inference_mode():
                wav = np.asarray(model.generate(text=f"({STYLE[job['tone']]}){job['text']}", reference_wav_path=voice, cfg_value=2.0, inference_timesteps=10)).squeeze()
            wav = trimmed(wav, sr)
            seconds = len(wav) / sr
            usual = 0.25 + len(want) * 0.065
            fits = 0.45 * usual < seconds < 1.9 * usual + 0.3
            heard, score = '', 1.0
            if hears and seconds > 0.1:
                y = np.pad(librosa.resample(wav, orig_sr=sr, target_sr=16000), (4800, 8000))
                # Told what horse to expect, the recogniser spells its name the way we do
                heard = ' '.join(s.text for s in hears.transcribe(y, language=lang, beam_size=5, hotwords=job.get('name'))[0])
                score = SequenceMatcher(None, want, letters(heard, lang)).ratio()
                # Now and then he opens with an "uh" or swallows the first sound; then he has another go
                if letters(heard, lang)[:2] != want[:2]:
                    score -= 0.25
            if not fits:
                score -= 0.5
            if seconds > 0.1:
                score -= max(0, pitch(wav, sr) / speaker - PITCH[job['tone']])
            if best is None or score > best[0]:
                best = (score, wav, heard, seconds, seed)
            if score >= (0.8 if job.get('name') else 0.9):
                break
        score, wav, heard, seconds, seed = best
        # A sentence nobody would understand is worse than none
        if score >= (0.55 if job.get('name') else 0.7):
            path = file_of(out, job)
            path.parent.mkdir(parents=True, exist_ok=True)
            sf.write(path, wav, sr)
            path.with_suffix('.txt').write_text(f"{job['tone']}|{job['text']}")
        line = f"{job['pack']}/{job['key']}\t{score:.2f}\t{seconds:.2f}s\tseed {seed}\t{job['text']}\t{heard.strip()}"
        print(line, file=log, flush=True)
        print(f'{time.time() - began:.0f}s {line}', flush=True)


def file_of(out, job):
    return out / job['pack'] / f"{job['key']}.wav"


def coded(path):
    with tempfile.TemporaryDirectory() as tmp:
        mp3 = f'{tmp}/a.mp3'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-af',
                        'highpass=f=75,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=90:makeup=2,loudnorm=I=-17:TP=-1.5:LRA=9,aresample=24000',
                        '-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '40k', '-write_xing', '1', mp3], check=True)
        return Path(mp3).read_bytes()


def unpacked(path):
    data = path.read_bytes()
    size = struct.unpack('<I', data[:4])[0]
    return {key: data[4 + size + at:4 + size + at + n] for key, (at, n) in json.loads(data[4:4 + size]).items()}


def pack(folder, target):
    """Adds the new clips of LANG folders to the packs in TARGET: uint32 length of the index, index, mp3 clips end to end."""
    notes_file = target / 'said.json'
    notes = json.loads(notes_file.read_text()) if notes_file.exists() else {}
    for lang in sorted(p for p in folder.iterdir() if p.is_dir()):
        for box in sorted(p for p in lang.iterdir() if p.is_dir()):
            wavs = sorted(box.glob('*.wav'))
            with ThreadPoolExecutor() as pool:
                new = dict(zip((w.stem for w in wavs), pool.map(coded, wavs)))
            path = target / lang.name / f'{box.name}.pak'
            clips = (unpacked(path) if path.exists() else {}) | new
            index, at = {}, 0
            for key in sorted(clips):
                index[key] = [at, len(clips[key])]
                at += len(clips[key])
            head = json.dumps(index, separators=(',', ':')).encode()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(struct.pack('<I', len(head)) + head + b''.join(clips[k] for k in sorted(clips)))
            for w in wavs:
                notes[f'{lang.name}/{box.name}/{w.stem}'] = w.with_suffix('.txt').read_text()
            print(f'{path}: {len(new)} new of {len(index)} clips, {at / 1e3:.0f} kB')
    notes_file.write_text(json.dumps(notes, ensure_ascii=False, indent=0, sort_keys=True))


if __name__ == '__main__':
    if sys.argv[1] == 'speak':
        target = Path(sys.argv[4])
        target.mkdir(parents=True, exist_ok=True)
        speak(sys.argv[2], json.load(open(sys.argv[3])), target)
    else:
        pack(Path(sys.argv[2]), Path(sys.argv[3]))

# Model ve çevre dokusu üretim hattı

Oyundaki at, jokey, ağaç, seyirci, çim ve gökyüzü dosyaları bu betiklerle üretilir. Oyunu çalıştırmak için gerekli değildir, çıktılar `src/assets/` altında hazır durur.

```bash
pip install bpy scikit-image libigl trimesh fast-simplification opencv-python-headless matplotlib scipy
cd tools/models
# At ve jokey: src/assets/thoroughbred.bin
for s in legs hd asm jockey tack export; do python3 $s.py; done
# Çevre: src/assets/race/
for s in dl trees crowd turf envpack; do python3 $s.py; done
```

`hd.py` ve `trees.py`, `dl.py` tarafından indirilen dosyaları kullanır; ilk seferde önce `dl.py` çalıştırın. Ara dosyalar `RACE_WORK` klasörüne yazılır (varsayılan `/tmp/race-work`).

- `reference-gallop.glb`: dörtnal zamanlamasının ölçüldüğü referans animasyon (eski `Horse.glb`).
- Gökyüzü, zemin ve ağaç kaynakları: [Poly Haven](https://polyhaven.com), CC0.

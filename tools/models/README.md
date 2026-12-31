# Model ve çevre dokusu üretim hattı

Oyundaki at, jokey, ağaç, seyirci, çim ve gökyüzü dosyaları bu betiklerle üretilir. Oyunu çalıştırmak için gerekli değildir, çıktılar `src/assets/` altında hazır durur.

```bash
pip install bpy scikit-image libigl trimesh fast-simplification opencv-python-headless matplotlib scipy
cd tools/models
# At ve jokey: src/assets/thoroughbred.bin
for s in legs hd asm mouth jockey tack export; do python3 $s.py; done
# Göz kapakları ve başlığın son hali (bitmiş dosyanın üzerinden)
python3 refine.py
# Boyun, sırt ve sağrının son hali (refine.py'den sonra, bitmiş dosyanın üzerinden)
python3 sculpt.py
# Kas, damar ve tüy dokuları: src/assets/race/relief.webp, fur.webp
python3 relief.py
# Hikaye kişileri: src/assets/people/ (--draft hızlı deneme)
python3 people.py
# Çevre: src/assets/race/
for s in dl trees crowd turf envpack; do python3 $s.py; done
python3 storm_sky.py   # fırtına ve gün batımı: aynı bulutlar, iki ışık
```

`hd.py` ve `trees.py`, `dl.py` tarafından indirilen dosyaları kullanır; ilk seferde önce `dl.py` çalıştırın. Ara dosyalar `RACE_WORK` klasörüne yazılır (varsayılan `/tmp/race-work`).

- `reference-gallop.glb`: dörtnal zamanlamasının ölçüldüğü referans animasyon (eski `Horse.glb`).
- Gökyüzü, zemin ve ağaç kaynakları: [Poly Haven](https://polyhaven.com), CC0.
- Jokeyin ve hikaye kişilerinin bedeni, teni, saçı ve giysileri: [MakeHuman](https://static.makehumancommunity.org/about/license.html) çekirdek varlıkları, CC0. `human.py` bunları npm'deki `makehuman-data` paketinden indirir (`npm` gerekir), `rider_pose.py` bedeni yarış oturuşuna getirir.

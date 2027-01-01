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
# Bacaklar: ön kol, but, diz ve kirişler gerçek safkan ölçülerinde (sculpt.py'den sonra)
python3 limbs.py
# Örtü, başlık, kolan, göğüslük ve dizginler deriye oturur, hareket ederken bozulmaz (limbs.py'den sonra)
python3 tack_fit.py
# Jokeyin ince yapısı ve ayağın altına oturan üzengi (tack_fit.py'den sonra)
python3 rider_fit.py
# Kas, damar ve tüy dokuları: src/assets/race/relief.webp, fur.webp
python3 relief.py
# Hikaye kişileri: src/assets/people/ (--draft hızlı deneme)
python3 people.py
# Çevre: src/assets/race/
for s in dl trees turf envpack; do python3 $s.py; done
# Seyirciler: önce Crayon Humans editörü 8090 kapısında açık olmalı
node crowd.cjs /tmp/crowd && python3 crowd.py /tmp/crowd
python3 storm_sky.py   # fırtına ve gün batımı: aynı bulutlar, iki ışık
```

`hd.py` ve `trees.py`, `dl.py` tarafından indirilen dosyaları kullanır; ilk seferde önce `dl.py` çalıştırın. Ara dosyalar `RACE_WORK` klasörüne yazılır (varsayılan `/tmp/race-work`).

- `reference-gallop.glb`: dörtnal zamanlamasının ölçüldüğü referans animasyon (eski `Horse.glb`).
- Gökyüzü, zemin ve ağaç kaynakları: [Poly Haven](https://polyhaven.com), CC0.
- Jokeyin ve hikaye kişilerinin bedeni, teni, saçı ve giysileri: [MakeHuman](https://static.makehumancommunity.org/about/license.html) çekirdek varlıkları, CC0. `human.py` bunları npm'deki `makehuman-data` paketinden indirir (`npm` gerekir), `rider_pose.py` bedeni yarış oturuşuna getirir.
- Seyirciler: [Crayon Humans](https://github.com/hyp3rclaw/crayon-humans), "Made with Crayon Humans by Crayon", CC BY 4.0. Oyunda Ayarlar > Oyun > Hakkında bölümünde anılır, bu satır kaldırılmamalı. Bazı duruşlar Microsoft Rocketbox (MIT, Copyright (c) Microsoft Corporation) ve CMU Graphics Lab hareket kayıtlarından gelir.
- Atın kas kabartması (`sculpt_relief.py`): [1801005 - Ping Pong](https://sketchfab.com/3d-models/1801005-ping-pong-f753ec2a20c24063ac0b9bccd04329b2), Arty Lobster, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Dosya açık lisanslı [Objaverse](https://huggingface.co/datasets/allenai/objaverse) arşivinden iner. Heykelin yalnızca derinin altındaki kabartması alındı, kendi koşan atımıza uyduruldu. Ayarlar > Hakkında bölümünde anılır, bu satır kaldırılmamalı.

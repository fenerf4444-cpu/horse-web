import React from 'react';
import { ChevronRight, Flag, Image as ImageIcon, MapPin, Play, Radio, Settings, ShoppingBag, Timer, Users, Volume2, Warehouse } from 'lucide-react';
import './mainMenu.css';

export type MenuTarget = 'career' | 'hub' | 'online' | 'tjk_live' | 'calendar' | 'stable' | 'gear_shop' | 'gallery' | 'hunt';

interface MainMenuProps {
  horse: string;
  jockey: string;
  xp: number;
  /** A career is under way. */
  resume: boolean;
  stages: number;
  onGo: (target: MenuTarget) => void;
  onSettings: () => void;
  /** Given while the browser still waits for a touch before it plays anything. */
  onMusic?: () => void;
}

const MODES: { id: MenuTarget; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: 'hub', label: 'Hızlı Yarış', sub: 'Şehrini seç, koş', icon: <Flag /> },
  { id: 'online', label: 'Online', sub: 'Gerçek rakipler', icon: <Users /> },
  { id: 'tjk_live', label: 'Canlı Yarış', sub: 'Günün programı', icon: <Radio /> },
  { id: 'calendar', label: 'Harita', sub: 'Türkiye pistleri', icon: <MapPin /> },
];

const DOCK: { id: MenuTarget; label: string; icon: React.ReactNode }[] = [
  { id: 'stable', label: 'Ahır', icon: <Warehouse /> },
  { id: 'gear_shop', label: 'Mağaza', icon: <ShoppingBag /> },
  { id: 'gallery', label: 'Galeri', icon: <ImageIcon /> },
  { id: 'hunt', label: 'Rekor Avı', icon: <Timer /> },
];

export const MainMenu: React.FC<MainMenuProps> = ({ horse, jockey, xp, resume, stages, onGo, onSettings, onMusic }) => (
  <div className="mm">
    <header className="mm-top">
      <div className="mm-rider">
        <strong>{horse}</strong>
        <span>{jockey} · {xp.toLocaleString('tr-TR')} XP</span>
      </div>
      {onMusic && (
        <button type="button" className="mm-round" onClick={onMusic} aria-label="Müziği aç"><Volume2 /></button>
      )}
      <button type="button" className="mm-round" onClick={onSettings} aria-label="Ayarlar"><Settings /></button>
    </header>

    <h1 className="mm-logo anim-title-primary">
      <img src="./brand/horsefun.webp" alt="horsefun" />
    </h1>

    <nav className="mm-menu anim-title-actions" aria-label="Ana menü">
      <button type="button" className="mm-main" onClick={() => onGo('career')}>
        <i><Play fill="currentColor" /></i>
        <span>
          <strong>{resume ? 'Kariyere Devam' : 'Kariyere Başla'}</strong>
          <small>Türkiye Pist Şampiyonası, {stages} etap</small>
        </span>
        <ChevronRight />
      </button>
      <div className="mm-modes">
        {MODES.map((m) => (
          <button key={m.id} type="button" onClick={() => onGo(m.id)}>
            {m.icon}
            <span><strong>{m.label}</strong><small>{m.sub}</small></span>
          </button>
        ))}
      </div>
      <div className="mm-dock">
        {DOCK.map((d) => (
          <button key={d.id} type="button" onClick={() => onGo(d.id)}>{d.icon}{d.label}</button>
        ))}
      </div>
    </nav>
  </div>
);

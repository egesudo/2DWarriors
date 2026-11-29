import { useEffect, useMemo, useRef } from 'react';
import { Map as MapIcon } from 'lucide-react';
import { MiniMapData, MissionId } from '../game/types';

interface MiniMapProps {
  data: MiniMapData;
  missionId: MissionId;
  visible: boolean;
  onToggle: () => void;
}

type LegendGlyph =
  | 'player'
  | 'hostile'
  | 'boss'
  | 'terminal'
  | 'relay'
  | 'protect'
  | 'exfil'
  | 'pickup';

interface LegendItem {
  key: string;
  glyph: LegendGlyph;
  label: string;
  textColor: string;
}

const CANVAS_W = 184;
const CANVAS_H = 132;

function deriveLegendItems(missionId: MissionId, data: MiniMapData): LegendItem[] {
  const items: LegendItem[] = [
    { key: 'you', glyph: 'player', label: 'You', textColor: 'text-emerald-400' },
  ];

  const hasBoss = data.enemies.some((e) => e.type === 'boss');

  if (hasBoss) {
    items.push({
      key: 'boss',
      glyph: 'boss',
      label: missionId === 'iron_extraction' ? 'Commander' : 'Boss',
      textColor: 'text-amber-300',
    });
  }

  if (missionId === 'depot_breach') {
    const defendingUplink = data.objectives.some((o) => o.protectActive);
    if (defendingUplink) {
      items.push({
        key: 'uplink',
        glyph: 'protect',
        label: 'Uplink (Defend)',
        textColor: 'text-emerald-300',
      });
    } else {
      const remainingTerms = data.objectives.filter(
        (o) => o.kind === 'terminal' && !o.completed
      ).length;
      items.push({
        key: 'terminals',
        glyph: 'terminal',
        label: `Terminals: ${remainingTerms}`,
        textColor: 'text-amber-400',
      });
    }
  } else if (missionId === 'radar_blackout') {
    const remainingRelays = data.objectives.filter(
      (o) => o.kind === 'relay' && !o.completed
    ).length;
    items.push({
      key: 'relays',
      glyph: 'relay',
      label: `Relays: ${remainingRelays}`,
      textColor: 'text-red-400',
    });
  } else if (missionId === 'iron_extraction') {
    const remainingCores = data.objectives.filter(
      (o) => o.kind === 'demo_charge' && !o.completed
    ).length;
    const exfilNode = data.objectives.find((o) => o.kind === 'extraction');
    if (remainingCores > 0) {
      items.push({
        key: 'demo',
        glyph: 'terminal',
        label: `Demo Cores: ${remainingCores}`,
        textColor: 'text-amber-400',
      });
    } else if (exfilNode?.active) {
      items.push({
        key: 'exfil',
        glyph: 'exfil',
        label: 'Exfil Pad',
        textColor: 'text-emerald-400',
      });
    }
  } else if (missionId === 'convoy_bastion') {
    items.push({
      key: 'core',
      glyph: 'protect',
      label: 'Gen Core',
      textColor: 'text-emerald-300',
    });
  }

  if (data.pickups.length > 0) {
    items.push({
      key: 'pickups',
      glyph: 'pickup',
      label: `Supplies: ${data.pickups.length}`,
      textColor: 'text-sky-300',
    });
  }

  return items;
}

function LegendIcon({ glyph }: { glyph: LegendGlyph }) {
  switch (glyph) {
    case 'player':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <polygon points="9,5 2,1.5 3.6,5 2,8.5" fill="#34d399" />
        </svg>
      );
    case 'hostile':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <circle cx="5" cy="5" r="3" fill="#ef4444" />
        </svg>
      );
    case 'boss':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <polygon points="5,1 9,5 5,9 1,5" fill="#ef4444" stroke="#fbbf24" strokeWidth="1.3" />
        </svg>
      );
    case 'terminal':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="6" height="6" fill="#f59e0b" />
        </svg>
      );
    case 'relay':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <polygon points="5,1.5 8.5,5 5,8.5 1.5,5" fill="#ef4444" />
        </svg>
      );
    case 'protect':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <circle cx="5" cy="5" r="3.2" fill="#10b981" stroke="#ecfdf5" strokeWidth="1.2" />
        </svg>
      );
    case 'exfil':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <circle cx="5" cy="5" r="3.4" fill="none" stroke="#10b981" strokeWidth="1.8" />
        </svg>
      );
    case 'pickup':
      return (
        <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
          <rect x="2.5" y="2.5" width="5" height="5" fill="#38bdf8" />
        </svg>
      );
  }
}

export function MiniMap({ data, missionId, visible, onToggle }: MiniMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const legendItems = useMemo(
    () => deriveLegendItems(missionId, data),
    [missionId, data]
  );

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(CANVAS_W * dpr);
    const targetH = Math.floor(CANVAS_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.fillStyle = '#0d1217';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const pad = 6;
    const availW = CANVAS_W - pad * 2;
    const availH = CANVAS_H - pad * 2;
    const scale = Math.min(availW / data.mapWidth, availH / data.mapHeight);
    const drawW = data.mapWidth * scale;
    const drawH = data.mapHeight * scale;
    const offsetX = (CANVAS_W - drawW) * 0.5;
    const offsetY = (CANVAS_H - drawH) * 0.5;

    const toX = (wx: number) => offsetX + wx * scale;
    const toY = (wy: number) => offsetY + wy * scale;

    const themeBgMap: Record<string, string> = {
      industrial: '#151c24',
      desert: '#2a2117',
      urban: '#141921',
      forest: '#142016',
      proving_ground: '#171f27',
    };

    ctx.fillStyle = themeBgMap[data.theme] ?? '#151c24';
    ctx.fillRect(offsetX, offsetY, drawW, drawH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX, offsetY, drawW, drawH);

    for (const z of data.floorZones) {
      if (z.kind === 'road') ctx.fillStyle = '#0f141a';
      else if (z.kind === 'helipad') ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
      else if (z.kind === 'building') ctx.fillStyle = '#222b36';
      else if (z.kind === 'sand') ctx.fillStyle = '#362a1d';
      else if (z.kind === 'dune') ctx.fillStyle = '#403222';
      else if (z.kind === 'dirt_track') ctx.fillStyle = '#282118';
      else if (z.kind === 'ruined_floor') ctx.fillStyle = '#212730';
      else if (z.kind === 'grass_clearing') ctx.fillStyle = '#1b2b1d';
      else if (z.kind === 'range_lane') ctx.fillStyle = '#1e2731';
      else ctx.fillStyle = '#1c242e';
      ctx.fillRect(toX(z.x), toY(z.y), z.w * scale, z.h * scale);
    }

    for (const obs of data.obstacles) {
      if (obs.kind === 'tree') {
        const tx = toX(obs.x + obs.w * 0.5);
        const ty = toY(obs.y + obs.h * 0.5);
        ctx.fillStyle = 'rgba(34, 84, 46, 0.85)';
        ctx.beginPath();
        ctx.arc(tx, ty, Math.max(1.8, obs.w * scale * 0.9), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (obs.kind === 'fuel_barrel') {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.78)';
      } else if (obs.kind === 'wood_crate' || obs.kind === 'fallen_log') {
        ctx.fillStyle = 'rgba(160, 108, 52, 0.78)';
      } else if (obs.kind === 'sandbag') {
        ctx.fillStyle = 'rgba(140, 124, 96, 0.75)';
      } else if (obs.kind === 'desert_rock') {
        ctx.fillStyle = '#755a41';
      } else if (obs.kind === 'forest_rock') {
        ctx.fillStyle = '#4c5761';
      } else if (obs.kind === 'rubble') {
        ctx.fillStyle = '#525c67';
      } else if (obs.kind === 'vehicle_wreck') {
        ctx.fillStyle = '#64748b';
      } else if (obs.kind === 'machinery') {
        ctx.fillStyle = 'rgba(217, 155, 67, 0.65)';
      } else {
        ctx.fillStyle = '#475569';
      }
      ctx.fillRect(
        toX(obs.x),
        toY(obs.y),
        Math.max(1.5, obs.w * scale),
        Math.max(1.5, obs.h * scale)
      );
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, drawW, drawH);
    ctx.clip();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      toX(data.cameraView.x),
      toY(data.cameraView.y),
      data.cameraView.width * scale,
      data.cameraView.height * scale
    );

    const px = toX(data.player.x);
    const py = toY(data.player.y);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(px, py, data.radarRadius * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    for (const hz of data.hazards ?? []) {
      const hx = toX(hz.x);
      const hy = toY(hz.y);
      if (hz.kind === 'sand_pit') {
        ctx.strokeStyle = 'rgba(214, 179, 132, 0.48)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.arc(hx, hy, Math.max(3, hz.radius * scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (hz.kind === 'steam_vent') {
        ctx.fillStyle =
          hz.phase === 'active'
            ? '#e2e8f0'
            : hz.phase === 'warning'
            ? '#f59e0b'
            : 'rgba(148, 163, 184, 0.5)';
        ctx.beginPath();
        ctx.arc(hx, hy, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.kind === 'power_line') {
        ctx.strokeStyle =
          hz.phase === 'active'
            ? '#7dd3fc'
            : hz.phase === 'warning'
            ? '#38bdf8'
            : 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = hz.phase === 'active' ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(toX(hz.x2 ?? hz.x), toY(hz.y2 ?? hz.y));
        ctx.stroke();
      } else if (hz.kind === 'tripwire') {
        if (hz.phase !== 'active') continue;
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(toX(hz.x2 ?? hz.x), toY(hz.y2 ?? hz.y));
        ctx.stroke();
      } else if (hz.kind === 'shock_mine') {
        if (hz.phase !== 'active' && hz.phase !== 'warning') continue;
        ctx.fillStyle = hz.phase === 'warning' ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(hx, hy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const pk of data.pickups) {
      ctx.fillStyle =
        pk.kind === 'medkit'
          ? '#10b981'
          : pk.kind === 'armor'
          ? '#38bdf8'
          : '#f59e0b';
      ctx.fillRect(toX(pk.x) - 1.5, toY(pk.y) - 1.5, 3, 3);
    }

    for (const obj of data.objectives) {
      const ox = toX(obj.x);
      const oy = toY(obj.y);

      if (obj.kind === 'extraction') {
        ctx.strokeStyle = obj.active ? '#10b981' : '#64748b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ox, oy, 5, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }

      if (obj.kind === 'protect_core' || obj.protectActive) {
        ctx.fillStyle = '#10b981';
        ctx.strokeStyle = '#ecfdf5';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ox, oy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        continue;
      }

      if (obj.completed) continue;

      if (obj.kind === 'relay') {
        ctx.fillStyle = '#ef4444';
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3, -3, 6, 6);
        ctx.restore();
      } else {
        ctx.fillStyle = obj.active ? '#f59e0b' : '#64748b';
        ctx.fillRect(ox - 3, oy - 3, 6, 6);
      }
    }

    for (const fl of data.flares ?? []) {
      const fx = toX(fl.x);
      const fy = toY(fl.y);
      const fr = Math.max(4, fl.radius * scale);
      ctx.fillStyle = 'rgba(251, 113, 133, 0.12)';
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fda4af';
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const en of data.enemies) {
      const ex = toX(en.x);
      const ey = toY(en.y);
      if (en.flareLit) {
        ctx.strokeStyle = 'rgba(253, 164, 175, 0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (en.type === 'boss') {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-4, -4, 8, 8);
        ctx.strokeRect(-4, -4, 8, 8);
        ctx.restore();
      } else if (en.type === 'sniper') {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(ex, ey, 2.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (en.type === 'heavy') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(ex, ey, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(data.player.angle);

    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 18, -0.38, 0.38);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#090d12';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-4, -3.5);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [data, visible]);

  if (!visible) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="pointer-events-auto self-end bg-[#141a21]/90 border border-slate-700/80 hover:border-amber-500 text-slate-300 hover:text-amber-300 rounded-md px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
      >
        <MapIcon className="w-3.5 h-3.5" />
        <span>Show Map [M]</span>
      </button>
    );
  }

  return (
    <div className="bg-[#141a21]/92 border border-slate-700/80 rounded-lg p-2 flex flex-col gap-1.5 self-end w-[202px]">
      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] font-medium">
        <span className="text-slate-300 uppercase tracking-wider font-display">
          Sector Radar
        </span>
        <button
          type="button"
          onClick={onToggle}
          className="pointer-events-auto text-slate-400 hover:text-amber-300 transition-colors font-mono-tabular cursor-pointer whitespace-nowrap"
          title="Toggle Mini-Map (M)"
        >
          Hide [M]
        </button>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: CANVAS_W, height: CANVAS_H }}
        className="block rounded border border-slate-800 mx-auto"
      />

      {/* Context-Sensitive Mission & Stage Legend */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1 px-0.5 pt-0.5 border-t border-slate-800/90 text-[10px] font-mono-tabular">
        {legendItems.map((item) => (
          <div
            key={item.key}
            className={`flex items-center gap-1.5 min-w-0 ${item.textColor}`}
          >
            <LegendIcon glyph={item.glyph} />
            <span className="truncate">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowRight, FiArrowUpRight, FiCheck, FiChevronLeft, FiChevronRight, FiRotateCw } from 'react-icons/fi';
import { PiRuler } from 'react-icons/pi';

import { frontAngle, garmentModel } from '@/lib/garment-models';
import type { createGarmentStage } from '@/lib/garment-stage';
import { GARMENT_CATEGORIES, type CustomerGender, type StandardClothingChoice } from '@/lib/measurement';
import '@/wardrobe.css';

type Category = {
  choice: StandardClothingChoice;
  to: string;
  saved: boolean;
  subtitle?: string;
};

type BrowserProps = {
  items: Category[];
  gender: CustomerGender;
  action: 'View brands' | 'Add measurements';
};

type Stage = ReturnType<typeof createGarmentStage>;
type Turn = { angle: number; immediate: boolean };
const initialTurn: Turn = { angle: frontAngle, immediate: true };

function useModel(url: string | undefined, turn: Turn) {
  const host = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const [status, setStatus] = useState<{ url: string; ready: boolean }>();
  const ready = !!url && status?.url === url && status.ready;

  useEffect(() => () => {
    stage.current?.dispose();
    stage.current = null;
  }, []);

  useEffect(() => {
    const container = host.current;
    setStatus(undefined);
    if (!url || !container) return;
    const controller = new AbortController();
    const { signal } = controller;
    const failed = () => {
      if (!signal.aborted) setStatus({ url, ready: false });
    };

    async function show(modelUrl: string, target: HTMLElement) {
      const { createGarmentStage } = await import('@/lib/garment-stage');
      if (signal.aborted) return;
      const viewer = stage.current ??= createGarmentStage();
      viewer.canvas.addEventListener('webglcontextlost', failed, { signal });
      await viewer.mount(target, modelUrl, signal);
      if (!signal.aborted && !viewer.canvas.getContext('webgl2')?.isContextLost()) {
        setStatus({ url: modelUrl, ready: true });
      }
    }
    void show(url, container).catch(failed);
    return () => {
      controller.abort();
      stage.current?.clear();
    };
  }, [url]);

  useEffect(() => {
    if (ready) stage.current?.turn(turn.angle, !turn.immediate);
  }, [ready, turn]);

  return { host, ready, failed: status?.url === url && status?.ready === false };
}

// Horizontal input spins a garment. Vertical gestures stay with the page, and
// releasing a drag on a link must never open that category.
function useDrag() {
  const start = useRef<{ id: number; x: number; y: number; angle: number } | null>(null);
  const moved = useRef(false);
  function handlers(angle: number, rotate: (turn: Turn) => void) {
    return {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        moved.current = false;
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, angle };
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const origin = start.current;
        if (!origin || origin.id !== event.pointerId) return;
        const distance = event.clientX - origin.x;
        if (!moved.current && (Math.abs(distance) < 6 || Math.abs(distance) < Math.abs(event.clientY - origin.y))) return;
        moved.current = true;
        rotate({ angle: origin.angle + distance * 2 * Math.PI / event.currentTarget.clientWidth, immediate: true });
      },
      onPointerUp() { start.current = null; },
      onPointerCancel() { start.current = null; },
      onLostPointerCapture() { start.current = null; },
    };
  }
  return { handlers, moved };
}

function Saved() {
  return <span className="wardrobe-saved" role="img" aria-label="Saved"><FiCheck aria-hidden="true" /></span>;
}

function Studio({ items, gender, action }: BrowserProps) {
  const [selection, setSelection] = useState<StandardClothingChoice>();
  const current = items.find(item => item.choice === selection) ?? items[0];
  const model = garmentModel(current.choice, gender);
  const [rotation, setRotation] = useState<{ url: string; turn: Turn }>();
  const turn = rotation?.url === model.url ? rotation.turn : initialTurn;
  const rotate = (value: Turn) => setRotation({ url: model.url, turn: value });
  const { host, ready, failed } = useModel(model.url, turn);
  const [guide, setGuide] = useState(true);
  const facing = Math.cos(turn.angle) > .94 || failed;
  const drag = useDrag();
  const timer = useRef<number | undefined>(undefined);
  const cancelHover = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  useEffect(() => cancelHover, [items]);

  function preview(choice: StandardClothingChoice) {
    cancelHover();
    setSelection(choice);
    setRotation(undefined);
  }
  function toggleGuide() {
    if (!facing) rotate(initialTurn);
    setGuide(!facing || !guide);
  }
  const label = GARMENT_CATEGORIES[current.choice];
  const measurement = model.waist ? 'Waist' : gender === 'women' ? 'Bust' : 'Chest';
  return <div className="wardrobe-studio">
    <div className="wardrobe-display">
      <div className="wardrobe-showroom">
        {!failed && <span className="wardrobe-orbit"><FiRotateCw aria-hidden="true" /> 360°</span>}
        <button type="button" className="wardrobe-ruler" aria-label="Measurement guide"
          aria-pressed={guide && facing} onClick={toggleGuide}><PiRuler /></button>
        <div className="wardrobe-figure" role="img" aria-label={guide && facing ? `${label} · ${measurement} guide` : label}
          {...(ready ? drag.handlers(turn.angle, rotate) : {})} data-interactive={ready}>
          <img src={model.poster} alt="" draggable={false} />
          <span ref={host} className="wardrobe-model" data-ready={ready} />
          {guide && facing && <span className="wardrobe-guide" style={{ top: model.top + '%', width: model.width + '%' }}>
            <span>{measurement}</span>
          </span>}
        </div>
        {!failed && <div className="wardrobe-spin">
          <button type="button" aria-label="Rotate left" disabled={!ready}
            onClick={() => rotate({ angle: turn.angle - Math.PI / 3, immediate: false })}><FiChevronLeft /></button>
          <span>{ready ? 'Drag to rotate' : 'Loading 3D…'}</span>
          <button type="button" aria-label="Rotate right" disabled={!ready}
            onClick={() => rotate({ angle: turn.angle + Math.PI / 3, immediate: false })}><FiChevronRight /></button>
        </div>}
      </div>
      <div className="wardrobe-current">
        <h3 aria-live="polite">{label}</h3>
        <Link className="fit-button" to={current.to}>{action} <FiArrowRight /></Link>
      </div>
    </div>
    <div className="wardrobe-rail" role="group" aria-label="Category previews">
      {items.map(item => <div key={item.choice} className="wardrobe-row" data-current={current.choice === item.choice}
        onPointerMove={event => {
          if (event.pointerType !== 'mouse' || current.choice === item.choice || timer.current !== undefined) return;
          timer.current = window.setTimeout(() => preview(item.choice), 180);
        }} onPointerLeave={cancelHover}>
        <button type="button" onClick={() => preview(item.choice)} aria-pressed={current.choice === item.choice}>
          <span className="wardrobe-mini">
            <img src={garmentModel(item.choice, gender).poster} draggable={false} alt="" />
            {item.saved && <Saved />}
          </span>
          <span>{GARMENT_CATEGORIES[item.choice]}{item.subtitle && <small>{item.subtitle}</small>}</span>
        </button>
        <Link to={item.to} aria-label={`${action} for ${GARMENT_CATEGORIES[item.choice]}`}><FiChevronRight /></Link>
      </div>)}
    </div>
  </div>;
}

function MotionGrid({ items, gender, action }: BrowserProps) {
  const [active, setActive] = useState<{ choice: StandardClothingChoice; turn: Turn }>();
  const current = items.find(item => item.choice === active?.choice);
  const { host, ready, failed } = useModel(current && garmentModel(current.choice, gender).url, active?.turn ?? initialTurn);
  const drag = useDrag();
  const preview = (choice: StandardClothingChoice) => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setActive({ choice, turn: { angle: .64, immediate: false } });
    }
  };
  return <div className="wardrobe-grid">
    <p className="wardrobe-hint">
      {!failed && <><FiRotateCw aria-hidden="true" /> Swipe to rotate · </>}Tap to {action.toLowerCase()}
    </p>
    {items.map(({ choice, saved, subtitle, to }) => {
      const model = garmentModel(choice, gender);
      const selected = choice === current?.choice;
      return <Link key={choice} className="wardrobe-tile" to={to} draggable={false}
        onPointerEnter={e => { if (e.pointerType === 'mouse') preview(choice); }}
        onPointerLeave={e => {
          if (selected && e.pointerType === 'mouse' && !e.buttons) setActive({ choice, turn: { ...initialTurn, immediate: false } });
        }}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) preview(choice); }}
        onBlur={() => { if (selected) setActive(undefined); }}
        onClick={event => { if (drag.moved.current && event.detail) event.preventDefault(); }}
        {...drag.handlers(selected && active ? active.turn.angle : frontAngle, turn => setActive({ choice, turn }))}>
        <span className="wardrobe-art" style={{ backgroundImage: `radial-gradient(ellipse at 50% 75%, ${model.tone}, transparent 75%)` }}>
          <span className="wardrobe-figure" data-interactive={selected && ready}>
            <img src={model.poster} draggable={false} alt="" />
            {selected && <span ref={host} className="wardrobe-model" data-ready={ready} />}
          </span>
          {saved && <Saved />}
          {selected && !ready && !failed && <span className="wardrobe-loading" role="status" aria-label="Loading 3D" />}
        </span>
        <span className="wardrobe-label">{GARMENT_CATEGORIES[choice]}<FiArrowUpRight aria-hidden="true" /></span>
        {subtitle && <small>{subtitle}</small>}
      </Link>;
    })}
  </div>;
}

export function CategoryBrowser(props: BrowserProps) {
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 900px)').matches);
  useEffect(() => {
    const query = matchMedia('(max-width: 900px)');
    const resize = () => setMobile(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  if (!props.items.length) return null;
  return mobile ? <MotionGrid {...props} /> : <Studio {...props} />;
}

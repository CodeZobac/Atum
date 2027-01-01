import { useEffect, useRef, useState } from "react";
import {
  faces,
  location,
  periods,
  timeLabel,
  type Sample,
  type Spectrum,
} from "./daylight";
import type { Project } from "./types";

type Props = {
  project: Project;
  blocked: boolean;
  error: string;
  seek: (minute: number, continuing: boolean, spot?: Spectrum) => void;
};
export function Day({ project, blocked, error, seek }: Props) {
  const [samples, set] = useState<Sample[]>([]),
    [progress, report] = useState<number | null>(null),
    [failure, fail] = useState(""),
    [playing, play] = useState(false),
    [speed, pace] = useState(1);
  const worker = useRef<Worker | null>(null),
    cursor = useRef(-1);
  const l = project.light,
    minute = Number(l.time.slice(0, 2)) * 60 + Number(l.time.slice(3));
  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    report(null);
  }
  useEffect(() => () => worker.current?.terminate(), []);
  function scan() {
    fail("");
    report(0);
    try {
      const w = new Worker(new URL("./day.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = w;
      w.onerror = () => {
        fail("Não foi possível calcular o dia.");
        cancel();
      };
      w.onmessage = ({ data }) => {
        if (data.error) {
          fail(data.error);
          cancel();
        } else if (data.samples) {
          set(data.samples);
          cancel();
        } else report(data.progress);
      };
      w.postMessage(project);
    } catch (e) {
      fail(String(e));
      cancel();
    }
  }
  // Backpressure: only advance after the previous WASM frame was accepted.
  useEffect(() => {
    if (error) {
      play(false);
      return;
    }
    if (
      !blocked &&
      cursor.current >= 0 &&
      samples[cursor.current].minute !== minute
    ) {
      cursor.current = -1;
      play(false);
      return;
    }
    if (blocked || !playing) return;
    const timer = setTimeout(() => {
      let next = cursor.current < 0 ? 0 : cursor.current + speed;
      if (next >= samples.length && cursor.current < samples.length - 1)
        next = samples.length - 1;
      while (samples[next]?.skipped) next++;
      if (next >= samples.length) {
        cursor.current = -1;
        play(false);
        return;
      }
      seek(samples[next].minute, cursor.current >= 0);
      cursor.current = next;
    }, 90);
    return () => clearTimeout(timer);
  }, [playing, blocked, error, speed, samples, minute, seek]);
  const events = periods(samples);
  function jump(n: number, spot?: Spectrum) {
    play(false);
    cursor.current = -1;
    seek(n, false, spot);
  }
  return (
    <div className="day">
      <h3>Dia solar</h3>
      <p className="hint">
        {l.date} · {l.zone} · intervalos de 5 min
      </p>
      <p className="hint">
        {l.latitude}°, {l.longitude}° · orientação{" "}
        {Number(l.bearing).toFixed(1)}° · sala 6 × 4 × 4,1 m
      </p>
      {!samples.length &&
        (progress === null ? (
          <button disabled={blocked || !l.count} onClick={scan}>
            Analisar o dia inteiro
          </button>
        ) : (
          <button onClick={cancel}>
            Cancelar · {Math.round(progress * 100)}%
          </button>
        ))}
      {failure && <p className="clearance">{failure}</p>}
      {samples.length > 0 && (
        <>
          <div
            className="sunTrack"
            aria-label="Dia solar: dourado indica luz direta e cores indicam dispersão"
          >
            {samples.map((s) => (
              <i
                key={s.minute}
                className={s.spots.length ? "rainbow" : s.sun ? "lit" : ""}
              />
            ))}
            <b style={{ left: `${minute / 14.4}%` }} />
          </div>
          <div className="ticks">
            {["00", "06", "12", "18", "24"].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          <div className="row">
            <button
              disabled={!playing && blocked}
              onClick={() => play(!playing)}
            >
              {playing
                ? "Pausa"
                : cursor.current < 0
                  ? "Reproduzir dia"
                  : "Continuar"}
            </button>
            <button
              disabled={blocked}
              onClick={() => jump(samples.find((s) => !s.skipped)?.minute ?? 0)}
            >
              Início
            </button>
            <select
              aria-label="Passo da reprodução"
              value={speed}
              onChange={(e) => pace(+e.target.value)}
            >
              <option value={1}>5 min</option>
              <option value={3}>15 min</option>
              <option value={6}>30 min</option>
            </select>
          </div>
          <p className="hint">
            {playing ? "A reproduzir · " : ""}
            {l.time} · {samples.filter((s) => s.sun).length * 5} min com luz
            direta estimada
          </p>
          {samples.some((s) => s.skipped) && (
            <p className="hint">
              Horas ambíguas ou inexistentes omitidas na mudança de hora.
            </p>
          )}
          <strong>
            {events.length
              ? "Possíveis arco-íris"
              : "Sem dispersão detetada nas amostras"}
          </strong>
          {events.map(({ from, to, minute: n, spot }) => (
            <button
              className="event"
              disabled={blocked}
              key={from + "/" + spot.face}
              onClick={() => jump(n, spot)}
            >
              <b>
                {faces[spot.face]} · {timeLabel(from)}
                {to !== from ? `–${timeLabel(to)}` : ""}
              </b>
              <span>
                Ver às {timeLabel(n)} · azul–vermelho{" "}
                {Math.round(spot.span * 1000)} mm
              </span>
              <span>{location(spot)}</span>
            </button>
          ))}
          <p className="hint">
            Estimativa por amostragem, não uma garantia de visibilidade. Posição
            da banda verde na sala simulada.
          </p>
        </>
      )}
    </div>
  );
}

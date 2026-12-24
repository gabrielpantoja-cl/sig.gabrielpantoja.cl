/** Pausa y barra de avance de los videos a pantalla fija. */
export default function ControlVideo({
  pausado,
  avance,
  texto,
  onAlternar,
  onMover,
}: {
  pausado: boolean;
  avance: number;
  /** Lo que lee un lector de pantalla en vez del porcentaje. */
  texto: string;
  onAlternar: () => void;
  onMover: (avance: number) => void;
}) {
  return (
    <div className="flex w-full max-w-xl items-center gap-3">
      <button
        type="button"
        onClick={onAlternar}
        aria-label={pausado ? 'Reproducir' : 'Pausar'}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <svg viewBox="0 0 16 16" width={16} height={16} fill="currentColor" aria-hidden="true">
          {pausado ? <path d="M4 2l10 6-10 6z" /> : <path d="M3 2h4v12H3zM9 2h4v12H9z" />}
        </svg>
      </button>
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(avance * 1000)}
        onChange={(e) => onMover(Number(e.target.value) / 1000)}
        aria-label="Avance del video"
        aria-valuetext={texto}
        className="h-11 w-full cursor-pointer accent-white"
      />
    </div>
  );
}

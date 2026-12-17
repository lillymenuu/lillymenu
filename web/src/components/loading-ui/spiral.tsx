import { cn } from "@/lib/utils";

const PONTOS = 7;
const DURACAO = 1.4; // segundos de uma volta completa de cada ponto

/* Indicador de carregamento: pontos que saem do centro e giram em espiral, um atras do outro.
   O tamanho vem do className (ex.: "size-10") e a cor do texto (currentColor). */
export function Spiral({ className }: { className?: string }) {
  return (
    <div role="status" aria-label="Carregando" className={cn("relative size-10 text-primary", className)}>
      {Array.from({ length: PONTOS }).map((_, i) => (
        <span
          key={i}
          className="spiral-orbit absolute inset-0"
          style={{ animationDelay: `${(-DURACAO * i) / PONTOS}s`, animationDuration: `${DURACAO}s` }}
        >
          <span
            className="spiral-dot absolute top-1/2 left-1/2 size-[18%] rounded-full bg-current"
            style={{ animationDelay: `${(-DURACAO * i) / PONTOS}s`, animationDuration: `${DURACAO}s` }}
          />
        </span>
      ))}
    </div>
  );
}

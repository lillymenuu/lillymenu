import { Spiral } from "@/components/loading-ui/spiral";

/* Tela de carregamento das paginas do painel (usada pelos loading.tsx). O spinner so aparece
   se a pagina demorar mais de 0,2 s: navegacao rapida troca direto, sem piscar. Fica fixo no
   centro da tela (horizontal e vertical), sem bloquear cliques no menu. */
export function PageLoadingSkeleton() {
  return (
    <div className="loading-delayed pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
      <Spiral className="size-12" />
    </div>
  );
}

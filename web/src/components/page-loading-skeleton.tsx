import { Spiral } from "@/components/loading-ui/spiral";

/* Tela de carregamento das paginas do painel (usada pelos loading.tsx). O spinner so aparece
   se a pagina demorar mais de 0,2 s: navegacao rapida troca direto, sem piscar. */
export function PageLoadingSkeleton() {
  return (
    <div className="loading-delayed flex min-h-[60vh] items-center justify-center p-6">
      <Spiral className="size-12" />
    </div>
  );
}

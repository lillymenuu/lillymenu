ALTER TABLE "cupons" DROP CONSTRAINT "cupons_codigo";--> statement-breakpoint
ALTER TABLE "cupons" ADD CONSTRAINT "cupons_loja_codigo" UNIQUE("loja_id","codigo");
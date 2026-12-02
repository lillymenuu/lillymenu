ALTER TABLE "certificados_fiscais" ADD COLUMN "pfx_cifrado" text;--> statement-breakpoint
ALTER TABLE "certificados_fiscais" ADD COLUMN "senha_cifrada" text;--> statement-breakpoint
ALTER TABLE "certificados_fiscais" ADD COLUMN "cnpj" varchar(14);--> statement-breakpoint
ALTER TABLE "certificados_fiscais" ADD COLUMN "titular" varchar(200);--> statement-breakpoint
ALTER TABLE "dados_fiscais_loja" ADD COLUMN "proximo_numero_nfce_producao" integer;--> statement-breakpoint
ALTER TABLE "dados_fiscais_loja" ADD COLUMN "proximo_numero_nfce_homologacao" integer;--> statement-breakpoint
ALTER TABLE "notas_fiscais" ADD COLUMN "provedor" text;--> statement-breakpoint
ALTER TABLE "notas_fiscais" ADD COLUMN "xml_autorizado" text;--> statement-breakpoint
ALTER TABLE "notas_fiscais" ADD COLUMN "xml_cancelamento" text;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "cest" varchar(7);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "origem_mercadoria" varchar(1);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "icms_aliquota" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "icms_reducao_base" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "pis_cst" varchar(2);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "pis_aliquota" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "cofins_cst" varchar(2);--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "cofins_aliquota" numeric(6, 4);
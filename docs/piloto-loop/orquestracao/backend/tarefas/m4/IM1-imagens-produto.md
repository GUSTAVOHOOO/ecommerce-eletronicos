TAREFA IM1 (Marco 4, M4-BE-02) — Imagens de Produto (upload multipart, reordenar, remover)

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminEnviarImagemProduto (multipart/form-data), adminReordenarImagensProduto, adminRemoverImagemProduto.

Vinculos: UC-ADM-02 passos 4-5 e extensoes 5a, 5b; RN-CAT-05, RN-CAT-06, D-22, RNF-SEG-20, RNF-DES-07; modelo de dados 3.2 (`imagens_produto`: ck_imagens_ordem, uq_imagens_ordem, principal). Leia a decisao 9 do plano-m4.md.

Ja existe (leia antes): src/modules/catalogo/armazenamento-imagens.service.ts (ArmazenamentoImagens.gravar/ler, exportado pelo CatalogoModule) e imagens.controller.ts (serve /imagens/...). Veja o que o `gravar` ja faz (conversao WebP, EXIF, UUID, STORAGE_DIR) e reuse; nao duplique.

Comportamento:
- Um arquivo por requisicao (campo `arquivo`, `principal` opcional).
- Limite de 5 MB no FileInterceptor; excedeu: 413 ARQUIVO_MUITO_GRANDE em Problem Details (nao o erro padrao do multer).
- Magic bytes conferidos A MAO antes do sharp: so JPEG, PNG e WebP. SVG (mesmo renomeado .jpg), arquivo vazio ou ausente: 400 ARQUIVO_IMAGEM_INVALIDO. O sharp decodifica SVG, entao nao confie nele para recusar.
- Saida WebP sem EXIF/GPS, nome UUID, fora da pasta publica.
- Trave o Produto (FOR UPDATE) antes de contar; 9a imagem: 409 LIMITE_IMAGENS_ATINGIDO. Se o banco recusar a ordem (uq/ck), mapeie para o mesmo codigo.
- Arquivo gravado e transacao que falha: apague o arquivo (nao deixe orfao) ou documente por que nao.
- Reordenar: nova ordem completa e a principal; ids que nao sao do Produto: 400.
- Remover: Produto ativo com uma unica imagem: 409 ULTIMA_IMAGEM_PRODUTO_ATIVO.
- Sem dependencia nova: os tipos do multer tem de compilar com o que ja esta instalado (@nestjs/platform-express). Se nao compilar, PARE e pergunte (ask).
- Auditoria: CRIACAO e EXCLUSAO em `imagens_produto`; reordenar = ALTERACAO em `produtos` com a ordem antes/depois.
- Correcao em src/modules/catalogo/imagens.controller.ts (obterImagemProduto, publico no contrato, cita UC-ADM-02): hoje so serve imagem de Produto ATIVO, o que quebra o TC-ADM-03 (imagem de Produto recem-criado, logo desativado, "servida em /imagens/...") e a RN-CAT-07 (Pedidos antigos continuam mostrando o Produto desativado). Passe a servir qualquer arquivo que exista em `imagens_produto`, ativo ou nao (o nome e UUID, nao adivinhavel). Imagem removida (linha apagada) continua 404. Ajuste os specs do controller.

Testes unitarios: deteccao de magic bytes (JPEG, PNG, WebP, SVG, GIF, vazio), 413, limite de 8, ultima imagem, reordenacao invalida, limpeza do arquivo em falha, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 300 linhas de producao. Modelo: dificil.

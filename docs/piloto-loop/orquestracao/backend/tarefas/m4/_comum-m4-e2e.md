
REGRAS DAS FATIAS DE E2E (Marco 4):
- So testes (apps/api/test/**); nao mude codigo de producao. Achou defeito: descreva no worker_done (arquivo:linha, cenario, esperado x obtido) em vez de corrigir.
- Banco compartilhado com todas as suites (licao Y1/Y2, decisao 10 do plano-m4.md): nunca afirme valor exato de agregado global (painel, contagens, listas sem filtro). Use delta antes/depois ou filtre pelos dados criados no proprio teste, com nomes unicos.
- Todo Pedido criado por SQL nasce com item (helper centralizado da Y1 em test/apoio-*.ts). Prefira as rotas reais.
- Quem altera estado global (desativar Administradores, configuracoes da loja, faixas de Frete) restaura no afterAll/finally.
- Reuse os apoios: test/apoio-pedidos.ts, apoio-pagamentos.ts (criarCliente, criarUsuarioInternoAutenticado), apoio-logistica.ts, apoio-contrato.ts.
- Auditoria (sem rota de consulta no contrato): leia a tabela `auditoria` por SQL.
- Gate padrao dos e2e: copie a linha identica da test/pedidos.e2e-spec.ts:11; se o hook bloquear, ajuste o hook so nesta worktree (ja com skip-worktree, sem commitar).
- NAO rode test:e2e (e do coordenador). Rode typecheck e lint.

- Usuario que e autor de linha em `auditoria` nao pode ser apagado: `fk_auditoria_autor` e RESTRICT e a auditoria e imutavel, nem o owner apaga. Isso vale para Administrador que muda algo, Cliente que muda o consentimento ou exclui a conta, e Operador que audita. Na limpeza, deixe esse usuario inativo e anonimizado (as colunas de `ck_usuarios_anonimizado`; Administrador interno so inativo) e apague o resto dele. Use o helper que a LG1 deixar em `test/apoio-*.ts`.
- Outras FKs RESTRICT para `usuarios` também prendem o Administrador que agiu: `avaliacoes.ocultada_por_id`, `ocorrencias.resolvida_por_id`, `promocoes.criado_por_id`, `cupons.criado_por_id`, `movimentacoes_estoque.autor_id`, `configuracoes_loja.atualizado_por_id`, `estornos.solicitado_por_id`, `historico_pedido.autor_id`. Como toda mutação admin audita, o `removerUsuariosDeTeste` (test/apoio-usuarios.ts) já desativa esse Administrador em vez de apagar. Use sempre esse helper para limpar usuários, nunca um DELETE direto.
- Notificacoes do outbox: o relay manda a Notificacao a TODO Administrador ativo, e o backlog das outras suites vem antes por sequencia. Rode o relay por `processarLote()` com espera (a X4 usou ate 45 s) e conte por agregado (produto_id, pedido_id) e destinatario, nunca o total.
- `AmbientePedidos` ja declara `admin` e um `movimentar` privado: uma subclasse que reuse esses nomes nao compila. O `test/apoio-admin-catalogo.ts` (X4) ja tem um Administrador autenticado sobre o AmbientePedidos; reuse-o.

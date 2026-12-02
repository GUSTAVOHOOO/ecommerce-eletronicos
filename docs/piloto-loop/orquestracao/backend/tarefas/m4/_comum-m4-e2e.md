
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

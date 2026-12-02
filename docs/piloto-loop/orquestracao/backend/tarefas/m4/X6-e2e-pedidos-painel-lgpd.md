TAREFA X6 (aceite do Marco 4) — e2e de Pedidos admin, Ocorrencias, Painel, Moderacao e LGPD

Branch base: feat/backend-marco4 (PE1, OC1, AV1, PN1 e LG1 integradas). Use --base-branch dela.

Casos: TC-ADM-11, TC-ADM-12, TC-ADM-13, TC-AVA-03, TC-LEG-03, TC-LEG-04 (docs/requisitos/casos-de-teste.md).

Exigencias:
- Arquivos: test/admin-pedidos-ocorrencias.e2e-spec.ts (11, 12), test/admin-painel.e2e-spec.ts (13), test/admin-avaliacoes.e2e-spec.ts (AVA-03), test/lgpd.e2e-spec.ts (LEG-03, LEG-04), ou divisao equivalente.
- TC-ADM-11: "Pago ha 3 dias uteis" com `pago_em` recuado por SQL no Pedido do teste; Pagamento recusado + aprovado; Estorno FALHOU por SQL ou pelo simulador. Filtre pelo numero/Cliente do teste antes de afirmar.
- TC-ADM-12: dois Administradores reais; a segunda resolucao recebe 409 com resolucao e resolvidaEm da primeira; cancelamento com devolucao de Estoque/Cupom e Estorno SOLICITADO. Inclua uma corrida real (duas resolucoes em paralelo com Promise.all): exatamente uma vence. Inclua o caso da decisao P1 do plano-m4.md.
- TC-ADM-13: DELTA. Leia o painel, crie o cenario do teste (2 Pedidos pagos de 300 e 500 no mes, Estorno concluido de 200 de Pedido pago antes, 1 Produto no minimo, 1 atrasado, 1 Ocorrencia aberta), leia de novo e compare as diferencas. O caso "zero Pedidos" fica no unitario da PN1; nao tente zerar o banco.
- TC-AVA-03: Produto proprio do teste com 2 Avaliacoes (notas 1 e 5); motivo vazio 400; nota 3,0 -> 5,0 -> 3,0; o autor ve a oculta com o motivo.
- TC-LEG-03: recuar `exportacoes_dados.criado_em` por SQL no lugar do relogio controlado; varredura recursiva do JSON sem senha, hash nem token; so uma linha por Cliente.
- TC-LEG-04: Cliente A bloqueado com a lista; Cliente B anonimizado (linha de usuarios conferida por SQL), dados apagados, sessoes revogadas (401), login antigo falha, Avaliacao mostrada como "Cliente", Pedido consultavel pelo Administrador com o Endereco gravado, novo cadastro com o mesmo e-mail e CPF aceito.

Criterio de pronto: typecheck e lint verdes; no worker_done, cada TC com os passos cobertos e o que foi simulado por SQL.

Teto: sem teto de producao. Modelo: dificil.

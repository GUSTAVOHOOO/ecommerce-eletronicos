TAREFA X5 (aceite do Marco 4) — e2e de Promocoes, Cupons, Frete e Contas internas

Branch base: feat/backend-marco4 (PM1, CP1, FR1 e CI1 integradas). Use --base-branch dela.

Casos: TC-ADM-06, TC-ADM-07, TC-ADM-08, TC-ADM-09, TC-ADM-10 (docs/requisitos/casos-de-teste.md).

Exigencias:
- test/admin-comercial.e2e-spec.ts (06, 07, 08) e test/admin-contas-internas.e2e-spec.ts (09, 10), ou divisao equivalente.
- TC-ADM-06: PR1 vigente criada por SQL com inicio no passado (a API nao cria Promocao retroativa); Pedido feito durante PR1 pela rota real; depois do encerramento o preco vigente volta e o Pedido mantem o preco promocional.
- TC-ADM-07: PROMO10 com codigo unico por execucao (ex.: sufixo), usado num Pedido real; tentar aplica-lo depois de desativado.
- TC-ADM-08: use a Regiao de um digito e RESTAURE as faixas e as configuracoes originais no afterAll (outras suites calculam Frete). Confira que um Pedido antigo nao muda.
- TC-ADM-09 e 10: sessoes reais (login) de O1, O2 e A2; depois da redefinicao/mudanca de papel/desativacao, a sessao antiga da 401 na proxima chamada; troca obrigatoria no primeiro acesso com a senha temporaria.
- TC-ADM-10 "apenas 1 Administrador ativo": desative temporariamente os outros Administradores ativos do banco (guarde os ids) e reative-os no finally/afterAll, mesmo se o teste falhar. Confirme que nenhuma conta foi apagada.
- Cada mutacao bem-sucedida tem a linha de auditoria correspondente; a senha temporaria nao aparece em `auditoria` nem no corpo de erro.

Criterio de pronto: typecheck e lint verdes; no worker_done, cada TC com os passos cobertos e o que restaura no afterAll.

Teto: sem teto de producao. Modelo: dificil.
